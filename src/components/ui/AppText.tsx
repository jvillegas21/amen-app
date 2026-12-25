import React from 'react';
import { Text, TextProps } from 'react-native';
import { useTokens } from '@/theme/ThemeContext';
import { ColorRole } from '@/theme/palette';
import { TypeVariant } from '@/theme/tokens';

export interface AppTextProps extends TextProps {
  /** Type style. Serif: display, title1-3, prayer, scripture. Default `body`. */
  variant?: TypeVariant;
  /** Colour role. Default `text`. */
  color?: ColorRole;
  align?: 'left' | 'center' | 'right';
}

/** Text in a type token and a colour role. Scales with the system text size. */
const AppText: React.FC<AppTextProps> = ({
  variant = 'body',
  color = 'text',
  align,
  style,
  ...rest
}) => {
  const t = useTokens();

  return (
    <Text
      {...rest}
      style={[t.type[variant], { color: t.color[color] }, align && { textAlign: align }, style]}
    />
  );
};

export default AppText;
