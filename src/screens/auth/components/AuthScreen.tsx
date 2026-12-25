import React, { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, IconButton } from '@/components/ui';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

/** Onboarding, profile, location, notifications. */
const ONBOARDING_STEPS = 4;

export interface AuthScreenProps {
  title: string;
  subtitle?: ReactNode;
  /** Shows a back button in the top bar. */
  onBack?: () => void;
  /** Position in onboarding, from 1. Shows the progress bar. */
  step?: number;
  children: ReactNode;
}

/**
 * The frame shared by the sign-in and onboarding screens: safe areas, a
 * scrolling body that stays clear of the keyboard, a top bar and the title.
 */
const AuthScreen: React.FC<AuthScreenProps> = ({ title, subtitle, onBack, step, children }) => {
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: insets.top, paddingBottom: insets.bottom + styles.scroll.paddingBottom },
        ]}
      >
        <View style={styles.column}>
          <View style={styles.bar}>
            {onBack && (
              <IconButton
                icon="chevron-back"
                accessibilityLabel="Go back"
                onPress={onBack}
                style={styles.back}
              />
            )}
          </View>

          {step !== undefined && (
            <View style={styles.progress}>
              <View style={styles.track}>
                {Array.from({ length: ONBOARDING_STEPS }, (_, index) => (
                  <View
                    key={index}
                    style={[styles.segment, index < step && styles.segmentDone]}
                  />
                ))}
              </View>
              <AppText variant="caption" color="textSecondary">
                Step {step} of {ONBOARDING_STEPS}
              </AppText>
            </View>
          )}

          <AppText variant="title1" accessibilityRole="header">
            {title}
          </AppText>
          {!!subtitle && (
            <AppText color="textSecondary" style={styles.subtitle}>
              {subtitle}
            </AppText>
          )}

          <View style={styles.body}>{children}</View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: t.color.bg,
    },
    scroll: {
      flexGrow: 1,
      paddingHorizontal: t.space[6],
      paddingBottom: t.space[6],
    },
    // One readable column, centred on tablets and wide browser windows
    column: {
      flexGrow: 1,
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
    },
    bar: {
      minHeight: t.space[14],
      justifyContent: 'center',
    },
    // The icon sits on the content edge; the tap target extends past it
    back: {
      marginLeft: -t.space[3],
    },
    progress: {
      marginBottom: t.space[6],
    },
    track: {
      flexDirection: 'row',
      gap: t.space[1.5],
      marginBottom: t.space[2],
    },
    segment: {
      flex: 1,
      height: t.space[1],
      borderRadius: t.radius.full,
      backgroundColor: t.color.divider,
    },
    segmentDone: {
      backgroundColor: t.color.primary,
    },
    subtitle: {
      marginTop: t.space[2],
    },
    body: {
      flexGrow: 1,
      marginTop: t.space[8],
    },
  });

export default AuthScreen;
