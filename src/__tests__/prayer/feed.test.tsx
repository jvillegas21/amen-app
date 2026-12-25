/**
 * The prayer feed: what the data layer hands to the screen, and what Home
 * shows for each state of the feed.
 */
import React, { ReactNode } from 'react';
import { Image } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Haptics from 'expo-haptics';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { supabase } from '@/config/supabase';
import { ToastProvider } from '@/components/ui';
import { PrayerRepository } from '@/repositories/prayer.repository';
import HomeScreen from '@/screens/main/HomeScreen';
import { prayerService } from '@/services/api/prayerService';
import { useAuthStore } from '@/store/auth/authStore';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { ThemeProvider } from '@/theme/ThemeContext';
import { Prayer } from '@/types/database.types';
import { queryMock } from '../utils/queryMock';

jest.mock('@/config/supabase', () => ({
  supabase: {
    auth: { getUser: jest.fn() },
    rpc: jest.fn(),
    from: jest.fn(),
  },
}));
jest.mock('@/services/api/prayerService');
jest.mock('@/services/realtime/prayerRealtimeService', () => ({
  prayerRealtimeService: {
    subscribeToPrayerFeed: jest.fn(() => 'prayer-feed'),
    unsubscribe: jest.fn(),
  },
}));
jest.mock('@/store/auth/authStore');
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);

const mockRpc = supabase.rpc as jest.Mock;
const mockFrom = supabase.from as jest.Mock;
const mockFetch = prayerService.fetchPrayers as jest.Mock;
const mockInteract = prayerService.interactWithPrayer as jest.Mock;

/** A row as public.get_user_feed_prayers returns it. */
const feedRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'prayer-1',
  user_id: 'user-ana',
  text: 'Please pray for my mother.',
  privacy_level: 'public',
  location_city: null,
  location_lat: null,
  location_lon: null,
  location_granularity: 'hidden',
  group_id: null,
  status: 'open',
  is_anonymous: false,
  tags: [],
  images: [],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
  expires_at: null,
  display_name: 'Ana Flores',
  avatar_url: 'https://example.com/ana.jpg',
  interaction_counts: { pray_count: 3 },
  comment_count: 2,
  ...overrides,
});

describe('feed data', () => {
  const repository = new PrayerRepository();
  const following = { feedType: 'following' as const, page: 1, limit: 20, userId: 'user-me' };

  beforeEach(() => {
    mockRpc.mockReset();
    mockFrom.mockReset();
  });

  it('keeps the anonymous flag of a prayer in the following feed', async () => {
    // The author's own anonymous prayer still comes with their name
    mockRpc.mockResolvedValue({ data: [feedRow({ is_anonymous: true })], error: null });

    const [prayer] = await repository.getPrayersWithDetails(following);

    expect(prayer.is_anonymous).toBe(true);
  });

  it('accepts a prayer with no author', async () => {
    mockRpc.mockResolvedValue({
      data: [feedRow({ is_anonymous: true, user_id: null, display_name: null, avatar_url: null })],
      error: null,
    });

    const [prayer] = await repository.getPrayersWithDetails(following);

    expect(prayer.user).toBeUndefined();
    expect(prayer.text).toBe('Please pray for my mother.');
  });

  it('keeps status, tags and group of a prayer in the following feed', async () => {
    mockRpc.mockResolvedValue({
      data: [feedRow({ status: 'answered', tags: ['health_healing'], group_id: 'group-1' })],
      error: null,
    });

    const [prayer] = await repository.getPrayersWithDetails(following);

    expect(prayer).toMatchObject({
      status: 'answered',
      tags: ['health_healing'],
      group_id: 'group-1',
      user: { id: 'user-ana', display_name: 'Ana Flores' },
      pray_count: 3,
      comment_count: 2,
    });
  });

  it('does not send a category column when creating a prayer', async () => {
    const query = queryMock({ data: { id: 'prayer-2' }, error: null });
    mockFrom.mockReturnValue(query);

    await repository.createPrayer(
      { text: 'Please pray for my exams.', privacy_level: 'public', category: 'work_career' },
      'user-me'
    );

    expect(query.insert.mock.calls[0][0]).not.toHaveProperty('category');
  });

  it('reads the comment count of a single prayer as a number', async () => {
    mockFrom.mockReturnValue(
      queryMock({
        data: { id: 'prayer-1', text: 'Please pray.', interactions: [], comment_count: [{ count: 4 }] },
        error: null,
      })
    );

    const prayer = await repository.getPrayerWithDetails('prayer-1', 'user-me');

    expect(prayer?.comment_count).toBe(4);
  });

  it('asks for answered prayers by status, most recently answered first', async () => {
    const query = queryMock({ data: [], error: null });
    mockFrom.mockReturnValue(query);

    await repository.getPrayersWithDetails({ feedType: 'answered', page: 1, limit: 20 });

    expect(query.eq).toHaveBeenCalledWith('status', 'answered');
    expect(query.eq).not.toHaveBeenCalledWith('privacy_level', 'public');
    expect(query.order).toHaveBeenCalledWith('updated_at', { ascending: false });
  });
});

