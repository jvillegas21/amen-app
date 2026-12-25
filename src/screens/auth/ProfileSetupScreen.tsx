import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Avatar, Button, Input } from '@/components/ui';
import { authErrorMessage } from '@/services/auth/authErrors';
import { useAuthStore } from '@/store/auth/authStore';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { AuthStackScreenProps } from '@/types/navigation.types';
import AuthScreen from './components/AuthScreen';
import FormMessage from './components/FormMessage';

const MAX_BIO = 500;

/** Onboarding step 2: how the new member appears to others. */
const ProfileSetupScreen: React.FC<AuthStackScreenProps<'ProfileSetup'>> = ({ navigation }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { user, profile, updateProfile } = useAuthStore();

  // The name typed at sign-up is in the account's metadata; the profile row
  // may have been created with a placeholder taken from the email address
  const signUpName: unknown = user?.user_metadata?.display_name;
  const [name, setName] = useState(
    typeof signUpName === 'string' && signUpName ? signUpName : (profile?.display_name ?? '')
  );
  const [bio, setBio] = useState(profile?.bio ?? '');
  const [city, setCity] = useState(profile?.location_city ?? '');
  const [nameError, setNameError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const submit = async () => {
    if (saving) return;
    setFormError(null);
    if (!name.trim()) {
      setNameError('Enter the name others will see.');
      return;
    }

    setSaving(true);
    try {
      await updateProfile({
        display_name: name.trim(),
        bio: bio.trim() || undefined,
        location_city: city.trim() || undefined,
      });
      navigation.navigate('LocationPermission');
    } catch (error) {
      setFormError(authErrorMessage(error, 'We could not save your profile. Try again.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <AuthScreen
      title="Set up your profile"
      subtitle="This is how others see you when you share or pray. You can change it later."
      onBack={navigation.goBack}
      step={2}
    >
      <View style={styles.avatar}>
        <Avatar name={name} size={t.space[20]} />
      </View>

      <Input
        label="Name"
        value={name}
        onChangeText={(value) => {
          setName(value);
          if (nameError) setNameError(undefined);
        }}
        error={nameError}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        containerStyle={styles.field}
      />
      <Input
        label="About you (optional)"
        hint={`${bio.length} of ${MAX_BIO} characters`}
        value={bio}
        onChangeText={setBio}
        multiline
        maxLength={MAX_BIO}
        containerStyle={styles.field}
      />
      <Input
        label="City (optional)"
        hint="Shown on your profile."
        value={city}
        onChangeText={setCity}
        autoCapitalize="words"
        autoComplete="postal-address-locality"
        textContentType="addressCity"
        containerStyle={styles.field}
      />

      {!!formError && <FormMessage message={formError} />}

      <Button label="Continue" onPress={submit} loading={saving} />
    </AuthScreen>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    avatar: {
      alignItems: 'center',
      marginBottom: t.space[6],
    },
    field: {
      marginBottom: t.space[5],
    },
  });

export default ProfileSetupScreen;
