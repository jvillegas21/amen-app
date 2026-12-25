import React, { ReactNode, useEffect, useRef, useState } from 'react';
import {
  Animated,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { transition } from '@/theme/motion';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';
import IconButton from './IconButton';

export interface SheetProps {
  visible: boolean;
  /** Called by the close button, the backdrop and the Android back button. */
  onClose: () => void;
  /**
   * Called once the sheet is gone. Start anything that opens another native
   * screen (a picker, the share dialog) from here, not from `onClose`.
   */
  onClosed?: () => void;
  title: string;
  children: ReactNode;
  testID?: string;
}

const RISE = 32;

/**
 * A bottom sheet for a short task or a choice. It rises and fades in, or
 * simply appears under reduced motion.
 */
const Sheet: React.FC<SheetProps> = ({ visible, onClose, onClosed, title, children, testID }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;
  // Stays mounted while the closing animation runs
  const [mounted, setMounted] = useState(visible);
  if (visible && !mounted) setMounted(true);
  const closedRef = useRef(onClosed);
  closedRef.current = onClosed;

  useEffect(() => {
    if (!mounted) return undefined;

    if (visible) {
      const enter = transition(progress, 1, t.motion.base, reduceMotion);
      enter.start();
      return () => enter.stop();
    }

    const exit = transition(progress, 0, t.motion.fast, reduceMotion, t.motion.easing.exit);
    exit.start(({ finished }) => {
      if (!finished) return;
      setMounted(false);
      closedRef.current?.();
    });
    return () => exit.stop();
  }, [mounted, visible, progress, reduceMotion, t]);

  if (!mounted) return null;

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [RISE, 0] });

  return (
    <Modal transparent visible animationType="none" onRequestClose={onClose} testID={testID}>
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.overlay}
      >
        <Animated.View style={[StyleSheet.absoluteFill, styles.scrim, { opacity: progress }]}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={`Close ${title}`}
          />
        </Animated.View>

        <Animated.View
          accessibilityViewIsModal
          style={[
            styles.sheet,
            { paddingBottom: insets.bottom + t.space[4], opacity: progress, transform: [{ translateY }] },
          ]}
        >
          <View style={styles.handle} />
          <View style={styles.header}>
            <AppText variant="title3" accessibilityRole="header" style={styles.title}>
              {title}
            </AppText>
            <IconButton icon="close" accessibilityLabel="Close" onPress={onClose} />
          </View>
          {children}
        </Animated.View>
      </KeyboardAvoidingView>
    </Modal>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    overlay: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    scrim: {
      backgroundColor: t.color.scrim,
    },
    sheet: {
      maxHeight: '88%',
      backgroundColor: t.color.card,
      borderTopLeftRadius: t.radius.lg,
      borderTopRightRadius: t.radius.lg,
      paddingHorizontal: t.space[4],
      paddingTop: t.space[2],
      ...t.shadow.raised,
    },
    handle: {
      alignSelf: 'center',
      width: 40,
      height: 4,
      borderRadius: t.radius.full,
      backgroundColor: t.color.border,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
      paddingTop: t.space[2],
      paddingBottom: t.space[2],
    },
    title: {
      flex: 1,
    },
  });

export default Sheet;
