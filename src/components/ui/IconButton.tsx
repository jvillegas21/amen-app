import React from 'react';
import { AccessibilityState, Pressable, StyleProp, StyleSheet, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { ColorRole } from '@/theme/palette';
import { Tokens } from '@/theme/tokens';

export interface IconButtonProps {
  icon: keyof typeof Ionicons.glyphMap;
  /** Required: an icon alone has no name for a screen reader. */
  accessibilityLabel: string;
  onPress: () => void;
  /** Icon colour role. Default `text`. Ignored when `filled`. */
  color?: ColorRole;
  /** Purple circle with a light icon, for the one main action in a bar. */
  filled?: boolean;
  disabled?: boolean;
  accessibilityHint?: string;
  accessibilityState?: AccessibilityState;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** An icon-only control with a full-size tap target. */
const IconButton: React.FC<IconButtonProps> = ({
  icon,
  accessibilityLabel,
  onPress,
  color = 'text',
  filled = false,
  disabled = false,
  accessibilityHint,
  accessibilityState,
  testID,
  style,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ ...accessibilityState, disabled }}
      testID={testID}
      style={({ pressed }) => [
        styles.base,
        filled && styles.filled,
        pressed && (filled ? styles.pressedFilled : styles.pressed),
        disabled && styles.disabled,
        style,
      ]}
    >
      <Ionicons
        name={icon}
        size={t.icon.lg}
        color={t.color[filled ? 'onPrimary' : color]}
      />
    </Pressable>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    base: {
      width: t.minTouch,
      height: t.minTouch,
      borderRadius: t.radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    filled: {
      backgroundColor: t.color.primary,
    },
    pressed: {
      backgroundColor: t.color.sunk,
    },
    pressedFilled: {
      opacity: 0.72,
    },
    disabled: {
      opacity: 0.45,
    },
  });

export default IconButton;
