/**
 * Boot behaviour: the launch check, the unreachable backend, missing
 * configuration and a screen that throws.
 */
import React from 'react';
import { Text, TextInput } from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import RootNavigator, { BOOT_TIMEOUT_MS } from '@/navigation/RootNavigator';
import ErrorBoundary from '@/components/ErrorBoundary';
import SetupRequired from '@/components/ui/SetupRequired';
import { useAuthStore } from '@/store/auth/authStore';
import { authService } from '@/services/auth/authService';
import { ThemeProvider } from '@/theme/ThemeContext';

jest.mock('@/services/auth/authService', () => ({
  authService: { getCurrentSession: jest.fn() },
}));

// The real provider renders nothing until native code reports the insets
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);

// The navigators behind the gate are stubs: these tests are about the gate
jest.mock('@/navigation/AuthNavigator', () => {
  const { TextInput: Input } = jest.requireActual('react-native');
  return () => <Input testID="email" />;
});
jest.mock('@/navigation/MainNavigator', () => {
  const { Text: Label } = jest.requireActual('react-native');
  return () => <Label>Main app</Label>;
});

const getCurrentSession = authService.getCurrentSession as jest.Mock;
const signedOut = { user: null, session: null, profile: null };
const signedIn = {
  user: { id: 'user1' },
  session: { access_token: 'token' },
  profile: { id: 'user1', onboarding_completed: true },
};

const renderApp = () => render(<RootNavigator />, { wrapper: ThemeProvider });
const advance = (ms: number) => act(async () => jest.advanceTimersByTimeAsync(ms));

describe('Boot', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    getCurrentSession.mockReset();
    useAuthStore.setState({
      user: null,
      session: null,
      profile: null,
      profileLoadFailed: false,
      isAuthenticated: false,
      isLoading: false,
      error: null,
    });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('shows the signed-out screens when there is no session', async () => {
    getCurrentSession.mockResolvedValue(signedOut);

    renderApp();
    await advance(0);

    expect(screen.getByTestId('email')).toBeTruthy();
  });

  it('keeps navigation mounted while a later auth request is loading', async () => {
    getCurrentSession.mockResolvedValue(signedOut);
    renderApp();
    await advance(0);
    fireEvent.changeText(screen.getByTestId('email'), 'typed@example.com');
    const input = screen.UNSAFE_getByType(TextInput);

    act(() => useAuthStore.setState({ isLoading: true }));
    act(() => useAuthStore.setState({ isLoading: false, error: 'Sign in failed' }));

    expect(screen.UNSAFE_getByType(TextInput)).toBe(input);
    expect(screen.queryByTestId('boot-loading')).toBeNull();
  });

  it('offers Retry within 8 seconds when the backend does not answer', async () => {
    getCurrentSession.mockReturnValueOnce(new Promise(() => {}));
    renderApp();
    expect(screen.getByTestId('boot-loading')).toBeTruthy();

    await advance(BOOT_TIMEOUT_MS);

    expect(BOOT_TIMEOUT_MS).toBeLessThan(8000);
    expect(screen.queryByTestId('boot-loading')).toBeNull();

    getCurrentSession.mockResolvedValue(signedIn);
    fireEvent.press(screen.getByLabelText('Retry'));
    await advance(0);

    expect(screen.getByText('Main app')).toBeTruthy();
  });

  it('offers Retry when a stored session cannot load its profile', async () => {
    getCurrentSession.mockResolvedValue({ ...signedIn, profile: null, profileLoadFailed: true });

    renderApp();
    await advance(0);

    expect(screen.getByLabelText('Retry')).toBeTruthy();
    expect(screen.queryByText('Main app')).toBeNull();
  });

  it('does not blame the server for a missing profile when the load did not fail', async () => {
    getCurrentSession.mockResolvedValue({ ...signedIn, profile: null });

    renderApp();
    await advance(0);

    expect(screen.queryByLabelText('Retry')).toBeNull();
    expect(screen.getByText('Main app')).toBeTruthy();
  });

  describe('a launch check superseded by Retry', () => {
    let settleFirst: { resolve: (value: unknown) => void; reject: (error: Error) => void };

    beforeEach(async () => {
      getCurrentSession.mockReturnValueOnce(
        new Promise((resolve, reject) => {
          settleFirst = { resolve, reject };
        })
      );
      renderApp();
      await advance(BOOT_TIMEOUT_MS);

      getCurrentSession.mockResolvedValue(signedIn);
      fireEvent.press(screen.getByLabelText('Retry'));
      await advance(0);
      expect(screen.getByText('Main app')).toBeTruthy();
    });

    it('cannot clear the profile when its own profile load fails late', async () => {
      settleFirst.resolve({ ...signedIn, profile: null, profileLoadFailed: true });
      await advance(0);

      expect(useAuthStore.getState().profile).toEqual(signedIn.profile);
      expect(screen.getByText('Main app')).toBeTruthy();
    });

    it('cannot sign the user out when it throws late', async () => {
      settleFirst.reject(new Error('network down'));
      await advance(0);

      expect(useAuthStore.getState().isAuthenticated).toBe(true);
      expect(screen.getByText('Main app')).toBeTruthy();
    });
  });
});

describe('Missing configuration', () => {
  it('shows the setup screen naming the variables', () => {
    render(<SetupRequired />, { wrapper: ThemeProvider });

    expect(screen.getByText('Setup required')).toBeTruthy();
    expect(screen.getByText(/EXPO_PUBLIC_SUPABASE_URL/)).toBeTruthy();
    expect(screen.getByText(/EXPO_PUBLIC_SUPABASE_ANON_KEY/)).toBeTruthy();
  });

  it('is flagged by the config instead of throwing on import', () => {
    jest.isolateModules(() => {
      jest.doMock('expo-constants', () => ({ default: { expoConfig: { extra: {} } } }));
      expect(jest.requireActual('@/config/supabase').isSupabaseConfigured).toBe(false);
    });
  });
});

describe('ErrorBoundary', () => {
  it('shows a fallback for a throwing screen and recovers on retry', () => {
    let shouldThrow = true;
    const Screen = () => {
      if (shouldThrow) throw new Error('boom');
      return <Text>Recovered</Text>;
    };

    render(
      <ErrorBoundary>
        <Screen />
      </ErrorBoundary>,
      { wrapper: ThemeProvider }
    );
    expect(screen.getByText('Something went wrong')).toBeTruthy();

    shouldThrow = false;
    fireEvent.press(screen.getByLabelText('Try again'));

    expect(screen.getByText('Recovered')).toBeTruthy();
  });
});