describe('Home feed', () => {
  const navigation = { navigate: jest.fn() };

  const prayer = (overrides: Partial<Prayer> = {}): Prayer => ({
    id: 'prayer-1',
    user_id: 'user-ana',
    text: 'Please pray for my mother.',
    privacy_level: 'public',
    location_granularity: 'hidden',
    status: 'open',
    is_anonymous: false,
    tags: [],
    created_at: '2026-12-01T10:00:00Z',
    updated_at: '2026-12-01T10:00:00Z',
    user: { id: 'user-ana', display_name: 'Ana Flores', avatar_url: 'https://example.com/ana.jpg' },
    pray_count: 3,
    comment_count: 2,
    user_interactions: { isPrayed: false, isSaved: false, isLiked: false, isShared: false },
    ...overrides,
  });

  /** A full page, so the feed has more to load. */
  const fullPage = () =>
    Array.from({ length: 20 }, (_, index) =>
      prayer({ id: `prayer-${index}`, text: `Prayer number ${index}` })
    );

  const Providers: React.FC<{ children: ReactNode }> = ({ children }) => (
    <ThemeProvider>
      <ToastProvider>{children}</ToastProvider>
    </ThemeProvider>
  );

  const renderHome = () => {
    const props = { navigation } as unknown as React.ComponentProps<typeof HomeScreen>;
    return render(<HomeScreen {...props} />, { wrapper: Providers });
  };

  const avatarUris = () =>
    screen.UNSAFE_queryAllByType(Image).map((image) => image.props.source?.uri);

  beforeEach(() => {
    jest.clearAllMocks();
    mockFetch.mockReset();
    mockInteract.mockReset();
    (NetInfo.addEventListener as jest.Mock).mockReturnValue(jest.fn());
    (useAuthStore as unknown as jest.Mock).mockReturnValue({ profile: { id: 'user-me' } });
    usePrayerStore.setState({
      prayers: [],
      loadedFeed: null,
      isLoading: false,
      isRefreshing: false,
      hasMore: true,
      currentPage: 1,
      error: null,
      feedError: null,
    });
  });

  it('shows skeletons while the first page loads, then the prayers', async () => {
    let deliver: (prayers: Prayer[]) => void = () => undefined;
    mockFetch.mockReturnValue(new Promise<Prayer[]>((resolve) => (deliver = resolve)));

    renderHome();

    expect(screen.getByTestId('feed-skeleton')).toBeTruthy();
    expect(mockFetch).toHaveBeenCalledWith({ feedType: 'following', page: 1, limit: 20 });

    await act(async () => deliver([prayer()]));

    expect(screen.getByText('Please pray for my mother.')).toBeTruthy();
    expect(screen.getByText('Ana Flores')).toBeTruthy();
    expect(screen.queryByTestId('feed-skeleton')).toBeNull();
  });

  it('says so when the feed is empty, and leads to Discover', async () => {
    mockFetch.mockResolvedValue([]);
    renderHome();

    expect(await screen.findByText('Your feed is quiet')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'See Discover' }));

    await waitFor(() =>
      expect(mockFetch).toHaveBeenLastCalledWith({ feedType: 'discover', page: 1, limit: 20 })
    );
    expect(await screen.findByText('No prayers yet')).toBeTruthy();
  });

  it('shows an error with a retry that loads the feed', async () => {
    mockFetch.mockRejectedValueOnce(new Error('Network request failed'));
    renderHome();

    expect(await screen.findByText("Couldn't load prayers")).toBeTruthy();
    expect(screen.queryByText('Your feed is quiet')).toBeNull();

    mockFetch.mockResolvedValue([prayer()]);
    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));

    expect(await screen.findByText('Please pray for my mother.')).toBeTruthy();
    expect(screen.queryByText("Couldn't load prayers")).toBeNull();
  });

  it('marks the end of the list when there is nothing more to load', async () => {
    mockFetch.mockResolvedValue([prayer()]);
    renderHome();

    expect(await screen.findByText("You're all caught up")).toBeTruthy();

    fireEvent(screen.getByTestId('home-prayer-list'), 'endReached');
    expect(mockFetch).toHaveBeenCalledTimes(1);
  });

  it('loads the next page at the end of a full page', async () => {
    mockFetch.mockResolvedValueOnce(fullPage());
    renderHome();
    await screen.findByText('Prayer number 0');
    expect(screen.queryByText("You're all caught up")).toBeNull();

    mockFetch.mockResolvedValueOnce([prayer({ id: 'last', text: 'The last prayer' })]);
    fireEvent(screen.getByTestId('home-prayer-list'), 'endReached');

    await waitFor(() =>
      expect(mockFetch).toHaveBeenLastCalledWith({ feedType: 'following', page: 2, limit: 20 })
    );
    await waitFor(() => expect(usePrayerStore.getState().prayers).toHaveLength(21));
    expect(usePrayerStore.getState().hasMore).toBe(false);
  });

  it('refreshes on pull', async () => {
    mockFetch.mockResolvedValueOnce([prayer()]);
    renderHome();
    await screen.findByText('Please pray for my mother.');

    mockFetch.mockResolvedValueOnce([prayer({ id: 'new', text: 'A newer prayer' }), prayer()]);
    await act(async () => {
      screen.getByTestId('home-prayer-list').props.refreshControl.props.onRefresh();
    });

    expect(await screen.findByText('A newer prayer')).toBeTruthy();
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('shows answered prayers under Answered, with the gold mark', async () => {
    mockFetch.mockResolvedValueOnce([prayer()]);
    renderHome();
    await screen.findByText('Please pray for my mother.');
    expect(screen.queryByTestId('answered-mark')).toBeNull();

    let deliver: (prayers: Prayer[]) => void = () => undefined;
    mockFetch.mockReturnValueOnce(new Promise<Prayer[]>((resolve) => (deliver = resolve)));
    fireEvent.press(screen.getByRole('tab', { name: 'Answered' }));

    // The other feed's prayers do not linger under the new heading
    await waitFor(() => expect(screen.queryByText('Please pray for my mother.')).toBeNull());
    expect(mockFetch).toHaveBeenLastCalledWith({ feedType: 'answered', page: 1, limit: 20 });

    await act(async () =>
      deliver([prayer({ id: 'answered-1', text: 'My surgery went well.', status: 'answered' })])
    );

    expect(screen.getByText('My surgery went well.')).toBeTruthy();
    expect(screen.getByTestId('answered-mark')).toBeTruthy();
    expect(screen.getByText('Answered prayer')).toBeTruthy();
  });

  it('drops a response that arrives after the feed was switched', async () => {
    let deliverFollowing: (prayers: Prayer[]) => void = () => undefined;
    mockFetch.mockReturnValueOnce(
      new Promise<Prayer[]>((resolve) => (deliverFollowing = resolve))
    );
    renderHome();

    mockFetch.mockResolvedValueOnce([prayer({ id: 'd-1', text: 'A public prayer' })]);
    fireEvent.press(screen.getByRole('tab', { name: 'Discover' }));
    await screen.findByText('A public prayer');

    await act(async () => deliverFollowing([prayer({ id: 'f-1', text: 'A late prayer' })]));

    expect(screen.queryByText('A late prayer')).toBeNull();
    expect(screen.getByText('A public prayer')).toBeTruthy();
  });

  it('prays with a haptic and counts it at once', async () => {
    mockFetch.mockResolvedValue([prayer()]);
    mockInteract.mockResolvedValue(undefined);
    renderHome();
    await screen.findByText('Please pray for my mother.');
    expect(screen.getByTestId('pray-count')).toHaveTextContent('3');

    fireEvent.press(screen.getByRole('button', { name: 'Pray for this' }));

    expect(Haptics.impactAsync).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('pray-count')).toHaveTextContent('4');
    await waitFor(() => expect(mockInteract).toHaveBeenCalledWith('prayer-1', { type: 'PRAY' }));
    expect(await screen.findByRole('button', { name: 'You prayed for this' })).toBeTruthy();
  });

  it('counts a double tap on Pray once', async () => {
    mockFetch.mockResolvedValue([prayer()]);
    let finish: () => void = () => undefined;
    mockInteract.mockReturnValue(new Promise<void>((resolve) => (finish = resolve)));
    renderHome();
    await screen.findByText('Please pray for my mother.');

    fireEvent.press(screen.getByRole('button', { name: 'Pray for this' }));
    // The second tap lands while the first is still being saved
    fireEvent.press(screen.getByRole('button', { name: 'You prayed for this' }));

    await waitFor(() => expect(mockInteract).toHaveBeenCalledTimes(1));
    expect(screen.getByTestId('pray-count')).toHaveTextContent('4');

    await act(async () => finish());

    expect(mockInteract).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('pray-count')).toHaveTextContent('4');
    expect(screen.getByRole('button', { name: 'You prayed for this' })).toBeTruthy();
  });

  it('takes the prayer back and says so when it could not be saved', async () => {
    mockFetch.mockResolvedValue([prayer()]);
    mockInteract.mockRejectedValue(new Error('Network request failed'));
    renderHome();
    await screen.findByText('Please pray for my mother.');

    fireEvent.press(screen.getByRole('button', { name: 'Pray for this' }));

    expect(await screen.findByText("Couldn't record your prayer. Try again.")).toBeTruthy();
    expect(screen.getByTestId('pray-count')).toHaveTextContent('3');
    expect(screen.getByRole('button', { name: 'Pray for this' })).toBeTruthy();
    // The feed itself loaded fine, and must not claim otherwise
    expect(screen.queryByText(/Couldn't load prayers/)).toBeNull();
  });

  it('opens the prayer from its text and from its comment button', async () => {
    mockFetch.mockResolvedValue([prayer()]);
    renderHome();
    await screen.findByText('Please pray for my mother.');

    fireEvent.press(screen.getByText('Please pray for my mother.'));
    fireEvent.press(screen.getByRole('button', { name: 'Comment on prayer, 2 comments' }));

    expect(navigation.navigate).toHaveBeenCalledTimes(2);
    expect(navigation.navigate).toHaveBeenCalledWith('PrayerDetails', { prayerId: 'prayer-1' });
  });

  describe('anonymous prayers', () => {
    it('shows no name and no picture, even when the row carries them', async () => {
      mockFetch.mockResolvedValue([prayer({ is_anonymous: true })]);
      renderHome();
      await screen.findByText('Please pray for my mother.');

      expect(screen.getByText('Anonymous')).toBeTruthy();
      expect(screen.queryByText(/Ana/)).toBeNull();
      expect(screen.queryByLabelText(/Ana/)).toBeNull();
      expect(avatarUris()).not.toContain('https://example.com/ana.jpg');
    });

    it('treats a prayer without the flag as anonymous', async () => {
      const unflagged = prayer();
      delete (unflagged as Partial<Prayer>).is_anonymous;
      mockFetch.mockResolvedValue([unflagged]);
      renderHome();
      await screen.findByText('Please pray for my mother.');

      expect(screen.getByText('Anonymous')).toBeTruthy();
      expect(screen.queryByText(/Ana/)).toBeNull();
      expect(avatarUris()).not.toContain('https://example.com/ana.jpg');
    });

    it('offers to report but not to block by name', async () => {
      mockFetch.mockResolvedValue([prayer({ is_anonymous: true })]);
      renderHome();
      await screen.findByText('Please pray for my mother.');

      fireEvent.press(screen.getByRole('button', { name: 'More options' }));

      expect(await screen.findByRole('button', { name: 'Report prayer' })).toBeTruthy();
      expect(screen.queryByRole('button', { name: /Block/ })).toBeNull();
      expect(screen.queryByText(/Ana/)).toBeNull();
    });

    it('shows the name and offers to block for a named prayer', async () => {
      mockFetch.mockResolvedValue([prayer()]);
      renderHome();
      await screen.findByText('Please pray for my mother.');

      fireEvent.press(screen.getByRole('button', { name: 'More options' }));

      expect(await screen.findByRole('button', { name: 'Block Ana Flores' })).toBeTruthy();
      expect(avatarUris()).toContain('https://example.com/ana.jpg');
    });
  });
});
