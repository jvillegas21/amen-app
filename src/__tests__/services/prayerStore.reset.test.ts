/**
 * Signing out: nothing of the previous user may stay in the prayer store, and
 * nothing they were still loading may arrive afterwards.
 */
import { prayerService } from '@/services/api/prayerService';
import { prayerRealtimeService } from '@/services/realtime/prayerRealtimeService';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { Prayer } from '@/types/database.types';

jest.mock('@/services/api/prayerService');
jest.mock('@/services/api/commentService');
jest.mock('@/services/realtime/prayerRealtimeService');
jest.mock('@/services/offline/offlineService');

const mockFetch = prayerService.fetchPrayers as jest.Mock;

const prayer: Prayer = {
  id: 'prayer-1',
  user_id: 'user-ana',
  text: 'Please pray for my mother.',
  privacy_level: 'friends',
  location_granularity: 'hidden',
  status: 'open',
  is_anonymous: false,
  tags: [],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

describe('prayerStore.reset', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    usePrayerStore.getState().reset();
  });

  it('clears everything that belonged to the user', () => {
    usePrayerStore.setState({
      prayers: [prayer],
      deletingPrayerIds: new Set(['prayer-2']),
      isLoading: true,
      isRefreshing: true,
      hasMore: false,
      currentPage: 4,
      error: 'Failed to interact with prayer',
      feedError: 'Failed to fetch prayers',
      currentFeedType: 'following',
      loadedFeed: 'following',
      realtimeSubscriptions: new Set(['prayer-feed-following']),
    });

    usePrayerStore.getState().reset();

    const state = usePrayerStore.getState();
    expect(state.prayers).toEqual([]);
    expect(state.deletingPrayerIds.size).toBe(0);
    expect(state.isLoading).toBe(false);
    expect(state.isRefreshing).toBe(false);
    expect(state.hasMore).toBe(true);
    expect(state.currentPage).toBe(1);
    expect(state.error).toBeNull();
    expect(state.feedError).toBeNull();
    expect(state.currentFeedType).toBeNull();
    expect(state.loadedFeed).toBeNull();
    expect(state.realtimeSubscriptions.size).toBe(0);
  });

  it('stops listening for live prayers', () => {
    usePrayerStore.setState({
      currentFeedType: 'following',
      realtimeSubscriptions: new Set(['prayer-feed-following']),
    });

    usePrayerStore.getState().reset();

    expect(prayerRealtimeService.unsubscribe).toHaveBeenCalledWith('prayer-feed-following');
  });

  it('drops a feed that was still loading', async () => {
    let deliver: (prayers: Prayer[]) => void = () => undefined;
    mockFetch.mockReturnValue(new Promise<Prayer[]>((resolve) => (deliver = resolve)));
    const loading = usePrayerStore.getState().fetchPrayers('following');

    usePrayerStore.getState().reset();
    deliver([prayer]);
    await loading;

    expect(usePrayerStore.getState().prayers).toEqual([]);
    expect(usePrayerStore.getState().loadedFeed).toBeNull();
  });

  it('drops a feed that failed after the reset', async () => {
    let fail: (error: Error) => void = () => undefined;
    mockFetch.mockReturnValue(new Promise<Prayer[]>((_resolve, reject) => (fail = reject)));
    const loading = usePrayerStore.getState().fetchPrayers('following');

    usePrayerStore.getState().reset();
    fail(new Error('Network request failed'));
    await loading;

    expect(usePrayerStore.getState().feedError).toBeNull();
  });
});
