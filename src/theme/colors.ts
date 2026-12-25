/**
 * Legacy color system, kept for screens that still use `theme.colors` or
 * `useTheme().theme.colors`. New code uses `useTokens()` (see tokens.ts).
 *
 * The semantic groups below (background, surface, text, border, interactive)
 * read from the Amen palette, so older screens share its surfaces and text.
 * The numbered scales are the old values and are not theme-aware.
 */
import { palette } from './palette';

const semantic = (scheme: 'light' | 'dark') => {
  const role = palette[scheme];

  return {
    background: {
      primary: role.bg,
      secondary: role.sunk,
      tertiary: role.sunk,
      elevated: role.card,
      inverse: scheme === 'light' ? palette.dark.bg : palette.light.bg,
    },
    surface: {
      primary: role.card,
      secondary: role.sunk,
      tertiary: role.sunk,
      overlay: role.scrim,
      card: role.card,
    },
    text: {
      primary: role.text,
      secondary: role.textSecondary,
      tertiary: role.textTertiary,
      inverse: role.onPrimary,
      disabled: role.border,
      link: role.primary,
      error: role.error,
      success: role.success,
      warning: role.warning,
    },
    border: {
      primary: role.divider,
      secondary: role.border,
      tertiary: role.divider,
      focus: role.primary,
      error: role.error,
      success: role.success,
    },
    interactive: {
      primary: role.primary,
      primaryHover: role.primary,
      primaryPressed: role.primary,
      secondary: role.sunk,
      secondaryHover: role.divider,
      secondaryPressed: role.divider,
    },
  };
};

const light = semantic('light');
const dark = semantic('dark');

export const colors = {
  // Primary Brand Colors
  primary: {
    50: '#F8FAFC',
    100: '#F1F5F9',
    200: '#E2E8F0',
    300: '#CBD5E1',
    400: '#94A3B8',
    500: '#64748B',
    600: '#5B21B6', // Main brand purple
    700: '#4C1D95',
    800: '#3730A3',
    900: '#1E1B4B',
  },

  // Secondary Colors
  secondary: {
    50: '#FAF5FF',
    100: '#F3E8FF',
    200: '#E9D5FF',
    300: '#D8B4FE',
    400: '#C084FC',
    500: '#A855F7',
    600: '#8B5CF6',
    700: '#7C3AED',
    800: '#6D28D9',
    900: '#581C87',
  },

  // Semantic Colors
  success: {
    50: '#ECFDF5',
    100: '#D1FAE5',
    200: '#A7F3D0',
    300: '#6EE7B7',
    400: '#34D399',
    500: '#047857',
    600: '#047857',
    700: '#047857',
    800: '#065F46',
    900: '#064E3B',
  },

  warning: {
    50: '#FFFBEB',
    100: '#FEF3C7',
    200: '#FDE68A',
    300: '#FCD34D',
    400: '#FBBF24',
    500: '#B45309',
    600: '#B45309',
    700: '#B45309',
    800: '#92400E',
    900: '#78350F',
  },

  error: {
    50: '#FEF2F2',
    100: '#FEE2E2',
    200: '#FECACA',
    300: '#FCA5A5',
    400: '#F87171',
    500: '#B91C1C',
    600: '#B91C1C',
    700: '#B91C1C',
    800: '#991B1B',
    900: '#7F1D1D',
  },

  info: {
    50: '#EFF6FF',
    100: '#DBEAFE',
    200: '#BFDBFE',
    300: '#93C5FD',
    400: '#60A5FA',
    500: '#3B82F6',
    600: '#2563EB',
    700: '#1D4ED8',
    800: '#1E40AF',
    900: '#1E3A8A',
  },

  // Neutral Colors
  neutral: {
    0: '#FFFFFF',
    50: '#FAFAFA',
    100: '#F5F5F5',
    200: '#E5E5E5',
    300: '#D4D4D4',
    400: '#A3A3A3',
    500: '#737373',
    600: '#525252',
    700: '#404040',
    800: '#262626',
    900: '#171717',
    1000: '#000000',
  },

  // Semantic mappings per theme
  light,
  dark,

  // Default semantic mappings (light theme for backwards compatibility)
  ...light,

  // Prayer-specific colors (WCAG AA compliant)
  prayer: {
    answered: '#047857',  // 7.1:1 contrast ratio
    pending: '#B45309',   // 4.5:1 contrast ratio
    private: '#6B7280',   // 4.6:1 contrast ratio
    public: '#5B21B6',    // 4.8:1 contrast ratio
    urgent: '#B91C1C',    // 5.8:1 contrast ratio
  },
} as const;

// Type definitions for better TypeScript support
export type ColorPalette = typeof colors;
export type ColorKey = keyof ColorPalette;
export type ColorShade = keyof ColorPalette[ColorKey];
