/**
 * The text that leaves the app when a prayer is shared. It follows the same
 * privacy rules as the prayer card: no name for an anonymous prayer, no city
 * for a hidden location.
 */
import { Share } from 'react-native';
import { sharingService } from '@/services/sharing/sharingService';
import { Prayer } from '@/types/database.types';

const prayer = (overrides: Partial<Prayer> = {}): Prayer => ({
  id: 'prayer-1',
  user_id: 'user-ana',
  text: 'Please pray for my mother.',
  privacy_level: 'public',
  location_city: 'Lisbon',
  location_granularity: 'city',
  status: 'open',
  is_anonymous: false,
  tags: [],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
  user: { id: 'user-ana', display_name: 'Ana Flores' },
  ...overrides,
});

/** Shares the prayer and returns the text handed to the share dialog. */
const sharedText = async (shared: Prayer): Promise<string> => {
  await sharingService.sharePrayer(shared);
  return (Share.share as jest.Mock).mock.calls[0][0].message;
};

describe('the text of a shared prayer', () => {
  beforeEach(() => {
    jest.restoreAllMocks();
    jest.spyOn(Share, 'share').mockResolvedValue({
      action: Share.sharedAction,
      activityType: undefined,
    });
  });

  it('carries the prayer, the name and the city of a named prayer', async () => {
    const message = await sharedText(prayer());

    expect(message).toContain('"Please pray for my mother."');
    expect(message).toContain('- Ana Flores');
    expect(message).toContain('from Lisbon');
  });

  it('calls the app Amen', async () => {
    const message = await sharedText(prayer());

    expect(message).toContain('on Amen ');
    expect(message).not.toContain('Amenity');
  });

  it('never names the author of an anonymous prayer', async () => {
    const message = await sharedText(prayer({ is_anonymous: true }));

    expect(message).toContain('- Anonymous');
    expect(message).not.toContain('Ana');
  });

  it('treats a prayer without the flag as anonymous', async () => {
    const unflagged = prayer();
    delete (unflagged as Partial<Prayer>).is_anonymous;

    const message = await sharedText(unflagged);

    expect(message).toContain('- Anonymous');
    expect(message).not.toContain('Ana');
  });

  it('leaves the city out when the location is hidden', async () => {
    const message = await sharedText(prayer({ location_granularity: 'hidden' }));

    expect(message).not.toContain('Lisbon');
    expect(message).toContain('Please pray for this request:');
  });

  it('accepts a prayer with no author', async () => {
    const message = await sharedText(prayer({ user: undefined }));

    expect(message).toContain('- Someone');
  });
});
