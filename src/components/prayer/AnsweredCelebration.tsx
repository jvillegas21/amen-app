import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Modal, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { AppText, Button } from '@/components/ui';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { transition } from '@/theme/motion';
import { Tokens } from '@/theme/tokens';

export interface AnsweredCelebrationProps {
  visible: boolean;
  /** How many people prayed for the prayer. */
  prayCount: number;
  /** Opens the share dialog. Reject when the device has none: the panel says so. */
  onShare: () => Promise<unknown>;
  /** The only way out: the celebration stays until the user leaves it. */
  onDone: () => void;
}

const PARTICLES = 9;
const BLOOM_SIZE = 168;
const MEDAL_SIZE = 88;
const RISE = 150;

const prayedLine = (count: number): string => {
  if (count === 0) return 'Give thanks for what God has done.';
  return count === 1 ? '1 person prayed with you' : `${count} people prayed with you`;
};

/**
 * The moment a prayer is marked answered: a gold bloom opens behind a medal,
 * sparks rise, and the owner sees how many people prayed. Under reduced motion
 * the same picture appears at once and nothing moves.
 */
const AnsweredCelebration: React.FC<AnsweredCelebrationProps> = ({
  visible,
  prayCount,
  onShare,
  onDone,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();
  const bloom = useRef(new Animated.Value(0)).current;
  const sparks = useMemo(
    () => Array.from({ length: PARTICLES }, () => new Animated.Value(0)),
    []
  );
  // Shown here, not as a toast: a toast would sit behind this panel
  const [cannotShare, setCannotShare] = useState(false);

  const share = () => {
    setCannotShare(false);
    onShare().catch(() => setCannotShare(true));
  };

  useEffect(() => {
    if (!visible) return undefined;

    Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
    bloom.setValue(0);
    const open = transition(bloom, 1, t.motion.slow, reduceMotion);
    open.start();
    if (reduceMotion) return () => open.stop();

    const rising = Animated.loop(
      Animated.stagger(
        t.motion.fast,
        sparks.map((spark) =>
          Animated.sequence([
            transition(spark, 1, t.motion.slow * 5, false),
            transition(spark, 0, 0, false),
          ])
        )
      )
    );
    rising.start();
    return () => {
      open.stop();
      rising.stop();
    };
  }, [visible, reduceMotion, bloom, sparks, t]);

  if (!visible) return null;

  const bloomStyle = (from: number, opacity: number) => ({
    opacity: bloom.interpolate({ inputRange: [0, 1], outputRange: [0, opacity] }),
    transform: [{ scale: bloom.interpolate({ inputRange: [0, 1], outputRange: [from, 1] }) }],
  });

  return (
    <Modal transparent visible animationType="none" onRequestClose={onDone}>
      <Animated.View style={[styles.overlay, { opacity: bloom }]}>
        <View accessibilityViewIsModal style={styles.panel} testID="answered-celebration">
          <View style={styles.stage}>
            <Animated.View style={[styles.ring, styles.ringOuter, bloomStyle(0.3, 0.35)]} />
            <Animated.View style={[styles.ring, styles.ringInner, bloomStyle(0.5, 0.6)]} />
            {!reduceMotion &&
              sparks.map((spark, index) => (
                <Animated.View
                  key={index}
                  testID="celebration-particle"
                  style={[
                    styles.spark,
                    { left: `${8 + index * 10}%` },
                    {
                      opacity: spark.interpolate({
                        inputRange: [0, 0.2, 0.8, 1],
                        outputRange: [0, 1, 0.6, 0],
                      }),
                      transform: [
                        {
                          translateY: spark.interpolate({
                            inputRange: [0, 1],
                            outputRange: [0, -RISE * (0.6 + (index % 3) * 0.2)],
                          }),
                        },
                      ],
                    },
                  ]}
                >
                  <Ionicons
                    name="sparkles"
                    size={index % 2 ? t.icon.sm : t.icon.md}
                    color={t.color.gold}
                  />
                </Animated.View>
              ))}
            <Animated.View style={[styles.medal, bloomStyle(0.6, 1)]}>
              <Ionicons name="checkmark" size={MEDAL_SIZE / 2} color={t.color.onGold} />
            </Animated.View>
          </View>

          <AppText variant="display" align="center" accessibilityRole="header">
            Prayer answered
          </AppText>
          <AppText
            variant="title3"
            color="goldText"
            align="center"
            accessibilityLiveRegion="polite"
            style={styles.count}
          >
            {prayedLine(prayCount)}
          </AppText>
          <AppText color="textSecondary" align="center" style={styles.message}>
            Share the news, so the people who prayed can give thanks with you.
          </AppText>

          <Button label="Share the praise" variant="gold" icon="share-outline" onPress={share} />
          {cannotShare && (
            <AppText
              variant="label"
              color="error"
              align="center"
              accessibilityRole="alert"
              style={styles.shareError}
            >
              Sharing isn&apos;t available on this device.
            </AppText>
          )}
          <Button label="Done" variant="ghost" onPress={onDone} style={styles.done} />
        </View>
      </Animated.View>
    </Modal>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: t.color.scrim,
      padding: t.space[4],
    },
    panel: {
      width: '100%',
      maxWidth: 420,
      backgroundColor: t.color.card,
      borderRadius: t.radius.lg,
      borderWidth: 1,
      borderColor: t.color.gold,
      padding: t.space[6],
      ...t.shadow.raised,
    },
    stage: {
      height: BLOOM_SIZE,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: t.space[4],
    },
    ring: {
      position: 'absolute',
      borderRadius: t.radius.full,
      backgroundColor: t.color.gold,
    },
    ringOuter: {
      width: BLOOM_SIZE,
      height: BLOOM_SIZE,
    },
    ringInner: {
      width: (BLOOM_SIZE + MEDAL_SIZE) / 2,
      height: (BLOOM_SIZE + MEDAL_SIZE) / 2,
    },
    spark: {
      position: 'absolute',
      bottom: 0,
    },
    medal: {
      width: MEDAL_SIZE,
      height: MEDAL_SIZE,
      borderRadius: t.radius.full,
      backgroundColor: t.color.gold,
      borderWidth: 3,
      borderColor: t.color.card,
      alignItems: 'center',
      justifyContent: 'center',
    },
    count: {
      marginTop: t.space[2],
    },
    message: {
      marginTop: t.space[2],
      marginBottom: t.space[6],
    },
    shareError: {
      marginTop: t.space[2],
    },
    done: {
      marginTop: t.space[2],
    },
  });

export default AnsweredCelebration;
