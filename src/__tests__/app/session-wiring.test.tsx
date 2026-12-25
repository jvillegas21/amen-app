/**
 * What App.tsx wires to the session: the bell's manager follows the signed-in
 * user, and a session the auth client drops on its own signs the app out.
 */
import React from 'react';
import { act, render } from '@testing-library/react-native';
import App from '../../../App';
import { supabase } from '@/config/supabase';
import { notificationManager } from '@/services/notifications/notificationManager';
import { useAuthStore } from '@/store/auth/authStore';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { Prayer, Profile } from '@/types/database.types';

jest.mock('@/config/supabase', () => ({
  isSupabaseConfigured: true,
  supabase: { auth: { onAuthStateChange: jest.fn() } },
}));
jest.mock('@/navigation/RootNavigator', () => () => null);
jest.mock('@/services/notifications/notificationManager', () => ({
  notificationManager: { initialize: jest.fn(), cleanup: jest.fn() },
}));
jest.mock('@/services/realtime/prayerRealtimeService');
jest.mock('@/services/api/notificationService');
jest.mock('expo-font', () => ({ useFonts: () => [true, null] }));
jest.mock('expo-splash-screen', () => ({
  preventAutoHideAsync: jest.fn(),
  hideAsync: jest.fn(),
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);

const onAuthStateChange = supabase.auth.onAuthStateChange as jest.Mock;
const initialize = notificationManager.initialize as jest.Mock;
const cleanup = notificationManager.cleanup as jest.Mock;
const unsubscribe = jest.fn();

const signInAs = (id: string | null) =>
  act(() => {
    useAuthStore.setState({
      profile: id ? ({ id, onboarding_completed: true } as Profile) : null,
      isAuthenticated: !!id,
    });
  });

describe('App', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    onAuthStateChange.mockReturnValue({ data: { subscription: { unsubscribe } } });
    useAuthStore.setState({ profile: null, user: null, session: null, isAuthenticated: false });
  });

  it('starts the bell again for the next user', () => {
    render(<App />);

    signInAs('user-ana');
    expect(initialize.mock.calls).toEqual([['user-ana']]);
    expect(cleanup).not.toHaveBeenCalled();

    signInAs(null);
    expect(cleanup).toHaveBeenCalledTimes(1);

    signInAs('user-lee');
    expect(initialize.mock.calls).toEqual([['user-ana'], ['user-lee']]);
  });

  it('signs the app out when the auth client drops the session', () => {
    render(<App />);
    signInAs('user-ana');
    usePrayerStore.setState({ prayers: [{ id: 'prayer-1' } as Prayer] });
    const [listener] = onAuthStateChange.mock.calls[0];

    act(() => listener('TOKEN_REFRESHED', { user: { id: 'user-ana' } }));
    expect(useAuthStore.getState().isAuthenticated).toBe(true);

    act(() => listener('SIGNED_OUT', null));

    expect(useAuthStore.getState()).toMatchObject({
      isAuthenticated: false,
      profile: null,
      user: null,
      session: null,
      isLoading: false,
    });
    expect(usePrayerStore.getState().prayers).toEqual([]);
  });

  it('stops listening when it unmounts', () => {
    render(<App />).unmount();

    expect(unsubscribe).toHaveBeenCalled();
  });
});
