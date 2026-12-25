import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText, Button } from '@/components/ui';
import { useAuthStore } from '@/store/auth/authStore';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { AuthStackScreenProps } from '@/types/navigation.types';
import AuthScreen from './components/AuthScreen';
import { JOURNEY } from './components/journey';

/** The first thing a new member sees: what happens to a prayer here. */
const OnboardingScreen: React.FC<AuthStackScreenProps<'Onboarding'>> = ({ navigation }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const firstName = useAuthStore((state) => state.profile?.display_name.trim().split(/\s+/)[0]);
  const email = useAuthStore((state) => state.user?.email);
  const signOut = useAuthStore((state) => state.signOut);
  const signingOut = useAuthStore((state) => state.isLoading);

  return (
    <AuthScreen
      title="How Amen works"
      subtitle={`${firstName ? `Welcome, ${firstName}.` : 'Welcome.'} Every prayer here can take three steps.`}
      step={1}
    >
      <View style={styles.list}>
        {JOURNEY.map((step, index) => (
          <View key={step.label} style={styles.row}>
            <View style={styles.rail}>
              <View style={[styles.icon, { backgroundColor: t.color[step.soft] }]}>
                <Ionicons name={step.icon} size={t.icon.lg} color={t.color[step.color]} />
              </View>
              {index < JOURNEY.length - 1 && <View style={styles.line} />}
            </View>
            <View style={styles.text}>
              <AppText variant="title3">{step.label}</AppText>
              <AppText color="textSecondary" style={styles.detail}>
                {step.detail}
              </AppText>
            </View>
          </View>
        ))}
      </View>

      <Button label="Continue" onPress={() => navigation.navigate('ProfileSetup')} />

      {/* The way out for someone who signed in to the wrong account */}
      <AppText variant="caption" color="textSecondary" align="center" style={styles.account}>
        {email ? `Signed in as ${email}.` : 'Signed in.'} Not your account?
      </AppText>
      <Button label="Sign out" variant="ghost" onPress={signOut} loading={signingOut} />
    </AuthScreen>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    list: {
      flexGrow: 1,
      marginBottom: t.space[6],
    },
    row: {
      flexDirection: 'row',
    },
    rail: {
      alignItems: 'center',
      marginRight: t.space[4],
    },
    icon: {
      width: t.space[12],
      height: t.space[12],
      borderRadius: t.radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // Joins one step to the next
    line: {
      flex: 1,
      width: t.space[0.5],
      minHeight: t.space[6],
      marginVertical: t.space[1],
      backgroundColor: t.color.divider,
    },
    text: {
      flex: 1,
      paddingBottom: t.space[6],
    },
    detail: {
      marginTop: t.space[1],
    },
    account: {
      marginTop: t.space[4],
    },
  });

export default OnboardingScreen;
