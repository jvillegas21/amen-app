import { Animated, Easing, EasingFunction, Platform } from 'react-native';

/** Durations in milliseconds: fast for presses, base for most changes, slow for entrances. */
export const motion = {
  fast: 120,
  base: 220,
  slow: 360,
  easing: {
    enter: Easing.out(Easing.cubic),
    exit: Easing.in(Easing.cubic),
  },
} as const;

/**
 * Animated.timing with the shared easing. With `reduceMotion` the value jumps
 * to its end state, so the same code path gives a static result.
 */
export const transition = (
  value: Animated.Value,
  toValue: number,
  duration: number,
  reduceMotion: boolean,
  easing: EasingFunction = motion.easing.enter
): Animated.CompositeAnimation =>
  Animated.timing(value, {
    toValue,
    duration: reduceMotion ? 0 : duration,
    easing,
    useNativeDriver: Platform.OS !== 'web',
  });
