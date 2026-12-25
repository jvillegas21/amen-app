/**
 * Design tokens. Components read these through `useTokens()` so that they
 * follow the active theme. See STYLE_GUIDE.md.
 */
import { Platform, TextStyle } from 'react-native';
import { ColorTokens, palette } from './palette';
import { motion } from './motion';
import { spacing } from './spacing';

/** Lora, loaded in App.tsx. Each weight is its own family, so never add fontWeight. */
export const fontFamily = {
  serif: 'Lora_400Regular',
  serifSemiBold: 'Lora_600SemiBold',
  serifItalic: 'Lora_400Regular_Italic',
} as const;

export const fontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 22,
  '2xl': 28,
  '3xl': 34,
} as const;

const serif = (family: string, size: number, lineHeight: number): TextStyle => ({
  fontFamily: family,
  fontSize: size,
  lineHeight,
});

const sans = (size: number, lineHeight: number, fontWeight: TextStyle['fontWeight']): TextStyle => ({
  fontSize: size,
  lineHeight,
  fontWeight,
});

/** Serif for titles, prayers and scripture. System sans for everything else. */
export const type = {
  display: serif(fontFamily.serifSemiBold, fontSize['3xl'], 42),
  title1: serif(fontFamily.serifSemiBold, fontSize['2xl'], 36),
  title2: serif(fontFamily.serifSemiBold, fontSize.xl, 30),
  title3: serif(fontFamily.serifSemiBold, fontSize.lg, 26),
  prayer: serif(fontFamily.serif, fontSize.lg, 28),
  scripture: serif(fontFamily.serifItalic, fontSize.md, 26),
  body: sans(fontSize.md, 24, '400'),
  bodyStrong: sans(fontSize.md, 24, '600'),
  label: sans(fontSize.sm, 20, '500'),
  labelStrong: sans(fontSize.sm, 20, '600'),
  caption: sans(fontSize.xs, 16, '400'),
  captionStrong: sans(fontSize.xs, 16, '600'),
  button: sans(fontSize.md, 24, '600'),
} as const;

export const radius = {
  sm: 12,
  md: 20,
  lg: 28,
  full: 9999,
} as const;

export const iconSize = {
  sm: 16,
  md: 20,
  lg: 24,
  xl: 32,
} as const;

/** Smallest tap target: 44pt on iOS and web, 48dp on Android. */
export const minTouch = Platform.OS === 'android' ? 48 : 44;

const createTokens = (scheme: 'light' | 'dark') => {
  const color: ColorTokens = palette[scheme];

  return {
    scheme,
    isDark: scheme === 'dark',
    color,
    type,
    fontSize,
    radius,
    space: spacing,
    icon: iconSize,
    minTouch,
    motion,
    shadow: {
      card: { boxShadow: `0px 1px 3px ${color.shadow}` },
      raised: { boxShadow: `0px 8px 24px ${color.shadow}` },
    },
  } as const;
};

export const tokens = {
  light: createTokens('light'),
  dark: createTokens('dark'),
} as const;

export type Tokens = ReturnType<typeof createTokens>;
export type TypeVariant = keyof typeof type;
