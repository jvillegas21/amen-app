import React, { useRef, useState } from 'react';
import { StyleSheet, TextInput } from 'react-native';
import { AppText, Button, Input } from '@/components/ui';
import { authErrorMessage } from '@/services/auth/authErrors';
import { useAuthStore } from '@/store/auth/authStore';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { AuthStackScreenProps } from '@/types/navigation.types';
import AuthScreen from './components/AuthScreen';
import FormMessage from './components/FormMessage';
import { emailError } from './components/validation';

const MIN_PASSWORD = 8;

type Field = 'name' | 'email' | 'password';

/** Create an account: a name, an email and a password. */
const SignUpScreen: React.FC<AuthStackScreenProps<'SignUp'>> = ({ navigation }) => {
  const styles = useThemedStyles(makeStyles);
  const signUp = useAuthStore((state) => state.signUp);

  const [values, setValues] = useState<Record<Field, string>>({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState<Partial<Record<Field, string>>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const refs = {
    name: useRef<React.ComponentRef<typeof TextInput>>(null),
    email: useRef<React.ComponentRef<typeof TextInput>>(null),
    password: useRef<React.ComponentRef<typeof TextInput>>(null),
  };

  const change = (field: Field) => (value: string) => {
    setValues((current) => ({ ...current, [field]: value }));
    // A shown error goes as soon as the field is edited; it is checked again on submit
    if (errors[field]) setErrors((current) => ({ ...current, [field]: undefined }));
  };

  const validate = (): Partial<Record<Field, string>> => {
    const found: Partial<Record<Field, string>> = {};
    if (!values.name.trim()) found.name = 'Enter your name.';
    const email = emailError(values.email);
    if (email) found.email = email;
    if (values.password.length < MIN_PASSWORD) {
      found.password = `Use at least ${MIN_PASSWORD} characters.`;
    }
    return found;
  };

  const submit = async () => {
    if (sending) return;
    const found = validate();
    setErrors(found);
    setFormError(null);
    const firstInvalid = (['name', 'email', 'password'] as const).find((field) => found[field]);
    if (firstInvalid) {
      refs[firstInvalid].current?.focus();
      return;
    }

    const email = values.email.trim();
    setSending(true);
    try {
      const { needsVerification } = await signUp(email, values.password, values.name.trim());
      // With a session the navigator moves on to onboarding by itself
      if (needsVerification) navigation.navigate('VerifyEmail', { email });
    } catch (error) {
      setFormError(authErrorMessage(error, 'We could not create your account. Try again.'));
    } finally {
      setSending(false);
    }
  };

  return (
    <AuthScreen
      title="Create your account"
      subtitle="Join people who pray for one another."
      onBack={navigation.goBack}
    >
      <Input
        ref={refs.name}
        label="Name"
        hint="Shown with the prayers you share, unless you post anonymously."
        value={values.name}
        onChangeText={change('name')}
        error={errors.name}
        autoCapitalize="words"
        autoComplete="name"
        textContentType="name"
        returnKeyType="next"
        onSubmitEditing={() => refs.email.current?.focus()}
        containerStyle={styles.field}
      />
      <Input
        ref={refs.email}
        label="Email"
        value={values.email}
        onChangeText={change('email')}
        error={errors.email}
        keyboardType="email-address"
        inputMode="email"
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="email"
        textContentType="emailAddress"
        returnKeyType="next"
        onSubmitEditing={() => refs.password.current?.focus()}
        containerStyle={styles.field}
      />
      <Input
        ref={refs.password}
        label="Password"
        hint={`At least ${MIN_PASSWORD} characters.`}
        value={values.password}
        onChangeText={change('password')}
        error={errors.password}
        secureTextEntry
        autoCapitalize="none"
        autoCorrect={false}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="go"
        onSubmitEditing={submit}
        containerStyle={styles.field}
      />

      {!!formError && <FormMessage message={formError} />}

      <Button label="Create account" onPress={submit} loading={sending} />
      <AppText variant="caption" color="textSecondary" align="center" style={styles.terms}>
        By creating an account you agree to the Terms of Service and the Privacy Policy.
      </AppText>
      <Button
        label="I already have an account"
        variant="ghost"
        onPress={() => navigation.navigate('SignIn')}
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
    terms: {
      marginTop: t.space[3],
    },
    other: {
      marginTop: t.space[4],
    },
  });

export default SignUpScreen;
