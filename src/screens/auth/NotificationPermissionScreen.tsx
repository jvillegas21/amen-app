import React, { useState } from 'react';
import * as Notifications from 'expo-notifications';
import { authErrorMessage } from '@/services/auth/authErrors';
import { useAuthStore } from '@/store/auth/authStore';
import { AuthStackScreenProps } from '@/types/navigation.types';
import PermissionPrompt from './components/PermissionPrompt';

/** Onboarding step 4: explain notifications, ask if chosen, then open the app. */
const NotificationPermissionScreen: React.FC<AuthStackScreenProps<'NotificationPermission'>> = ({
  navigation,
}) => {
  const { updateProfile, completeOnboarding } = useAuthStore();
  const [busy, setBusy] = useState<'allow' | 'skip' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const finish = async (choice: 'allow' | 'skip') => {
    setError(null);
    setBusy(choice);
    try {
      const granted =
        choice === 'allow' && (await Notifications.requestPermissionsAsync()).status === 'granted';
      await updateProfile({ push_notifications: granted });
      // RootNavigator opens the app once the profile says onboarding is done
      await completeOnboarding();
    } catch (failure) {
      setError(authErrorMessage(failure, 'We could not finish setting up. Try again.'));
      setBusy(null);
    }
  };

  return (
    <PermissionPrompt
      step={4}
      title="Know when someone prays for you"
      subtitle="Amen can tell you the moment it happens. It is optional."
      reasons={[
        { icon: 'heart-outline', text: 'Someone prayed for your request.' },
        { icon: 'chatbubble-outline', text: 'Someone left you a word of encouragement.' },
        { icon: 'sparkles-outline', text: 'A prayer you prayed for was answered.' },
      ]}
      allowLabel="Turn on notifications"
      onAllow={() => finish('allow')}
      onSkip={() => finish('skip')}
      onBack={navigation.goBack}
      busy={busy}
      error={error}
    />
  );
};

export default NotificationPermissionScreen;
