/**
 * Signing out: the notification store keeps nothing of the previous user, and
 * nothing they were still loading may arrive afterwards.
 */
import { notificationService } from '@/services/api/notificationService';
import { useAuthStore } from '@/store/auth/authStore';
import { useNotificationStore } from '@/store/notification/notificationStore';
import { Notification, Profile } from '@/types/database.types';

jest.mock('@/config/supabase', () => ({ supabase: {} }));
jest.mock('@/services/api/notificationService');

const mockService = notificationService as jest.Mocked<typeof notificationService>;

const notification: Notification = {
  id: 'notification-1',
  user_id: 'user-ana',
  type: 'prayer_prayed_for',
  title: 'Someone prayed for you',
  body: 'Lee prayed for your prayer.',
  payload: {},
  read: false,
  sent_push: false,
  sent_email: false,
  created_at: '2026-12-01T10:00:00Z',
  expires_at: '2027-01-01T10:00:00Z',
};

const signInAs = (id: string | null) =>
  useAuthStore.setState({ profile: id ? ({ id } as Profile) : null });

/** A request the test answers by hand. */
const pending = <T,>() => {
  let resolve: (value: T) => void = () => undefined;
  let reject: (error: Error) => void = () => undefined;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

describe('notificationStore.reset', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useNotificationStore.getState().reset();
    signInAs('user-ana');
  });

  it('clears everything that belonged to the user', () => {
    useNotificationStore.setState({
      notifications: [notification],
      unreadCount: 3,
      isLoading: true,
      isRefreshing: true,
      hasMore: false,
      currentPage: 4,
      error: 'Failed to fetch notifications',
    });

    useNotificationStore.getState().reset();

    expect(useNotificationStore.getState()).toMatchObject({
      notifications: [],
      unreadCount: 0,
      isLoading: false,
      isRefreshing: false,
      hasMore: true,
      currentPage: 1,
      error: null,
      subscription: null,
    });
  });

  it('stops listening for live notifications', () => {
    const subscription = { topic: 'notifications:user-ana' };
    mockService.subscribeToNotifications.mockReturnValue(subscription as never);
    useNotificationStore.getState().subscribeToNotifications('user-ana');

    useNotificationStore.getState().reset();

    expect(mockService.unsubscribeFromNotifications).toHaveBeenCalledWith(subscription);
    expect(useNotificationStore.getState().subscription).toBeNull();
  });

  it('drops notifications that were still loading when the user left', async () => {
    const request = pending<Notification[]>();
    mockService.getNotifications.mockReturnValue(request.promise);
    const loading = useNotificationStore.getState().fetchNotifications();
    await new Promise((resolve) => setImmediate(resolve));
    expect(mockService.getNotifications).toHaveBeenCalledWith('user-ana', 1, 20);

    signInAs(null);
    useNotificationStore.getState().reset();
    request.resolve([notification]);
    await loading;

    expect(useNotificationStore.getState().notifications).toEqual([]);
  });

  it('drops a refresh that settles after another user signed in', async () => {
    const request = pending<Notification[]>();
    mockService.getNotifications.mockReturnValue(request.promise);
    const refreshing = useNotificationStore.getState().refreshNotifications();
    await new Promise((resolve) => setImmediate(resolve));

    useNotificationStore.getState().reset();
    signInAs('user-lee');
    request.resolve([notification]);
    await refreshing;

    expect(useNotificationStore.getState().notifications).toEqual([]);
  });

  it('drops a failure that arrives after the user left', async () => {
    const request = pending<Notification[]>();
    mockService.getNotifications.mockReturnValue(request.promise);
    const loading = useNotificationStore.getState().fetchNotifications();
    await new Promise((resolve) => setImmediate(resolve));

    signInAs(null);
    useNotificationStore.getState().reset();
    request.reject(new Error('Network request failed'));
    await loading;

    expect(useNotificationStore.getState().error).toBeNull();
  });

  it('drops an unread count that arrives after the user left', async () => {
    const request = pending<number>();
    mockService.getUnreadCount.mockReturnValue(request.promise);
    const counting = useNotificationStore.getState().updateUnreadCount();
    await new Promise((resolve) => setImmediate(resolve));

    signInAs(null);
    useNotificationStore.getState().reset();
    request.resolve(7);
    await counting;

    expect(useNotificationStore.getState().unreadCount).toBe(0);
  });

  it('still loads the notifications of the signed-in user', async () => {
    mockService.getNotifications.mockResolvedValue([notification]);

    await useNotificationStore.getState().fetchNotifications();

    expect(useNotificationStore.getState().notifications).toEqual([notification]);
  });
});
