import React, { ReactNode } from 'react';
import { Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

export interface CardProps {
  children: ReactNode;
  /** Makes the whole card a button. Then `accessibilityLabel` is required. */
  onPress?: () => void;
  accessibilityLabel?: string;
  accessibilityHint?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** A raised surface on the page background. */
const Card: React.FC<CardProps> = ({
  children,
  onPress,
  accessibilityLabel,
  accessibilityHint,
  testID,
  style,
}) => {
  const styles = useThemedStyles(makeStyles);

  if (!onPress) {
    return (
      <View testID={testID} style={[styles.card, style]}>
        {children}
      </View>
    );
  }

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityHint={accessibilityHint}
      testID={testID}
      style={({ pressed }) => [styles.card, pressed && styles.pressed, style]}
    >
      {children}
    </Pressable>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    card: {
      backgroundColor: t.color.card,
      borderRadius: t.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.color.divider,
      padding: t.space[4],
      ...t.shadow.card,
    },
    pressed: {
      backgroundColor: t.color.sunk,
    },
  });

export default Card;
