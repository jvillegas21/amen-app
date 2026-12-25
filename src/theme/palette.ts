/**
 * The Amen palette: one value per role, per theme. This is the only place
 * colour values are written down. Contrast for every pair that is used
 * together is checked in src/__tests__/theme/contrast.test.ts.
 *
 * Purple means prayer. Gold is only for answered prayer and scripture.
 */
export const palette = {
  light: {
    // Surfaces
    bg: '#FBF7F0',
    card: '#FFFDF9',
    sunk: '#F3ECE1',
    // Text
    text: '#241B2F',
    textSecondary: '#5B5066',
    textTertiary: '#6F6479',
    // Prayer
    primary: '#7C3AED',
    onPrimary: '#FFFFFF',
    primarySoft: '#EFE7FD',
    // Answered prayer and scripture. `gold` is a fill; use `goldText` for text.
    gold: '#A16207',
    onGold: '#FFFFFF',
    goldText: '#854D0E',
    goldSoft: '#F7EBCB',
    // Status. `error` is also the destructive fill, with `onError` text.
    success: '#047857',
    error: '#B91C1C',
    onError: '#FFFFFF',
    warning: '#92400E',
    // `border` outlines controls (3:1). `divider` is decorative only.
    border: '#8F8499',
    divider: '#E4DACB',
    scrim: 'rgba(23, 18, 31, 0.55)',
    shadow: 'rgba(36, 27, 47, 0.10)',
  },
  dark: {
    bg: '#17121F',
    card: '#211A2C',
    sunk: '#2B2338',
    text: '#F7F2EA',
    textSecondary: '#CFC5D8',
    textTertiary: '#A99DB5',
    primary: '#B794F6',
    onPrimary: '#1E1033',
    primarySoft: '#33264D',
    gold: '#E3B552',
    onGold: '#1E1033',
    goldText: '#E3B552',
    goldSoft: '#3A2F1C',
    success: '#4ADE9F',
    error: '#FCA5A5',
    onError: '#1E1033',
    warning: '#FBBF24',
    border: '#7D718A',
    divider: '#3A3048',
    scrim: 'rgba(8, 5, 12, 0.70)',
    shadow: 'rgba(0, 0, 0, 0.40)',
  },
} as const;

export type ColorRole = keyof typeof palette.light;
export type ColorTokens = Record<ColorRole, string>;
