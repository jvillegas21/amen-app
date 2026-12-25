import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { useFonts } from 'expo-font';
// One import per weight, so only these three font files are bundled
import { Lora_400Regular } from '@expo-google-fonts/lora/400Regular';
import { Lora_400Regular_Italic } from '@expo-google-fonts/lora/400Regular_Italic';
import { Lora_600SemiBold } from '@expo-google-fonts/lora/600SemiBold';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StyleSheet } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';

import ErrorBoundary from '@/components/ErrorBoundary';
import SetupRequired from '@/components/ui/SetupRequired';
import { ToastProvider } from '@/components/ui/Toast';
import { isSupabaseConfigured } from '@/config/supabase';
import { ReducedMotionProvider } from '@/hooks/useReducedMotion';
import RootNavigator from '@/navigation/RootNavigator';
import { useAuthStore } from '@/store/auth/authStore';
import { authService } from '@/services/auth/authService';
import { notificationManager } from '@/services/notifications/notificationManager';
import { ThemeProvider, useTokens } from '@/theme/ThemeContext';

// Keep the splash screen visible until the first render
SplashScreen.preventAutoHideAsync();

// Create a client for React Query
const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 2,
      staleTime: 5 * 60 * 1000, // 5 minutes
      gcTime: 10 * 60 * 1000, // 10 minutes
    },
  },
});

/** Dark icons on the cream header, light icons in the dark theme. */
const ThemedStatusBar: React.FC = () => {
  const { isDark } = useTokens();
  return <StatusBar style={isDark ? 'light' : 'dark'} />;
};

/**
 * Root App Component
 * Implements Dependency Injection Pattern: Provides global services to the app
 */
export default function App() {
  const profileId = useAuthStore((state) => state.profile?.id);
  const [fontsLoaded, fontError] = useFonts({
    Lora_400Regular,
    Lora_400Regular_Italic,
    Lora_600SemiBold,
  });
  // If the fonts cannot load, the app still opens, in the system font
  const fontsReady = fontsLoaded || !!fontError;

  // RootNavigator renders its own loading state, so the splash can go once
  // text can be drawn
  useEffect(() => {
    if (fontsReady) SplashScreen.hideAsync();
  }, [fontsReady]);

  // The bell follows the signed-in user: it stops when they leave (or the app
  // unmounts) and starts again for whoever signs in next
  useEffect(() => {
    if (!profileId) return;
    notificationManager.initialize(profileId);
    return () => notificationManager.cleanup();
  }, [profileId]);

  // A session the auth client drops on its own (revoked, refresh rejected)
  // must sign the app out like a sign-out the user asked for
  useEffect(() => {
    const { data } = authService.onSignedOut(() => useAuthStore.getState().handleSignedOut());
    return () => data.subscription.unsubscribe();
  }, []);

  if (!fontsReady) return null;

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <ReducedMotionProvider>
          <SafeAreaProvider>
            <GestureHandlerRootView style={styles.container}>
              <ToastProvider>
                <ErrorBoundary>
                  {isSupabaseConfigured ? <RootNavigator /> : <SetupRequired />}
                </ErrorBoundary>
              </ToastProvider>
              <ThemedStatusBar />
            </GestureHandlerRootView>
          </SafeAreaProvider>
        </ReducedMotionProvider>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
