import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText, Button } from '@/components/ui';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import AuthScreen from './AuthScreen';
import FormMessage from './FormMessage';

export interface PermissionPromptProps {
  step: number;
  title: string;
  subtitle: string;
  /** What the permission is used for, and what it is not. */
  reasons: { icon: keyof typeof Ionicons.glyphMap; text: string }[];
  allowLabel: string;
  /** Opens the system prompt. */
  onAllow: () => void;
  /** Continues without asking the system. */
  onSkip: () => void;
  onBack: () => void;
  /** Which of the two buttons is working, if any. */
  busy: 'allow' | 'skip' | null;
  error: string | null;
}

/**
 * Explains a permission before the system asks for it. The system prompt opens
 * only from the allow button, and "Not now" always continues.
 */
const PermissionPrompt: React.FC<PermissionPromptProps> = ({
  step,
  title,
  subtitle,
  reasons,
  allowLabel,
  onAllow,
  onSkip,
  onBack,
  busy,
  error,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);

  return (
    <AuthScreen title={title} subtitle={subtitle} onBack={onBack} step={step}>
      <View style={styles.reasons}>
        {reasons.map((reason) => (
          <View key={reason.text} style={styles.reason}>
            <View style={styles.icon}>
              <Ionicons name={reason.icon} size={t.icon.md} color={t.color.primary} />
            </View>
            <AppText style={styles.reasonText}>{reason.text}</AppText>
          </View>
        ))}
      </View>

      {!!error && <FormMessage message={error} />}

      <Button
        label={allowLabel}
        onPress={onAllow}
        loading={busy === 'allow'}
        disabled={busy === 'skip'}
      />
      <Button
        label="Not now"
        variant="ghost"
        onPress={onSkip}
        loading={busy === 'skip'}
        disabled={busy === 'allow'}
        style={styles.skip}
      />
      <AppText variant="caption" color="textSecondary" align="center" style={styles.note}>
        You can change this at any time in Settings.
      </AppText>
    </AuthScreen>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    reasons: {
      flexGrow: 1,
      marginBottom: t.space[6],
    },
    reason: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: t.space[4],
    },
    icon: {
      width: t.space[10],
      height: t.space[10],
      borderRadius: t.radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      marginRight: t.space[3],
      backgroundColor: t.color.primarySoft,
    },
    reasonText: {
      flex: 1,
    },
    skip: {
      marginTop: t.space[3],
    },
    note: {
      marginTop: t.space[3],
    },
  });

export default PermissionPrompt;
