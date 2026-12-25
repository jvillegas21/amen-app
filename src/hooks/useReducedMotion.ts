import { ReactNode, createContext, createElement, useContext, useEffect, useState } from 'react';
import { AccessibilityInfo } from 'react-native';

const ReducedMotionContext = createContext(false);

/**
 * Reads the system "reduce motion" setting once for the whole app and follows
 * changes to it. Mounted in App.tsx, so the answer is known before any screen
 * animates.
 */
export const ReducedMotionProvider = ({ children }: { children: ReactNode }) => {
  const [reduced, setReduced] = useState(false);

  useEffect(() => {
    let isCurrent = true;
    AccessibilityInfo.isReduceMotionEnabled().then((enabled) => {
      if (isCurrent) setReduced(enabled);
    });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);

    return () => {
      isCurrent = false;
      subscription.remove();
    };
  }, []);

  return createElement(ReducedMotionContext.Provider, { value: reduced }, children);
};

/**
 * True when the user has asked the system to reduce motion. Pass it to
 * `transition()` from '@/theme/motion', and skip loops and particles.
 * False when there is no ReducedMotionProvider above.
 */
export const useReducedMotion = (): boolean => useContext(ReducedMotionContext);
