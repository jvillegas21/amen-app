import React, { useEffect, useRef } from 'react';
import { Animated, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button } from '@/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useAuthStore } from '@/store/auth/authStore';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { transition } from '@/theme/motion';
import { Tokens } from '@/theme/tokens';
import { AuthStackScreenProps } from '@/types/navigation.types';
import FormMessage from './components/FormMessage';
import { JOURNEY } from './components/journey';

/** The first screen: the name, the idea in three steps, and the two ways in. */
const WelcomeScreen: React.FC<AuthStackScreenProps<'Welcome'>> = ({ navigation }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const signOutIncomplete = useAuthStore((state) => state.signOutIncomplete);
  // One value per step, so the three arrive in order
  const steps = useRef(JOURNEY.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    const entrance = Animated.stagger(
      reduceMotion ? 0 : t.motion.fast,
      steps.map((value) => transition(value, 1, t.motion.slow, reduceMotion))
    );
    entrance.start();
    return () => entrance.stop();
  }, [steps, reduceMotion, t]);

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[
        styles.scroll,
        {
          paddingTop: insets.top + styles.scroll.paddingTop,
          paddingBottom: insets.bottom + styles.scroll.paddingBottom,
        },
      ]}
    >
      <View style={styles.column}>
        <View style={styles.brand}>
          <AppText variant="display" align="center" accessibilityRole="header">
            Amen
          </AppText>
          <AppText color="textSecondary" align="center" style={styles.tagline}>
            Pray for one another, and see prayers answered.
          </AppText>
        </View>

        <View style={styles.journey}>
          {JOURNEY.map((step, index) => (
            <Animated.View
              key={step.label}
              style={[
                styles.step,
                {
                  opacity: steps[index],
                  transform: [
                    {
                      translateY: steps[index].interpolate({
                        inputRange: [0, 1],
                        outputRange: [t.space[3], 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <View style={styles.stepIconRow}>
                <View style={[styles.connector, index === 0 && styles.connectorHidden]} />
                <View style={[styles.stepIcon, { backgroundColor: t.color[step.soft] }]}>
                  <Ionicons name={step.icon} size={t.icon.lg} color={t.color[step.color]} />
                </View>
                <View
                  style={[styles.connector, index === JOURNEY.length - 1 && styles.connectorHidden]}
                />
              </View>
              <AppText variant="labelStrong" align="center">
                {step.label}
              </AppText>
            </Animated.View>
          ))}
        </View>

        <View style={styles.verse}>
          <AppText variant="scripture" color="goldText" align="center">
            “Carry each other’s burdens.”
          </AppText>
          <AppText variant="caption" color="textSecondary" align="center">
            Galatians 6:2
          </AppText>
        </View>

        <View style={styles.actions}>
          {signOutIncomplete && (
            <FormMessage message="This device could not be signed out completely. Sign in and sign out again to finish." />
          )}
          <Button label="Get started" onPress={() => navigation.navigate('SignUp')} />
          <Button
            label="I already have an account"
            variant="secondary"
            onPress={() => navigation.navigate('SignIn')}
            style={styles.secondAction}
          />
        </View>
      </View>
    </ScrollView>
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
      paddingTop: t.space[6],
      paddingBottom: t.space[6],
    },
    column: {
      flexGrow: 1,
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
      justifyContent: 'space-between',
    },
    brand: {
      marginTop: t.space[16],
    },
    tagline: {
      marginTop: t.space[2],
    },
    journey: {
      flexDirection: 'row',
      marginTop: t.space[12],
    },
    step: {
      flex: 1,
      alignItems: 'center',
    },
    stepIconRow: {
      flexDirection: 'row',
      alignItems: 'center',
      alignSelf: 'stretch',
      marginBottom: t.space[3],
    },
    stepIcon: {
      width: t.space[14],
      height: t.space[14],
      borderRadius: t.radius.full,
      alignItems: 'center',
      justifyContent: 'center',
    },
    // The line that joins one step to the next
    connector: {
      flex: 1,
      height: t.space[0.5],
      backgroundColor: t.color.divider,
    },
    connectorHidden: {
      opacity: 0,
    },
    verse: {
      marginTop: t.space[12],
    },
    actions: {
      marginTop: t.space[12],
    },
    secondAction: {
      marginTop: t.space[3],
    },
  });

export default WelcomeScreen;
