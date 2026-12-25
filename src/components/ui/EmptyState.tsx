import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { ColorRole } from '@/theme/palette';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';
import Button from './Button';

export interface EmptyStateProps {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  message?: string;
  /** Shows a button when given together with `onAction`. */
  actionLabel?: string;
  onAction?: () => void;
  /** Icon colour role. Default `primary`. */
  iconColor?: ColorRole;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** What a list or screen shows when there is nothing in it yet. */
const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  message,
  actionLabel,
  onAction,
  iconColor = 'primary',
  testID,
  style,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);

  return (
    <View testID={testID} style={[styles.container, style]}>
      <View style={styles.iconCircle}>
        <Ionicons name={icon} size={t.icon.xl} color={t.color[iconColor]} />
      </View>
      <AppText variant="title2" align="center" accessibilityRole="header">
        {title}
      </AppText>
      {!!message && (
        <AppText color="textSecondary" align="center" style={styles.message}>
          {message}
        </AppText>
      )}
      {!!actionLabel && !!onAction && (
        <Button label={actionLabel} onPress={onAction} fullWidth={false} style={styles.action} />
      )}
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    container: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: t.space[8],
    },
    iconCircle: {
      width: 72,
      height: 72,
      borderRadius: t.radius.full,
      backgroundColor: t.color.sunk,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: t.space[5],
    },
    message: {
      marginTop: t.space[2],
      maxWidth: 320,
    },
    action: {
      alignSelf: 'center',
      marginTop: t.space[6],
    },
  });

export default EmptyState;
