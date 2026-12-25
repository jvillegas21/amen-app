import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { AuthStackParamList } from '@/types/navigation.types';
import { useAuthStore } from '@/store/auth/authStore';

// Auth Screen imports
import WelcomeScreen from '@/screens/auth/WelcomeScreen';
import SignInScreen from '@/screens/auth/SignInScreen';
import SignUpScreen from '@/screens/auth/SignUpScreen';
import ForgotPasswordScreen from '@/screens/auth/ForgotPasswordScreen';
import VerifyEmailScreen from '@/screens/auth/VerifyEmailScreen';
import OnboardingScreen from '@/screens/auth/OnboardingScreen';
import ProfileSetupScreen from '@/screens/auth/ProfileSetupScreen';
import LocationPermissionScreen from '@/screens/auth/LocationPermissionScreen';
import NotificationPermissionScreen from '@/screens/auth/NotificationPermissionScreen';

const Stack = createStackNavigator<AuthStackParamList>();

/**
 * Auth Navigator - Handles authentication and onboarding flow.
 * Signed out, it shows the sign-in screens. Once there is a session it swaps
 * them for onboarding, which RootNavigator keeps mounted until it is finished.
 */
const AuthNavigator: React.FC = () => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
      {isAuthenticated ? (
        <Stack.Group>
          <Stack.Screen name="Onboarding" component={OnboardingScreen} />
          <Stack.Screen name="ProfileSetup" component={ProfileSetupScreen} />
          <Stack.Screen name="LocationPermission" component={LocationPermissionScreen} />
          <Stack.Screen name="NotificationPermission" component={NotificationPermissionScreen} />
        </Stack.Group>
      ) : (
        <Stack.Group>
          <Stack.Screen name="Welcome" component={WelcomeScreen} />
          <Stack.Screen name="SignIn" component={SignInScreen} />
          <Stack.Screen name="SignUp" component={SignUpScreen} />
          <Stack.Screen name="ForgotPassword" component={ForgotPasswordScreen} />
          <Stack.Screen name="VerifyEmail" component={VerifyEmailScreen} />
        </Stack.Group>
      )}
    </Stack.Navigator>
  );
};

export default AuthNavigator;
