/**
 * Signing out: nothing of the previous user may stay in the prayer store, and
 * nothing they were still loading may arrive afterwards.
 */
import { prayerService } from '@/services/api/prayerService';
import { offlineService } from '@/services/offline/offlineService';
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

  describe('a write that settles after the reset', () => {
    /** A promise the test settles by hand. */
    const deferred = <T,>() => {
      let resolve: (value: T) => void = () => undefined;
      let reject: (error: Error) => void = () => undefined;
      const promise = new Promise<T>((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    };
    const isOnline = offlineService.isOnline as jest.Mock;
    /** Lets the store get past its connection check and send the request. */
    const requestSent = () => new Promise((resolve) => setImmediate(resolve));

    beforeEach(() => {
      isOnline.mockResolvedValue(true);
      usePrayerStore.setState({ prayers: [prayer], loadedFeed: 'following' });
    });

    it('does not bring the prayers back when a delete fails', async () => {
      const request = deferred<void>();
      (prayerService.deletePrayer as jest.Mock).mockReturnValue(request.promise);
      const deleting = usePrayerStore.getState().deletePrayerOptimistic(prayer.id);

      usePrayerStore.getState().reset();
      request.reject(new Error('Network request failed'));
      await expect(deleting).rejects.toThrow('Network request failed');

      expect(usePrayerStore.getState().prayers).toEqual([]);
      expect(usePrayerStore.getState().error).toBeNull();
    });

    it('does not bring the prayers back when praying fails', async () => {
      const request = deferred<void>();
      (prayerService.interactWithPrayer as jest.Mock).mockReturnValue(request.promise);
      const praying = usePrayerStore.getState().interactWithPrayer(prayer.id, 'PRAY');
      await requestSent();

      usePrayerStore.getState().reset();
      request.reject(new Error('Network request failed'));
      await expect(praying).rejects.toThrow('Network request failed');

      expect(usePrayerStore.getState().prayers).toEqual([]);
      expect(usePrayerStore.getState().error).toBeNull();
    });

    it('does not add a prayer that was still being created', async () => {
      const request = deferred<Prayer>();
      (prayerService.createPrayer as jest.Mock).mockReturnValue(request.promise);
      const creating = usePrayerStore.getState().createPrayer({ text: prayer.text });
      await requestSent();

      usePrayerStore.getState().reset();
      request.resolve({ ...prayer, id: 'prayer-new' });
      await creating;

      expect(prayerService.createPrayer).toHaveBeenCalled();
      expect(usePrayerStore.getState().prayers).toEqual([]);
    });

    it('does not queue an offline action for the user who left', async () => {
      const connection = deferred<boolean>();
      isOnline.mockReturnValue(connection.promise);
      const praying = usePrayerStore.getState().interactWithPrayer(prayer.id, 'PRAY');

      usePrayerStore.getState().reset();
      connection.resolve(false);
      await praying;

      expect(offlineService.queueAction).not.toHaveBeenCalled();
      expect(usePrayerStore.getState().prayers).toEqual([]);
    });
  });
});
