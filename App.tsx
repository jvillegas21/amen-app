import React, { useEffect } from 'react';
import { StatusBar } from 'expo-status-bar';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { StyleSheet } from 'react-native';
import * as SplashScreen from 'expo-splash-screen';

import ErrorBoundary from '@/components/ErrorBoundary';
import SetupRequired from '@/components/ui/SetupRequired';
import { isSupabaseConfigured } from '@/config/supabase';
import RootNavigator from '@/navigation/RootNavigator';
import { useAuthStore } from '@/store/auth/authStore';
import { notificationManager } from '@/services/notifications/notificationManager';
import { ThemeProvider } from '@/theme/ThemeContext';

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

/**
 * Root App Component
 * Implements Dependency Injection Pattern: Provides global services to the app
 */
export default function App() {
  const profileId = useAuthStore((state) => state.profile?.id);

  // RootNavigator renders its own loading state, so the splash can go right away
  useEffect(() => {
    SplashScreen.hideAsync();
  }, []);

  useEffect(() => {
    if (profileId) {
      notificationManager.initialize(profileId);
    }
  }, [profileId]);

  // Cleanup notification system when app unmounts
  useEffect(() => {
    return () => {
      notificationManager.cleanup();
    };
  }, []);

  return (
    <QueryClientProvider client={queryClient}>
      <ThemeProvider>
        <GestureHandlerRootView style={styles.container}>
          <ErrorBoundary>
            {isSupabaseConfigured ? <RootNavigator /> : <SetupRequired />}
          </ErrorBoundary>
          <StatusBar style="light" />
        </GestureHandlerRootView>
      </ThemeProvider>
    </QueryClientProvider>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
