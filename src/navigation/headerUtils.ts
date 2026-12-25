/**
 * Header Utilities - one header look for every navigator: the cream page
 * surface, a serif title and a hairline divider.
 */

import { Theme } from '@react-navigation/native';
import { Platform, StyleSheet } from 'react-native';
import { EdgeInsets } from 'react-native-safe-area-context';
import { Tokens } from '@/theme/tokens';

/**
 * Header options shared by the stack and tab navigators.
 * @param t - Design tokens from `useTokens()`, so the header follows the theme
 */
export const createHeaderOptions = (t: Tokens) => ({
  headerStyle: {
    backgroundColor: t.color.bg,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: t.color.divider,
  },
  headerShadowVisible: false,
  headerTintColor: t.color.text,
  // No colour here: the title takes the tint, so a screen that still sets its
  // own header colours gets a title that matches them
  headerTitleStyle: t.type.title3,
  headerTitleAlign: 'center' as const,
  headerLeftContainerStyle: {
    paddingLeft: t.space[2],
  },
  headerRightContainerStyle: {
    paddingRight: t.space[2],
  },
});

/**
 * Theme for NavigationContainer, so screen backgrounds, default headers and
 * anything else React Navigation draws follow light and dark.
 * @param t - Design tokens from `useTokens()`
 */
export const createNavigationTheme = (t: Tokens): Theme => ({
  dark: t.isDark,
  colors: {
    primary: t.color.primary,
    background: t.color.bg,
    card: t.color.bg,
    text: t.color.text,
    border: t.color.divider,
    notification: t.color.error,
  },
});

/**
 * Legacy sized header style, still used by BibleStudyDetailsScreen. New code
 * uses `createHeaderOptions`.
 * @param insets - Safe area insets from useSafeAreaInsets hook
 * @param backgroundColor - Header background color
 */
export const createHeaderStyle = (insets: EdgeInsets, backgroundColor: string) => ({
  backgroundColor,
  // Add top padding for Android edge-to-edge mode to account for status bar
  paddingTop: Platform.OS === 'android' ? insets.top : 0,
  // More generous height calculation for better spacing
  height: Platform.OS === 'android'
    ? 56 + insets.top
    : Math.max(100, 44 + insets.top), // Ensure minimum 100px on iOS, more for devices with notch/dynamic island
});
