import React, { useEffect, useRef, useState } from 'react';
import { Animated, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { transition } from '@/theme/motion';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';

export interface SegmentedControlProps<T extends string> {
  options: { value: T; label: string }[];
  value: T;
  /** Called with the new value. Not called for the segment already selected. */
  onChange: (value: T) => void;
  /** Names the group for screen readers, for example "Feed". */
  accessibilityLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

const PADDING = 4;

/**
 * Two to four views of the same content, such as Following / Discover /
 * Answered. The highlight slides to the chosen segment, or jumps there under
 * reduced motion.
 */
const SegmentedControl = <T extends string>({
  options,
  value,
  onChange,
  accessibilityLabel,
  testID,
  style,
}: SegmentedControlProps<T>) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();
  const [segmentWidth, setSegmentWidth] = useState(0);
  const selectedIndex = Math.max(
    0,
    options.findIndex((option) => option.value === value)
  );
  const position = useRef(new Animated.Value(selectedIndex)).current;

  useEffect(() => {
    const move = transition(position, selectedIndex, t.motion.base, reduceMotion);
    move.start();
    return () => move.stop();
  }, [position, selectedIndex, reduceMotion, t]);

  const translateX = Animated.multiply(position, segmentWidth);

  return (
    <View
      accessibilityRole="tablist"
      accessibilityLabel={accessibilityLabel}
      testID={testID}
      onLayout={(event) =>
        setSegmentWidth((event.nativeEvent.layout.width - PADDING * 2) / options.length)
      }
      style={[styles.track, style]}
    >
      {/* Drawn once the width is known, so it never flashes at the wrong size */}
      {segmentWidth > 0 && (
        <Animated.View
          style={[styles.thumb, { width: segmentWidth, transform: [{ translateX }] }]}
        />
      )}
      {options.map((option) => {
        const isSelected = option.value === value;

        return (
          <Pressable
            key={option.value}
            accessibilityRole="tab"
            accessibilityLabel={option.label}
            accessibilityState={{ selected: isSelected }}
            onPress={() => {
              if (!isSelected) onChange(option.value);
            }}
            style={({ pressed }) => [styles.segment, pressed && styles.pressed]}
          >
            <AppText
              variant={isSelected ? 'labelStrong' : 'label'}
              color={isSelected ? 'text' : 'textSecondary'}
              align="center"
              numberOfLines={1}
              maxFontSizeMultiplier={1.5}
            >
              {option.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    track: {
      flexDirection: 'row',
      backgroundColor: t.color.sunk,
      borderRadius: t.radius.sm,
      padding: PADDING,
    },
    thumb: {
      position: 'absolute',
      top: PADDING,
      bottom: PADDING,
      left: PADDING,
      backgroundColor: t.color.card,
      borderRadius: t.radius.sm - PADDING,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.color.divider,
      ...t.shadow.card,
    },
    segment: {
      flex: 1,
      minHeight: t.minTouch,
      alignItems: 'center',
      justifyContent: 'center',
      paddingHorizontal: t.space[2],
    },
    pressed: {
      opacity: 0.6,
    },
  });

export default SegmentedControl;
