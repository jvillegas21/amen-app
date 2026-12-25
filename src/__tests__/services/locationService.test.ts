/**
 * Location privacy: turning sharing off must hide the location, whatever
 * granularity is still selected.
 */
import { supabase } from '@/config/supabase';
import { locationService } from '@/services/api/locationService';
import { queryMock } from '../utils/queryMock';

jest.mock('@/config/supabase', () => ({
  supabase: { from: jest.fn() },
}));

const mockFrom = supabase.from as jest.Mock;

describe('locationService.updateLocationPreference', () => {
  const save = async (preference: Parameters<typeof locationService.updateLocationPreference>[1]) => {
    const query = queryMock({ data: null, error: null });
    mockFrom.mockReturnValue(query);
    await locationService.updateLocationPreference('user-me', preference);
    return query.update.mock.calls[0][0];
  };

  beforeEach(() => mockFrom.mockReset());

  it('hides the location when sharing is off, even with a granularity selected', async () => {
    const saved = await save({ shareLocation: false, granularity: 'exact', allowNearbyDiscovery: true });

    expect(saved.location_granularity).toBe('hidden');
  });

  it('clears the stored coordinates when sharing is off', async () => {
    const saved = await save({ shareLocation: false, granularity: 'city', allowNearbyDiscovery: false });

    expect(saved).toMatchObject({ location_lat: null, location_lon: null });
  });

  it('keeps the chosen granularity and the coordinates while sharing is on', async () => {
    const saved = await save({ shareLocation: true, granularity: 'exact', allowNearbyDiscovery: true });

    expect(saved.location_granularity).toBe('precise');
    expect(saved).not.toHaveProperty('location_lat');
    expect(saved).not.toHaveProperty('location_lon');
  });
});
