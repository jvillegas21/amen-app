import React, { useState } from 'react';
import { StyleSheet } from 'react-native';
import { AppText, Button, Input } from '@/components/ui';
import { authErrorMessage } from '@/services/auth/authErrors';
import { useAuthStore } from '@/store/auth/authStore';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { AuthStackScreenProps } from '@/types/navigation.types';
import AuthScreen from './components/AuthScreen';
import FormMessage from './components/FormMessage';
import { emailError } from './components/validation';

/** Ask for a password reset link by email. */
const ForgotPasswordScreen: React.FC<AuthStackScreenProps<'ForgotPassword'>> = ({ navigation }) => {
  const styles = useThemedStyles(makeStyles);
  const resetPassword = useAuthStore((state) => state.resetPassword);

  const [email, setEmail] = useState('');
  const [fieldError, setFieldError] = useState<string | undefined>();
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);

  const submit = async () => {
    if (sending) return;
    const found = emailError(email);
    setFieldError(found);
    setFormError(null);
    if (found) return;

    setSending(true);
    try {
      await resetPassword(email.trim());
      setSentTo(email.trim());
    } catch (error) {
      setFormError(authErrorMessage(error, 'We could not send the reset link. Try again.'));
    } finally {
      setSending(false);
    }
  };

  if (sentTo) {
    return (
      <AuthScreen
        title="Check your email"
        subtitle={
          <>
            If an account exists for <AppText variant="bodyStrong">{sentTo}</AppText>, a link to
            reset the password is on its way. It can take a minute, and it may land in spam.
          </>
        }
        onBack={navigation.goBack}
      >
        <Button label="Back to sign in" onPress={() => navigation.navigate('SignIn')} />
        <Button
          label="Use a different email"
          variant="ghost"
          onPress={() => setSentTo(null)}
          style={styles.other}
        />
      </AuthScreen>
    );
  }

  return (
    <AuthScreen
      title="Reset your password"
      subtitle="Enter the email you signed up with and we will send you a reset link."
      onBack={navigation.goBack}
    >
      <Input
        label="Email"
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (fieldError) setFieldError(undefined);
        }}
        error={fieldError}
        keyboardType="email-address"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        returnKeyType="send"
        onSubmitEditing={submit}
        containerStyle={styles.field}
      />

      {!!formError && <FormMessage message={formError} />}

      <Button label="Send reset link" onPress={submit} loading={sending} />
    </AuthScreen>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    field: {
      marginBottom: t.space[5],
    },
    other: {
      marginTop: t.space[3],
    },
  });

export default ForgotPasswordScreen;
