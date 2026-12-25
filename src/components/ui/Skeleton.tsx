import React, { useEffect, useRef } from 'react';
import { Animated, DimensionValue, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useThemedStyles } from '@/theme/ThemeContext';
import { transition } from '@/theme/motion';
import { Tokens } from '@/theme/tokens';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: number;
  /** Radius in points. Default is the small radius; use the height for a circle. */
  radius?: number;
  style?: StyleProp<ViewStyle>;
}

const PULSE_MS = 800;

/** A placeholder block that pulses while content loads. Still under reduced motion. */
export const Skeleton: React.FC<SkeletonProps> = ({ width = '100%', height = 16, radius, style }) => {
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();
  const opacity = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    if (reduceMotion) return undefined;

    const pulse = Animated.loop(
      Animated.sequence([
        transition(opacity, 0.45, PULSE_MS, false),
        transition(opacity, 1, PULSE_MS, false),
      ])
    );
    pulse.start();
    return () => pulse.stop();
  }, [opacity, reduceMotion]);

  return (
    <Animated.View
      style={[
        styles.block,
        { width, height, opacity },
        radius !== undefined && { borderRadius: radius },
        style,
      ]}
    />
  );
};

export interface SkeletonCardProps {
  /** Text lines under the avatar row. Default 3. */
  lines?: number;
  style?: StyleProp<ViewStyle>;
}

/** The loading shape of a feed card: avatar, name, then lines of text. */
export const SkeletonCard: React.FC<SkeletonCardProps> = ({ lines = 3, style }) => {
  const styles = useThemedStyles(makeStyles);

  return (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading"
      style={[styles.card, style]}
    >
      <View style={styles.row}>
        <Skeleton width={40} height={40} radius={20} />
        <View style={styles.rowText}>
          <Skeleton width="45%" />
          <Skeleton width="25%" height={12} style={styles.gap} />
        </View>
      </View>
      {Array.from({ length: lines }, (_, index) => (
        <Skeleton
          key={index}
          width={index === lines - 1 ? '60%' : '100%'}
          style={styles.line}
        />
      ))}
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    block: {
      backgroundColor: t.color.divider,
      borderRadius: t.radius.sm,
    },
    card: {
      backgroundColor: t.color.card,
      borderRadius: t.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.color.divider,
      padding: t.space[4],
    },
    row: {
      flexDirection: 'row',
      alignItems: 'center',
      marginBottom: t.space[2],
    },
    rowText: {
      flex: 1,
      marginLeft: t.space[3],
    },
    gap: {
      marginTop: t.space[2],
    },
    line: {
      marginTop: t.space[3],
    },
  });
