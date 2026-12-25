import React, { useEffect, useState } from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createStackNavigator } from '@react-navigation/stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { useTheme } from '@/theme/ThemeContext';

import { RootStackParamList } from '@/types/navigation.types';
import { useAuthStore } from '@/store/auth/authStore';
import AuthNavigator from './AuthNavigator';
import MainNavigator from './MainNavigator';
import { navigationRef } from './navigationRef';

const Stack = createStackNavigator<RootStackParamList>();

/** How long the launch check may run before the user is offered a retry. */
export const BOOT_TIMEOUT_MS = 7000;

/**
 * Root Navigator - Manages authentication flow
 * Implements Single Responsibility Principle: Only handles Auth/Main split
 */
const InnerNavigator: React.FC<{ isAuthenticated: boolean }> = ({ isAuthenticated }) => {
  return (
    <Stack.Navigator
      screenOptions={{
        headerShown: false,
        presentation: 'card',
      }}
    >
      {!isAuthenticated ? (
        <Stack.Screen name="Auth" component={AuthNavigator} />
      ) : (
        <Stack.Screen name="Main" component={MainNavigator} />
      )}
    </Stack.Navigator>
  );
};

const RootNavigator: React.FC = () => {
  const { isAuthenticated, checkAuthStatus } = useAuthStore();
  const { theme } = useTheme();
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

      const { isAuthenticated: signedIn, profileLoadFailed } = useAuthStore.getState();
      // A session whose profile failed to load means the backend could not be
      // reached. After a timeout, only a sign-in may replace the retry screen.
      const failed = signedIn ? profileLoadFailed : timedOut;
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
      <View style={[styles.center, { backgroundColor: theme.colors.background.primary }]}>
        {boot === 'loading' ? (
          <ActivityIndicator
            testID="boot-loading"
            size="large"
            color={theme.colors.primary[600]}
          />
        ) : (
          <>
            <Text style={[theme.typography.body.medium, styles.message, { color: theme.colors.text.primary }]}>
              We could not reach the server. Check your connection and try again.
            </Text>
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Retry"
              onPress={() => {
                setBoot('loading');
                setAttempt((n) => n + 1);
              }}
              style={[styles.button, { backgroundColor: theme.colors.primary[600] }]}
            >
              <Text style={[theme.typography.button.medium, { color: theme.colors.text.inverse }]}>
                Retry
              </Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer ref={navigationRef}>
        <InnerNavigator isAuthenticated={isAuthenticated} />
      </NavigationContainer>
    </SafeAreaProvider>
  );
};

const styles = StyleSheet.create({
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 24,
  },
  message: {
    textAlign: 'center',
    marginBottom: 24,
  },
  button: {
    minHeight: 44,
    minWidth: 120,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 24,
  },
});

export default RootNavigator;
