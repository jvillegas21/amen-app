import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText } from '@/components/ui';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

export interface FormMessageProps {
  message: string;
  /** Default `error`. */
  tone?: 'error' | 'success';
}

/**
 * The result of a request, shown in the form next to the button that sent it.
 * It stays until the next attempt, and screen readers announce it.
 */
const FormMessage: React.FC<FormMessageProps> = ({ message, tone = 'error' }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);

  return (
    <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.box}>
      <Ionicons
        name={tone === 'error' ? 'alert-circle' : 'checkmark-circle'}
        size={t.icon.md}
        color={t.color[tone]}
        style={styles.icon}
      />
      <AppText variant="label" color={tone} style={styles.text}>
        {message}
      </AppText>
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    box: {
      flexDirection: 'row',
      padding: t.space[3],
      marginBottom: t.space[4],
      borderRadius: t.radius.sm,
      backgroundColor: t.color.sunk,
    },
    icon: {
      marginRight: t.space[2],
    },
    text: {
      flex: 1,
    },
  });

export default FormMessage;
