/**
 * Every way a session ends: nothing of the user who left may stay in the app,
 * and nothing they queued may be sent under the next account. Signing out
 * changes the app at once, whatever the network does.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/config/supabase';
import { notificationService } from '@/services/api/notificationService';
import { useAuthStore } from '@/store/auth/authStore';
import { useNotificationStore } from '@/store/notification/notificationStore';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { Notification, Prayer, Profile } from '@/types/database.types';
import { queryMock } from '../utils/queryMock';

jest.mock('@/config/supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn(), signOut: jest.fn() },
    from: jest.fn(),
  },
}));
jest.mock('@/services/api/prayerService');
jest.mock('@/services/api/notificationService');
jest.mock('@/services/realtime/prayerRealtimeService');

const auth = supabase.auth as unknown as Record<'getSession' | 'signOut', jest.Mock>;
const from = supabase.from as unknown as jest.Mock;

const QUEUE_KEY = 'offline_actions';
const user = { id: 'user-ana', email: 'ana@example.com' };
const session = { access_token: 'token-ana', user };
const subscription = { topic: 'notifications:user-ana' };
const queuedAction = JSON.stringify([
  { id: 'action-1', type: 'CREATE_PRAYER', data: { text: 'A prayer' }, timestamp: 1, retryCount: 0 },
]);

/** Lets the work a sign-out leaves running in the background finish. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

const expectNoDataOfAnaLeft = () => {
  expect(useAuthStore.getState()).toMatchObject({
    isAuthenticated: false,
    isLoading: false,
    user: null,
    session: null,
    profile: null,
  });
  expect(usePrayerStore.getState().prayers).toEqual([]);
  expect(useNotificationStore.getState().notifications).toEqual([]);
  expect(useNotificationStore.getState().unreadCount).toBe(0);
  expect(notificationService.unsubscribeFromNotifications).toHaveBeenCalledWith(subscription);
};

/** A session that ended, as opposed to one that could not be read. */
const expectNothingOfAnaLeft = () => {
  expectNoDataOfAnaLeft();
  expect(useAuthStore.getState().isOnboardingComplete).toBe(false);
};

