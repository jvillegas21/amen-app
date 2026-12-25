import React, {
  ReactNode,
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { transition } from '@/theme/motion';
import { ColorRole } from '@/theme/palette';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';
import IconButton from './IconButton';

export type ToastTone = 'info' | 'success' | 'error';

export interface ToastOptions {
  message: string;
  /** Default `info`. */
  tone?: ToastTone;
  /** One follow-up, such as Retry or Undo. */
  action?: { label: string; onPress: () => void };
}

interface ToastApi {
  /** Shows a short message over the screen. A new one replaces the current one. */
  showToast: (options: ToastOptions) => void;
}

interface ActiveToast extends ToastOptions {
  id: number;
}

/** How long a toast stays. Errors and toasts with an action stay longer. */
export const TOAST_MS = 4000;
export const TOAST_LONG_MS = 7000;

const TONE: Record<ToastTone, { icon: keyof typeof Ionicons.glyphMap; color: ColorRole }> = {
  info: { icon: 'information-circle', color: 'primary' },
  success: { icon: 'checkmark-circle', color: 'success' },
  error: { icon: 'alert-circle', color: 'error' },
};

const ToastContext = createContext<ToastApi | undefined>(undefined);

const ToastView: React.FC<{ toast: ActiveToast; onDismiss: () => void }> = ({ toast, onDismiss }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const reduceMotion = useReducedMotion();
  const progress = useRef(new Animated.Value(0)).current;
  const tone = TONE[toast.tone ?? 'info'];

  useEffect(() => {
    const enter = transition(progress, 1, t.motion.base, reduceMotion);
    enter.start();
    return () => enter.stop();
  }, [progress, reduceMotion, t]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-12, 0] });

  return (
    <View pointerEvents="box-none" style={[styles.host, { top: insets.top + t.space[2] }]}>
      <Animated.View
        testID="toast"
        style={[styles.toast, { opacity: progress, transform: [{ translateY }] }]}
      >
        <Ionicons name={tone.icon} size={t.icon.lg} color={t.color[tone.color]} />
        {/* The alert is the message alone, so the buttons stay reachable */}
        <AppText
          variant="label"
          accessibilityRole="alert"
          accessibilityLiveRegion={toast.tone === 'error' ? 'assertive' : 'polite'}
          style={styles.message}
        >
          {toast.message}
        </AppText>
        {toast.action && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={toast.action.label}
            onPress={() => {
              onDismiss();
              toast.action?.onPress();
            }}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            <AppText variant="labelStrong" color="primary">
              {toast.action.label}
            </AppText>
          </Pressable>
        )}
        <IconButton
          icon="close"
          accessibilityLabel="Dismiss message"
          onPress={onDismiss}
          color="textSecondary"
        />
      </Animated.View>
    </View>
  );
};

/** Wraps the app once (see App.tsx). Needs ThemeProvider and SafeAreaProvider above it. */
export const ToastProvider: React.FC<{ children: ReactNode }> = ({ children }) => {
  const [toast, setToast] = useState<ActiveToast | null>(null);
  const nextId = useRef(0);

  const showToast = useCallback((options: ToastOptions) => {
    nextId.current += 1;
    setToast({ ...options, id: nextId.current });
  }, []);

  const dismiss = useCallback(() => setToast(null), []);

  useEffect(() => {
    if (!toast) return undefined;

    const stay = toast.tone === 'error' || toast.action ? TOAST_LONG_MS : TOAST_MS;
    const timer = setTimeout(dismiss, stay);
    return () => clearTimeout(timer);
  }, [toast, dismiss]);

  const api = useMemo(() => ({ showToast }), [showToast]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      {toast && <ToastView key={toast.id} toast={toast} onDismiss={dismiss} />}
    </ToastContext.Provider>
  );
};

/** `const { showToast } = useToast()`. Replaces `Alert.alert` for messages. */
export const useToast = (): ToastApi => {
  const context = useContext(ToastContext);
  if (context === undefined) {
    throw new Error('useToast must be used within a ToastProvider');
  }
  return context;
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    host: {
      position: 'absolute',
      left: t.space[4],
      right: t.space[4],
      alignItems: 'center',
    },
    toast: {
      flexDirection: 'row',
      alignItems: 'center',
      width: '100%',
      maxWidth: 480,
      minHeight: 56,
      backgroundColor: t.color.card,
      borderRadius: t.radius.sm,
      borderWidth: 1,
      borderColor: t.color.divider,
      paddingLeft: t.space[4],
      paddingRight: t.space[1],
      paddingVertical: t.space[1],
      ...t.shadow.raised,
    },
    message: {
      flex: 1,
      marginLeft: t.space[3],
      marginRight: t.space[2],
    },
    action: {
      minHeight: t.minTouch,
      minWidth: t.minTouch,
      borderRadius: t.radius.sm,
      paddingHorizontal: t.space[3],
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      backgroundColor: t.color.sunk,
    },
  });
