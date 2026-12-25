import React, { useState } from 'react';
import * as Location from 'expo-location';
import { useToast } from '@/components/ui';
import { useAuthStore } from '@/store/auth/authStore';
import { AuthStackScreenProps } from '@/types/navigation.types';
import PermissionPrompt from './components/PermissionPrompt';

/** Onboarding step 3: explain location, then ask only if the user chooses to. */
const LocationPermissionScreen: React.FC<AuthStackScreenProps<'LocationPermission'>> = ({
  navigation,
}) => {
  const updateProfile = useAuthStore((state) => state.updateProfile);
  const { showToast } = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const allow = async () => {
    setError(null);
    setBusy(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status === 'granted') {
        const { coords } = await Location.getCurrentPositionAsync({});
        await updateProfile({
          location_lat: coords.latitude,
          location_lon: coords.longitude,
          location_granularity: 'city',
        });
        showToast({ message: 'Location is on.', tone: 'success' });
      } else {
        showToast({ message: 'Location stays off. You can turn it on in Settings.' });
      }
      navigation.navigate('NotificationPermission');
    } catch {
      setError('We could not turn on location. Try again, or choose Not now.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <PermissionPrompt
      step={3}
      title="See prayers near you"
      subtitle="Amen can show you prayer requests from your area. It is optional."
      reasons={[
        { icon: 'location-outline', text: 'Find prayers and people praying close to home.' },
        { icon: 'eye-off-outline', text: 'Others see your city at most, never your exact position.' },
        { icon: 'phone-portrait-outline', text: 'Used only while the app is open.' },
      ]}
      allowLabel="Allow location"
      onAllow={allow}
      onSkip={() => navigation.navigate('NotificationPermission')}
      onBack={navigation.goBack}
      busy={busy ? 'allow' : null}
      error={error}
    />
  );
};

export default LocationPermissionScreen;
