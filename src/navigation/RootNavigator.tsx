import React, { useEffect, useMemo, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StyleSheet, View } from 'react-native';
import { ErrorState, LoadingState } from '@/components/ui';
import { useTokens } from '@/theme/ThemeContext';

import { RootStackParamList } from '@/types/navigation.types';
import { useAuthStore } from '@/store/auth/authStore';
import AuthNavigator from './AuthNavigator';
import { createNavigationTheme } from './headerUtils';
import MainNavigator from './MainNavigator';
import { navigationRef } from './navigationRef';

const Stack = createStackNavigator<RootStackParamList>();

/** How long the launch check may run before the user is offered a retry. */
export const BOOT_TIMEOUT_MS = 7000;

/**
 * Root Navigator - Manages authentication flow
 * Implements Single Responsibility Principle: Only handles Auth/Main split
 */
const InnerNavigator: React.FC<{ showMain: boolean }> = ({ showMain }) => {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        presentation: 'card',
      }}
    >
      {!showMain ? (
        <Stack.Screen name="Auth" component={AuthNavigator} />
      ) : (
        <Stack.Screen name="Main" component={MainNavigator} />
      )}
    </Stack.Navigator>
  );
};

const RootNavigator: React.FC = () => {
  const { isAuthenticated, checkAuthStatus } = useAuthStore();
  // Onboarding (inside AuthNavigator) is only for a profile that loaded and
  // says it is unfinished. A profile that is missing proves nothing.
  const needsOnboarding = useAuthStore(
    (state) => state.profile !== null && !state.profile.onboarding_completed
  );
  const t = useTokens();
  const navigationTheme = useMemo(() => createNavigationTheme(t), [t]);
  // Only the launch check gates rendering. Later auth loading must not unmount
  // navigation, or the current screen and its typed values are lost.
  const [boot, setBoot] = useState<'loading' | 'ready' | 'unreachable'>('loading');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      setBoot('unreachable');
    }, BOOT_TIMEOUT_MS);

    const runCheck = async () => {
      await checkAuthStatus();
      if (!isCurrent) return;
      clearTimeout(timer);

      const {
        isAuthenticated: signedIn,
        profileLoadFailed,
        sessionCheckFailed,
      } = useAuthStore.getState();
      // A session whose profile failed to load, or that could not be read,
      // means the backend could not be reached. After a timeout, only a
      // sign-in may replace the retry screen.
      const failed = signedIn ? profileLoadFailed : timedOut || sessionCheckFailed;
      setBoot(failed ? 'unreachable' : 'ready');
    };

    runCheck();

    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [attempt, checkAuthStatus]);

  if (boot !== 'ready') {
    return (
      <View style={[styles.fill, { backgroundColor: t.color.bg }]}>
        {boot === 'loading' ? (
          <LoadingState testID="boot-loading" />
        ) : (
          <ErrorState
            title="We could not reach the server"
            message="Check your connection and try again."
            retryLabel="Retry"
            onRetry={() => {
              setBoot('loading');
              setAttempt((n) => n + 1);
            }}
          />
        )}
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer ref={navigationRef} theme={navigationTheme}>
        <InnerNavigator showMain={isAuthenticated && !needsOnboarding} />
      </NavigationContainer>
    </SafeAreaProvider>
  );
};

const styles = StyleSheet.create({
  fill: {
    flex: 1,
  },
});

export default RootNavigator;
