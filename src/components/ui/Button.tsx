import React from 'react';
import { ActivityIndicator, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { ColorRole } from '@/theme/palette';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'gold';

export interface ButtonProps {
  label: string;
  onPress: () => void;
  /** `gold` is only for answered prayer. Default `primary`. */
  variant?: ButtonVariant;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Shows a spinner and blocks presses. The label stays for screen readers. */
  loading?: boolean;
  disabled?: boolean;
  /** Stretch to the parent's width. Default true. */
  fullWidth?: boolean;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const LABEL_COLOR: Record<ButtonVariant, ColorRole> = {
  primary: 'onPrimary',
  secondary: 'text',
  ghost: 'primary',
  danger: 'onError',
  gold: 'onGold',
};

const Button: React.FC<ButtonProps> = ({
  label,
  onPress,
  variant = 'primary',
  icon,
  loading = false,
  disabled = false,
  fullWidth = true,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const blocked = disabled || loading;
  const labelColor = LABEL_COLOR[variant];

  return (
    <Pressable
      onPress={onPress}
      disabled={blocked}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: blocked, busy: loading }}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        styles[variant],
        !fullWidth && styles.inline,
        pressed && styles.pressed,
        disabled && styles.disabled,
        style,
      ]}
    >
      {/* The content keeps its size while loading, so the button does not jump */}
      <View style={[styles.content, loading && styles.hidden]}>
        {icon && (
          <Ionicons
            name={icon}
            size={t.icon.md}
            color={t.color[labelColor]}
            style={styles.icon}
          />
        )}
        <AppText variant="button" color={labelColor} align="center">
          {label}
        </AppText>
      </View>
      {loading && (
        <ActivityIndicator style={StyleSheet.absoluteFill} color={t.color[labelColor]} />
      )}
    </Pressable>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    base: {
      minHeight: 48,
      borderRadius: t.radius.sm,
      paddingHorizontal: t.space[5],
      paddingVertical: t.space[3],
      alignItems: 'center',
      justifyContent: 'center',
      borderWidth: 1,
      borderColor: 'transparent',
    },
    inline: {
      alignSelf: 'flex-start',
    },
    content: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
    },
    icon: {
      marginRight: t.space[2],
    },
    hidden: {
      opacity: 0,
    },
    primary: {
      backgroundColor: t.color.primary,
    },
    secondary: {
      backgroundColor: t.color.card,
      borderColor: t.color.border,
    },
    ghost: {
      backgroundColor: 'transparent',
    },
    danger: {
      backgroundColor: t.color.error,
    },
    gold: {
      backgroundColor: t.color.gold,
    },
    pressed: {
      opacity: 0.72,
    },
    disabled: {
      opacity: 0.45,
    },
  });

export default Button;
