import React, { useEffect, useState } from 'react';
import { StyleSheet } from 'react-native';
import { AppText, Button, Input } from '@/components/ui';
import { authErrorMessage } from '@/services/auth/authErrors';
import { authService } from '@/services/auth/authService';
import { resendWaitLeft } from '@/services/auth/resendWait';
import { useAuthStore } from '@/store/auth/authStore';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { AuthStackScreenProps } from '@/types/navigation.types';
import AuthScreen from './components/AuthScreen';
import FormMessage from './components/FormMessage';

const CODE_LENGTH = 6;

/** Confirm a new account with the code from the sign-up email. */
const VerifyEmailScreen: React.FC<AuthStackScreenProps<'VerifyEmail'>> = ({ navigation, route }) => {
  const styles = useThemedStyles(makeStyles);
  const verifyEmail = useAuthStore((state) => state.verifyEmail);
  const { email } = route.params;

  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState<string | undefined>();
  const [message, setMessage] = useState<{ text: string; tone: 'error' | 'success' } | null>(null);
  const [sending, setSending] = useState(false);
  const [resending, setResending] = useState(false);
  // Counted from when the last code was requested, not from when this screen opened
  const [wait, setWait] = useState(() => resendWaitLeft(email));
  const waiting = wait > 0;

  useEffect(() => {
    if (!waiting) return;
    const timer = setInterval(() => setWait(resendWaitLeft(email)), 1000);
    return () => clearInterval(timer);
  }, [waiting, email]);

  const submit = async () => {
    if (sending) return;
    // Codes are often pasted with spaces or a dash
    const digits = code.replace(/\D/g, '');
    setMessage(null);
    if (digits.length !== CODE_LENGTH) {
      setCodeError(`Enter the ${CODE_LENGTH}-digit code from the email.`);
      return;
    }

    setSending(true);
    try {
      // On success the navigator moves on to onboarding by itself
      await verifyEmail(email, digits);
    } catch (error) {
      setMessage({
        text: authErrorMessage(error, 'We could not confirm your email. Try again.'),
        tone: 'error',
      });
    } finally {
      setSending(false);
    }
  };

  const resend = async () => {
    if (resending) return;
    setMessage(null);
    setResending(true);
    try {
      await authService.resendVerification(email);
      setWait(resendWaitLeft(email));
      setMessage({ text: `If ${email} can be used, a new code is on its way.`, tone: 'success' });
    } catch (error) {
      setMessage({
        text: authErrorMessage(error, 'We could not send a new code. Try again.'),
        tone: 'error',
      });
    } finally {
      setResending(false);
    }
  };

  return (
    <AuthScreen
      title="Check your email"
      subtitle={
        <>
          If <AppText variant="bodyStrong">{email}</AppText> can be used for a new account, we sent
          it a {CODE_LENGTH}-digit code. Enter it here to finish creating your account.
        </>
      }
      onBack={navigation.goBack}
    >
      <Input
        label={`${CODE_LENGTH}-digit code`}
        hint="It can take a minute to arrive, and it may land in spam."
        value={code}
        onChangeText={(value) => {
          setCode(value);
          if (codeError) setCodeError(undefined);
        }}
        error={codeError}
        keyboardType="number-pad"
        inputMode="numeric"
        autoComplete="one-time-code"
        textContentType="oneTimeCode"
        returnKeyType="done"
        onSubmitEditing={submit}
        containerStyle={styles.field}
      />

      {!!message && <FormMessage message={message.text} tone={message.tone} />}

      <Button label="Confirm email" onPress={submit} loading={sending} />
      <Button
        label={waiting ? `Send a new code in ${wait} s` : 'Send a new code'}
        variant="ghost"
        onPress={resend}
        loading={resending}
        disabled={waiting}
        style={styles.other}
      />
      <Button
        label="I confirmed with the link in the email"
        variant="ghost"
        onPress={() => navigation.navigate('SignIn')}
      />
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

export default VerifyEmailScreen;
