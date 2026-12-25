import React, { useEffect, useState } from 'react';
import { Image, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens, TypeVariant } from '@/theme/tokens';
import AppText from './AppText';

export interface AvatarProps {
  uri?: string | null;
  /** Used for initials when there is no picture. */
  name?: string | null;
  /** Diameter in points. Default 40. */
  size?: number;
  /** Fallback icon when there is no picture and no name. Default `user`. */
  kind?: 'user' | 'group';
  /** Leave out when the name is shown next to the avatar: it is then decorative. */
  accessibilityLabel?: string;
  style?: StyleProp<ViewStyle>;
}

const initialsOf = (name: string): string =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');

const initialsVariant = (size: number): TypeVariant => {
  if (size >= 72) return 'title2';
  if (size >= 40) return 'labelStrong';
  return 'captionStrong';
};

/** A round picture that falls back to initials, then to an icon. */
const Avatar: React.FC<AvatarProps> = ({
  uri,
  name,
  size = 40,
  kind = 'user',
  accessibilityLabel,
  style,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const [failed, setFailed] = useState(false);

  useEffect(() => setFailed(false), [uri]);

  const initials = name ? initialsOf(name) : '';
  const hidden = !accessibilityLabel;

  return (
    <View
      accessible={!hidden}
      accessibilityRole={hidden ? undefined : 'image'}
      accessibilityLabel={accessibilityLabel}
      accessibilityElementsHidden={hidden}
      importantForAccessibility={hidden ? 'no-hide-descendants' : 'yes'}
      style={[styles.circle, { width: size, height: size }, style]}
    >
      {uri && !failed ? (
        <Image
          source={{ uri }}
          onError={() => setFailed(true)}
          style={{ width: size, height: size }}
        />
      ) : initials ? (
        // The circle has a fixed size, so the initials do not scale with text size
        <AppText variant={initialsVariant(size)} color="textSecondary" allowFontScaling={false}>
          {initials}
        </AppText>
      ) : (
        <Ionicons
          name={kind === 'group' ? 'people' : 'person'}
          size={Math.max(size * 0.45, t.icon.sm)}
          color={t.color.textSecondary}
        />
      )}
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    circle: {
      borderRadius: t.radius.full,
      backgroundColor: t.color.sunk,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.color.divider,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
    },
  });

export default Avatar;
