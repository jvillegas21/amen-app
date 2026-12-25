/**
 * Location privacy: turning sharing off must hide the location, whatever
 * granularity is still selected, and forget the coordinates. The database
 * keeps the coordinates in the owner-only table `profile_private` (a trigger
 * moves them there), so they must be cleared there too.
 */
import { supabase } from '@/config/supabase';
import { locationService } from '@/services/api/locationService';
import { queryMock } from '../utils/queryMock';

jest.mock('@/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

const mockFrom = supabase.from as jest.Mock;

type Preference = Parameters<typeof locationService.updateLocationPreference>[1];
type Result = { data: null; error: Error | null };

const OK: Result = { data: null, error: null };
const OFF: Preference = { shareLocation: false, granularity: 'city', allowNearbyDiscovery: false };

describe('locationService.updateLocationPreference', () => {
  /** Saves the preference against one query per table, and returns both queries. */
  const save = async (preference: Preference, results: { profiles?: Result; private?: Result } = {}) => {
    const queries = {
      profiles: queryMock(results.profiles ?? OK),
      profile_private: queryMock(results.private ?? OK),
    };
    mockFrom.mockImplementation((table: keyof typeof queries) => queries[table]);
    await locationService.updateLocationPreference('user-me', preference);
    return queries;
  };

  const savedProfile = async (preference: Preference) =>
    (await save(preference)).profiles.update.mock.calls[0][0];

  beforeEach(() => {
    mockFrom.mockReset();
    (console.error as jest.Mock).mockClear();
  });

  it('hides the location when sharing is off, even with a granularity selected', async () => {
    const saved = await savedProfile({ ...OFF, granularity: 'exact', allowNearbyDiscovery: true });

    expect(saved.location_granularity).toBe('hidden');
  });

  it('clears the stored coordinates when sharing is off', async () => {
    const saved = await savedProfile(OFF);

    expect(saved).toMatchObject({ location_lat: null, location_lon: null });
  });

  it('clears the stored city when sharing is off', async () => {
    const saved = await savedProfile(OFF);

    expect(saved.location_city).toBeNull();
  });

  it('keeps the stored city while sharing is on', async () => {
    const saved = await savedProfile({ ...OFF, shareLocation: true });

    expect(saved).not.toHaveProperty('location_city');
  });

  it('clears the coordinates kept in the private table when sharing is off', async () => {
    const queries = await save(OFF);

    expect(mockFrom).toHaveBeenCalledWith('profile_private');
    expect(queries.profile_private.update).toHaveBeenCalledTimes(1);
    expect(queries.profile_private.update).toHaveBeenCalledWith({
      location_lat: null,
      location_lon: null,
    });
    // Only this user's row
    expect(queries.profile_private.eq).toHaveBeenCalledWith('id', 'user-me');
    expect(queries.profiles.update).toHaveBeenCalledTimes(1);
    expect(queries.profiles.eq).toHaveBeenCalledWith('id', 'user-me');
  });

  it('fails when the private coordinates could not be cleared', async () => {
    const denied = new Error('permission denied for table profile_private');

    await expect(save(OFF, { private: { data: null, error: denied } })).rejects.toBe(denied);
  });

  it('fails when the profile could not be saved', async () => {
    const offline = new Error('Network request failed');

    await expect(save(OFF, { profiles: { data: null, error: offline } })).rejects.toBe(offline);
  });

  it('still hides the location on the profile when the private table fails', async () => {
    const queries = {
      profiles: queryMock(OK),
      profile_private: queryMock({ data: null, error: new Error('permission denied') }),
    };
    mockFrom.mockImplementation((table: keyof typeof queries) => queries[table]);

    await expect(locationService.updateLocationPreference('user-me', OFF)).rejects.toThrow(
      'permission denied'
    );

    expect(queries.profiles.update).toHaveBeenCalledWith(
      expect.objectContaining({ location_granularity: 'hidden' })
    );
  });

  it('keeps the chosen granularity and the coordinates while sharing is on', async () => {
    const queries = await save({ shareLocation: true, granularity: 'exact', allowNearbyDiscovery: true });
    const saved = queries.profiles.update.mock.calls[0][0];

    expect(saved.location_granularity).toBe('precise');
    expect(saved).not.toHaveProperty('location_lat');
    expect(saved).not.toHaveProperty('location_lon');
    expect(mockFrom).not.toHaveBeenCalledWith('profile_private');
  });
});
