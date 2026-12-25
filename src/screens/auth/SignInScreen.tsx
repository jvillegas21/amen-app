import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { Button, Input } from '@/components/ui';
import { authErrorCode, authErrorMessage } from '@/services/auth/authErrors';
import { useAuthStore } from '@/store/auth/authStore';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { AuthStackScreenProps } from '@/types/navigation.types';
import AuthScreen from './components/AuthScreen';
import FormMessage from './components/FormMessage';
import { emailError } from './components/validation';

/** Sign in with email and password. */
const SignInScreen: React.FC<AuthStackScreenProps<'SignIn'>> = ({ navigation }) => {
  const styles = useThemedStyles(makeStyles);
  const signIn = useAuthStore((state) => state.signIn);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<{ email?: string; password?: string }>({});
  const [formError, setFormError] = useState<string | null>(null);
  // Set when the account exists but its email was never confirmed
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const emailRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  const passwordRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const submit = async () => {
    if (sending) return;
    const found = {
      email: emailError(email),
      password: password ? undefined : 'Enter your password.',
    };
    setErrors(found);
    setFormError(null);
    setUnconfirmedEmail(null);
    if (found.email || found.password) {
      (found.email ? emailRef : passwordRef).current?.focus();
      return;
    }

    setSending(true);
    try {
      await signIn(email.trim(), password);
    } catch (error) {
      setFormError(authErrorMessage(error, 'We could not sign you in. Try again.'));
      if (authErrorCode(error) === 'email_not_confirmed') setUnconfirmedEmail(email.trim());
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthScreen
      title="Welcome back"
      subtitle="Sign in to see who is praying with you."
      onBack={navigation.goBack}
    >
      <Input
        ref={emailRef}
        label="Email"
        value={email}
        onChangeText={(value) => {
          setEmail(value);
          if (errors.email) setErrors((current) => ({ ...current, email: undefined }));
        }}
        error={errors.email}
        keyboardType="email-address"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="username"
        returnKeyType="next"
        onSubmitEditing={() => passwordRef.current?.focus()}
        containerStyle={styles.field}
      />
      <Input
        ref={passwordRef}
        label="Password"
        value={password}
        onChangeText={(value) => {
          setPassword(value);
          if (errors.password) setErrors((current) => ({ ...current, password: undefined }));
        }}
        error={errors.password}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="go"
        onSubmitEditing={submit}
      />
      <Button
        label="Forgot password?"
        variant="ghost"
        fullWidth={false}
        onPress={() => navigation.navigate('ForgotPassword')}
        style={styles.forgot}
      />

      {!!formError && <FormMessage message={formError} />}
      {!!unconfirmedEmail && (
        <Button
          label="Enter confirmation code"
          variant="secondary"
          onPress={() => navigation.navigate('VerifyEmail', { email: unconfirmedEmail })}
          style={styles.confirm}
        />
      )}

      <Button label="Sign in" onPress={submit} loading={sending} />
      <Button
        label="Create an account"
        variant="ghost"
        onPress={() => navigation.navigate('SignUp')}
        style={styles.other}
      />
    </AuthScreen>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    field: {
      marginBottom: t.space[5],
    },
    forgot: {
      alignSelf: 'flex-end',
      marginTop: t.space[1],
      marginBottom: t.space[4],
      paddingHorizontal: t.space[0],
    },
    confirm: {
      marginBottom: t.space[3],
    },
    other: {
      marginTop: t.space[4],
    },
  });

export default SignInScreen;
