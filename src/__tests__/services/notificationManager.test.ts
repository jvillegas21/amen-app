/**
 * The bell's manager across accounts: after one user leaves, the next one gets
 * their own subscription, and a start-up still running for the first user
 * neither subscribes for them nor blocks the next user.
 */
import { notificationManager } from '@/services/notifications/notificationManager';
import { pushNotificationService } from '@/services/notifications/pushNotificationService';
import { useNotificationStore } from '@/store/notification/notificationStore';

jest.mock('@/config/supabase', () => ({ supabase: {} }));
jest.mock('@/services/api/notificationService');
jest.mock('@/services/notifications/pushNotificationService', () => ({
  pushNotificationService: {
    registerForPushNotifications: jest.fn(),
    setupNotificationListeners: jest.fn(),
  },
}));

const register = pushNotificationService.registerForPushNotifications as jest.Mock;
const setupListeners = pushNotificationService.setupNotificationListeners as jest.Mock;
const subscribe = jest.fn();
const listener = () => ({ remove: jest.fn() });

describe('notificationManager', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    notificationManager.cleanup();
    register.mockResolvedValue('push-token');
    setupListeners.mockImplementation(() => ({
      notificationListener: listener(),
      responseListener: listener(),
    }));
    useNotificationStore.setState({
      subscribeToNotifications: subscribe,
      fetchNotifications: jest.fn().mockResolvedValue(undefined),
      updateUnreadCount: jest.fn().mockResolvedValue(undefined),
    });
  });

  it('subscribes the next user after the first one left', async () => {
    await notificationManager.initialize('user-ana');
    notificationManager.cleanup();
    await notificationManager.initialize('user-lee');

    expect(subscribe.mock.calls).toEqual([['user-ana'], ['user-lee']]);
  });

  it('does not subscribe a user who left while it was starting', async () => {
    let finishRegistration: (token: string) => void = () => undefined;
    register.mockReturnValueOnce(new Promise((resolve) => (finishRegistration = resolve)));

    const starting = notificationManager.initialize('user-ana');
    notificationManager.cleanup();
    finishRegistration('push-token');
    await starting;
    await notificationManager.initialize('user-lee');

    expect(subscribe.mock.calls).toEqual([['user-lee']]);
  });
});
