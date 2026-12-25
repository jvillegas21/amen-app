/**
 * Reduced motion: the hook follows the system setting, and the shared
 * components stand still when it is on.
 */
import React, { ReactNode } from 'react';
import { AccessibilityInfo, Animated, Text } from 'react-native';
import { act, render, renderHook, screen } from '@testing-library/react-native';
import { SegmentedControl, Sheet, Skeleton, ToastProvider, useToast } from '@/components/ui';
import { ReducedMotionProvider, useReducedMotion } from '@/hooks/useReducedMotion';
import { ThemeProvider } from '@/theme/ThemeContext';
import { motion, transition } from '@/theme/motion';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);

type Listener = (enabled: boolean) => void;

let listeners: Listener[] = [];
const remove = jest.fn();

const mockSystemSetting = (enabled: boolean) => {
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(enabled);
  jest.spyOn(AccessibilityInfo, 'addEventListener').mockImplementation((event, listener) => {
    if (event === 'reduceMotionChanged') listeners.push(listener as Listener);
    return { remove } as unknown as ReturnType<typeof AccessibilityInfo.addEventListener>;
  });
};

const settle = () => act(async () => {});

const Providers: React.FC<{ children?: ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <ReducedMotionProvider>
      <ToastProvider>{children}</ToastProvider>
    </ReducedMotionProvider>
  </ThemeProvider>
);

/** Mounts the providers alone and waits until the system setting is known. */
const renderProviders = async () => {
  render(<Providers />);
  await settle();
};

/** Durations passed to Animated.timing since the spy was installed. */
const timingDurations = (spy: jest.SpyInstance): number[] =>
  spy.mock.calls.map(([, config]) => (config as Animated.TimingAnimationConfig).duration as number);

const ShowToast: React.FC = () => {
  const { showToast } = useToast();
  React.useEffect(() => showToast({ message: 'Saved' }), [showToast]);
  return null;
};

const SheetAndToast = (
  <Providers>
    <ShowToast />
    <Sheet visible onClose={jest.fn()} title="Choose">
      <Text>Sheet body</Text>
    </Sheet>
  </Providers>
);

beforeEach(() => {
  listeners = [];
  remove.mockClear();
});

afterEach(() => {
  jest.restoreAllMocks();
});

describe('useReducedMotion', () => {
  const renderMotionHook = () =>
    renderHook(() => useReducedMotion(), { wrapper: ReducedMotionProvider });

  it('is false when the system setting is off', async () => {
    mockSystemSetting(false);
    const { result } = renderMotionHook();
    await settle();

    expect(result.current).toBe(false);
  });

  it('is true when the system setting is on', async () => {
    mockSystemSetting(true);
    const { result } = renderMotionHook();
    await settle();

    expect(result.current).toBe(true);
  });

  it('follows a change made while the app is open, and stops listening on unmount', async () => {
    mockSystemSetting(false);
    const { result, unmount } = renderMotionHook();
    await settle();

    act(() => listeners.forEach((listener) => listener(true)));
    expect(result.current).toBe(true);

    unmount();
    expect(remove).toHaveBeenCalledTimes(1);
  });
});

describe('transition', () => {
  it('uses the given duration normally and none under reduced motion', () => {
    const timing = jest.spyOn(Animated, 'timing');

    transition(new Animated.Value(0), 1, motion.slow, false);
    transition(new Animated.Value(0), 1, motion.slow, true);

    expect(timingDurations(timing)).toEqual([motion.slow, 0]);
  });
});

describe('shared components', () => {
  it('do not pulse the skeleton under reduced motion', async () => {
    mockSystemSetting(true);
    await renderProviders();
    const loop = jest.spyOn(Animated, 'loop');

    screen.rerender(
      <Providers>
        <Skeleton />
      </Providers>
    );

    expect(loop).not.toHaveBeenCalled();
  });

  it('pulse the skeleton when motion is allowed', async () => {
    mockSystemSetting(false);
    await renderProviders();
    const loop = jest.spyOn(Animated, 'loop');

    screen.rerender(
      <Providers>
        <Skeleton />
      </Providers>
    );

    expect(loop).toHaveBeenCalledTimes(1);
  });

  it('show a sheet and a toast in place under reduced motion', async () => {
    mockSystemSetting(true);
    await renderProviders();
    const timing = jest.spyOn(Animated, 'timing');

    screen.rerender(SheetAndToast);
    await settle();

    expect(screen.getByText('Sheet body')).toBeTruthy();
    expect(screen.getByText('Saved')).toBeTruthy();
    const durations = timingDurations(timing);
    expect(durations.length).toBeGreaterThan(0);
    expect(durations.every((duration) => duration === 0)).toBe(true);
  });

  const segments = (value: string) => (
    <Providers>
      <SegmentedControl
        options={[
          { value: 'following', label: 'Following' },
          { value: 'answered', label: 'Answered' },
        ]}
        value={value}
        onChange={jest.fn()}
      />
    </Providers>
  );

  it('move the segmented control highlight without sliding under reduced motion', async () => {
    mockSystemSetting(true);
    await renderProviders();
    screen.rerender(segments('following'));
    const timing = jest.spyOn(Animated, 'timing');

    screen.rerender(segments('answered'));

    expect(timingDurations(timing)).toEqual([0]);
  });

  it('slide the segmented control highlight when motion is allowed', async () => {
    mockSystemSetting(false);
    await renderProviders();
    screen.rerender(segments('following'));
    const timing = jest.spyOn(Animated, 'timing');

    screen.rerender(segments('answered'));

    expect(timingDurations(timing)).toEqual([motion.base]);
  });

  it('animate the sheet and the toast when motion is allowed', async () => {
    mockSystemSetting(false);
    await renderProviders();
    const timing = jest.spyOn(Animated, 'timing');

    screen.rerender(SheetAndToast);
    await settle();

    expect(timingDurations(timing)).toEqual(expect.arrayContaining([motion.base]));
    expect(timingDurations(timing)).not.toContain(0);
  });
});