beforeEach(async () => {
  jest.clearAllMocks();
  auth.getSession.mockResolvedValue({ data: { session }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
  from.mockImplementation(() => queryMock());
  (notificationService.subscribeToNotifications as jest.Mock).mockReturnValue(subscription);

  // Ana is signed in, with a feed, notifications and an action waiting to sync
  useAuthStore.setState({
    isAuthenticated: true,
    isOnboardingComplete: true,
    isLoading: false,
    signOutIncomplete: false,
    user: user as never,
    session: session as never,
    profile: { id: user.id, onboarding_completed: true } as Profile,
  });
  usePrayerStore.setState({ prayers: [{ id: 'prayer-1' } as Prayer], loadedFeed: 'following' });
  useNotificationStore.setState({
    notifications: [{ id: 'notification-1' } as Notification],
    unreadCount: 1,
  });
  useNotificationStore.getState().subscribeToNotifications(user.id);
  await AsyncStorage.setItem(QUEUE_KEY, queuedAction);
});

describe('authStore.signOut', () => {
  it('leaves nothing of the user in the app', async () => {
    await useAuthStore.getState().signOut();

    expectNothingOfAnaLeft();
  });

  it('forgets the actions that were waiting to sync', async () => {
    await useAuthStore.getState().signOut();

    expect(await AsyncStorage.getItem(QUEUE_KEY)).toBeNull();
  });

  it('changes the app before the server has answered', async () => {
    // A connection that never answers
    auth.signOut.mockReturnValue(new Promise(() => undefined));

    void useAuthStore.getState().signOut();

    expectNothingOfAnaLeft();
    await settle();
    expect(await AsyncStorage.getItem(QUEUE_KEY)).toBeNull();
  });

  it('removes the session of this device only, in one call', async () => {
    await useAuthStore.getState().signOut();

    expect(auth.signOut.mock.calls).toEqual([[{ scope: 'local' }]]);
  });

  it('clears the push token as the user who left', async () => {
    const query = queryMock();
    from.mockReturnValue(query);

    await useAuthStore.getState().signOut();

    expect(from).toHaveBeenCalledWith('profile_private');
    expect(query.update).toHaveBeenCalledWith({ push_token: null, push_token_updated_at: null });
    expect(query.eq).toHaveBeenCalledWith('id', user.id);
    // The client holds no session by then, so the request carries the old one
    expect(query.setHeader).toHaveBeenCalledWith('Authorization', 'Bearer token-ana');
  });

  it('does not fail when the push token cannot be cleared', async () => {
    from.mockImplementation(() => {
      throw new Error('Network request failed');
    });

    await expect(useAuthStore.getState().signOut()).resolves.toBeUndefined();

    expect(useAuthStore.getState().signOutIncomplete).toBe(false);
  });

  it('does not fail when the server cannot be reached', async () => {
    auth.signOut.mockResolvedValue({ error: new Error('Network request failed') });

    await expect(useAuthStore.getState().signOut()).resolves.toBeUndefined();

    expect(useAuthStore.getState().signOutIncomplete).toBe(false);
  });

  it('says so when the session could not be removed from this device', async () => {
    auth.signOut.mockRejectedValue(new Error('Storage is not available'));

    await expect(useAuthStore.getState().signOut()).resolves.toBeUndefined();

    expectNothingOfAnaLeft();
    expect(useAuthStore.getState().signOutIncomplete).toBe(true);
  });

  it('forgets an earlier failed removal once a sign-out works', async () => {
    useAuthStore.setState({ signOutIncomplete: true });

    await useAuthStore.getState().signOut();

    expect(useAuthStore.getState().signOutIncomplete).toBe(false);
  });
});

describe('authStore.checkAuthStatus', () => {
  it('leaves nothing of the user when there is no session any more', async () => {
    auth.getSession.mockResolvedValue({ data: { session: null }, error: null });

    await useAuthStore.getState().checkAuthStatus();

    expectNothingOfAnaLeft();
    expect(await AsyncStorage.getItem(QUEUE_KEY)).toBeNull();
  });

  it('shows nothing of the user while the session cannot be read', async () => {
    auth.getSession.mockResolvedValue({
      data: { session: null },
      error: new Error('Network request failed'),
    });

    await useAuthStore.getState().checkAuthStatus();

    expectNoDataOfAnaLeft();
    expect(useAuthStore.getState().sessionCheckFailed).toBe(true);
  });

  it('keeps the actions waiting to sync while the session cannot be read', async () => {
    // The session has not ended: Retry signs the same user back in
    auth.getSession.mockResolvedValue({
      data: { session: null },
      error: new Error('Network request failed'),
    });

    await useAuthStore.getState().checkAuthStatus();

    expect(await AsyncStorage.getItem(QUEUE_KEY)).toBe(queuedAction);
  });
});

describe('authStore.handleSignedOut', () => {
  it('leaves nothing of the user when the auth client drops the session', async () => {
    useAuthStore.getState().handleSignedOut();

    expectNothingOfAnaLeft();
    await settle();
    expect(await AsyncStorage.getItem(QUEUE_KEY)).toBeNull();
  });

  it('wins over a launch check that settles later', async () => {
    let answer: (value: unknown) => void = () => undefined;
    auth.getSession.mockReturnValue(new Promise((resolve) => (answer = resolve)));
    const check = useAuthStore.getState().checkAuthStatus();

    useAuthStore.getState().handleSignedOut();
    answer({ data: { session: null }, error: new Error('Network request failed') });
    await check;

    expect(useAuthStore.getState()).toMatchObject({ isLoading: false, sessionCheckFailed: false });
  });
});
