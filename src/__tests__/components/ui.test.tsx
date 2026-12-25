/**
 * The shared design-system components: behaviour, accessibility names and
 * states, and tap target sizes.
 */
import React, { ReactNode, useState } from 'react';
import { Image, StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  ActionSheet,
  Avatar,
  Button,
  Card,
  EmptyState,
  ErrorState,
  IconButton,
  Input,
  LoadingState,
  SegmentedControl,
  SkeletonCard,
  ToastProvider,
  useToast,
} from '@/components/ui';
import { TOAST_LONG_MS, TOAST_MS, ToastOptions } from '@/components/ui/Toast';
import SelectionSheet from '@/components/common/SelectionSheet';
import TabBar from '@/components/navigation/TabBar';
import { ThemeProvider } from '@/theme/ThemeContext';
import { minTouch } from '@/theme/tokens';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);

const Providers: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <ToastProvider>{children}</ToastProvider>
  </ThemeProvider>
);

const renderUi = (ui: React.ReactElement) => render(ui, { wrapper: Providers });

describe('Button', () => {
  it('is a named button that runs its action', () => {
    const onPress = jest.fn();
    renderUi(<Button label="Share prayer" onPress={onPress} />);

    fireEvent.press(screen.getByRole('button', { name: 'Share prayer' }));

    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('is at least as tall as the smallest tap target', () => {
    renderUi(<Button label="Share prayer" onPress={jest.fn()} />);

    const { minHeight } = StyleSheet.flatten(screen.getByRole('button').props.style);

    expect(minHeight).toBeGreaterThanOrEqual(minTouch);
  });

  it('ignores presses and says so when disabled', () => {
    const onPress = jest.fn();
    renderUi(<Button label="Share prayer" onPress={onPress} disabled />);

    fireEvent.press(screen.getByRole('button', { name: 'Share prayer' }));

    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Share prayer' })).toBeDisabled();
  });

  it('ignores presses and reports busy while loading', () => {
    const onPress = jest.fn();
    renderUi(<Button label="Share prayer" onPress={onPress} loading />);

    fireEvent.press(screen.getByRole('button', { name: 'Share prayer' }));

    expect(onPress).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Share prayer' })).toBeBusy();
  });
});

describe('IconButton', () => {
  it('has a name and a full-size tap target', () => {
    const onPress = jest.fn();
    renderUi(<IconButton icon="search" accessibilityLabel="Search" onPress={onPress} />);
    const button = screen.getByRole('button', { name: 'Search' });

    fireEvent.press(button);
    const { width, height } = StyleSheet.flatten(button.props.style);

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(width).toBeGreaterThanOrEqual(minTouch);
    expect(height).toBeGreaterThanOrEqual(minTouch);
  });
});

describe('Input', () => {
  const EmailField: React.FC<{ error?: string }> = ({ error }) => {
    const [value, setValue] = useState('');
    return (
      <Input
        label="Email"
        hint="We never share it"
        value={value}
        onChangeText={setValue}
        error={error}
      />
    );
  };

  it('shows its label and hint, and is found by its label', () => {
    renderUi(<EmailField />);

    expect(screen.getByText('Email')).toBeTruthy();
    expect(screen.getByText('We never share it')).toBeTruthy();
    expect(screen.getByLabelText('Email')).toBeTruthy();
  });

  it('shows an error under the field and keeps what was typed', () => {
    renderUi(<EmailField />);
    fireEvent.changeText(screen.getByLabelText('Email'), 'not-an-email');

    screen.rerender(<EmailField error="Enter a valid email address" />);

    // The alert also holds the icon glyph, so match the words inside it
    expect(screen.getByRole('alert')).toHaveTextContent(/Enter a valid email address$/);
    expect(screen.queryByText('We never share it')).toBeNull();
    expect(screen.getByLabelText('Email').props.value).toBe('not-an-email');
  });

  it('hides a password until the user asks to see it', () => {
    renderUi(<Input label="Password" secureTextEntry />);
    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);

    fireEvent.press(screen.getByRole('button', { name: 'Show password' }));

    expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
    expect(screen.getByRole('button', { name: 'Hide password' })).toBeTruthy();
  });
});

describe('Card', () => {
  it('is plain content by default and a named button when pressable', () => {
    const onPress = jest.fn();
    renderUi(
      <>
        <Card testID="plain">
          <Button label="Inside" onPress={jest.fn()} />
        </Card>
        <Card onPress={onPress} accessibilityLabel="Open prayer">
          <LoadingState />
        </Card>
      </>
    );

    fireEvent.press(screen.getByRole('button', { name: 'Open prayer' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('plain').props.accessibilityRole).toBeUndefined();
  });
});

describe('empty, error and loading states', () => {
  it('shows an empty state with its action', () => {
    const onAction = jest.fn();
    renderUi(
      <EmptyState
        icon="heart-outline"
        title="No prayers yet"
        message="Be the first to share one."
        actionLabel="Share a prayer"
        onAction={onAction}
      />
    );

    fireEvent.press(screen.getByRole('button', { name: 'Share a prayer' }));

    expect(screen.getByRole('header', { name: 'No prayers yet' })).toBeTruthy();
    expect(screen.getByText('Be the first to share one.')).toBeTruthy();
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('offers a retry on an error state only when one is possible', () => {
    const onRetry = jest.fn();
    renderUi(<ErrorState message="We could not load prayers." onRetry={onRetry} />);

    fireEvent.press(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);

    screen.rerender(<ErrorState message="We could not load prayers." />);
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
  });

  it('names loading placeholders for screen readers', () => {
    renderUi(
      <>
        <LoadingState label="Loading prayers" />
        <SkeletonCard />
      </>
    );

    expect(screen.getByRole('progressbar', { name: 'Loading prayers' })).toBeTruthy();
    expect(screen.getByRole('progressbar', { name: 'Loading' })).toBeTruthy();
  });
});

describe('Avatar', () => {
  it('falls back to initials, and to them again when the picture fails', () => {
    renderUi(<Avatar name="Mary Ann Smith" uri="https://example.test/a.png" accessibilityLabel="Mary" />);
    expect(screen.queryByText('MA')).toBeNull();

    fireEvent(screen.UNSAFE_getByType(Image), 'error');

    expect(screen.getByText('MA')).toBeTruthy();
  });

  it('is hidden from screen readers when it has no label', () => {
    renderUi(<Avatar name="Mary" />);

    expect(screen.queryByRole('image')).toBeNull();
  });
});

describe('Toast', () => {
  const Trigger: React.FC<{ options: ToastOptions }> = ({ options }) => {
    const { showToast } = useToast();
    return <Button label="Show" onPress={() => showToast(options)} />;
  };

  const show = (options: ToastOptions) => {
    renderUi(<Trigger options={options} />);
    fireEvent.press(screen.getByRole('button', { name: 'Show' }));
  };

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('announces a message and removes it after a few seconds', () => {
    show({ message: 'Prayer shared', tone: 'success' });
    expect(screen.getByRole('alert')).toHaveTextContent('Prayer shared');

    act(() => jest.advanceTimersByTime(TOAST_MS));

    expect(screen.queryByText('Prayer shared')).toBeNull();
  });

  it('keeps an error on screen longer', () => {
    show({ message: 'Could not save', tone: 'error' });

    act(() => jest.advanceTimersByTime(TOAST_MS));
    expect(screen.getByText('Could not save')).toBeTruthy();

    act(() => jest.advanceTimersByTime(TOAST_LONG_MS - TOAST_MS));
    expect(screen.queryByText('Could not save')).toBeNull();
  });

  it('runs its action once and closes', () => {
    const onPress = jest.fn();
    show({ message: 'Could not save', tone: 'error', action: { label: 'Retry', onPress } });

    fireEvent.press(screen.getByRole('button', { name: 'Retry' }));

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('Could not save')).toBeNull();
  });

  it('can be dismissed', () => {
    show({ message: 'Prayer shared' });

    fireEvent.press(screen.getByRole('button', { name: 'Dismiss message' }));

    expect(screen.queryByText('Prayer shared')).toBeNull();
  });

  it('throws a clear error outside its provider', () => {
    const Orphan = () => {
      useToast();
      return null;
    };

    expect(() => render(<Orphan />)).toThrow('useToast must be used within a ToastProvider');
  });
});

describe('ActionSheet', () => {
  const Confirm: React.FC<{ onDelete: () => void }> = ({ onDelete }) => {
    const [visible, setVisible] = useState(true);
    return (
      <ActionSheet
        visible={visible}
        onClose={() => setVisible(false)}
        title="Delete this prayer?"
        message="This cannot be undone."
        actions={[{ label: 'Delete', destructive: true, onPress: onDelete }]}
      />
    );
  };

  it('runs the chosen action after the sheet has closed', async () => {
    const onDelete = jest.fn();
    renderUi(<Confirm onDelete={onDelete} />);
    expect(screen.getByText('This cannot be undone.')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Delete' }));
    expect(onDelete).not.toHaveBeenCalled();

    await waitFor(() => expect(onDelete).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('Delete this prayer?')).toBeNull();
  });

  it('does nothing on Cancel', async () => {
    const onDelete = jest.fn();
    renderUi(<Confirm onDelete={onDelete} />);

    fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByText('Delete this prayer?')).toBeNull());
    expect(onDelete).not.toHaveBeenCalled();
  });
});

describe('SelectionSheet', () => {
  it('marks the current option and reports a new choice', () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    renderUi(
      <SelectionSheet
        visible
        onClose={onClose}
        title="Who can see this"
        options={[
          { label: 'Everyone', value: 'public' },
          { label: 'Only me', value: 'private' },
        ]}
        selectedValue="public"
        onSelect={onSelect}
      />
    );

    expect(screen.getByRole('radio', { name: 'Everyone' })).toBeChecked();
    fireEvent.press(screen.getByRole('radio', { name: 'Only me' }));

    expect(onSelect).toHaveBeenCalledWith('private');
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('SegmentedControl', () => {
  const FEEDS = [
    { value: 'following', label: 'Following' },
    { value: 'discover', label: 'Discover' },
    { value: 'answered', label: 'Answered' },
  ];

  const Feeds: React.FC<{ onChange: (value: string) => void }> = ({ onChange }) => {
    const [value, setValue] = useState('following');
    return (
      <SegmentedControl
        accessibilityLabel="Feed"
        options={FEEDS}
        value={value}
        onChange={(next) => {
          setValue(next);
          onChange(next);
        }}
      />
    );
  };

  it('shows every option as a tab and marks the selected one', () => {
    renderUi(<Feeds onChange={jest.fn()} />);

    expect(screen.getAllByRole('tab').map((tab) => tab.props.accessibilityLabel)).toEqual([
      'Following',
      'Discover',
      'Answered',
    ]);
    // The group is not itself focusable, or it would hide its tabs
    expect(screen.getByLabelText('Feed').props.accessibilityRole).toBe('tablist');
    expect(screen.getByRole('tab', { name: 'Following' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Answered' })).not.toBeSelected();
  });

  it('reports a new choice and moves the selection', () => {
    const onChange = jest.fn();
    renderUi(<Feeds onChange={onChange} />);

    fireEvent.press(screen.getByRole('tab', { name: 'Answered' }));

    expect(onChange).toHaveBeenCalledWith('answered');
    expect(screen.getByRole('tab', { name: 'Answered' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Following' })).not.toBeSelected();
  });

  it('does not report the segment that is already selected', () => {
    const onChange = jest.fn();
    renderUi(<Feeds onChange={onChange} />);

    fireEvent.press(screen.getByRole('tab', { name: 'Following' }));

    expect(onChange).not.toHaveBeenCalled();
  });

  it('gives each segment a full-size tap target', () => {
    renderUi(<Feeds onChange={jest.fn()} />);

    for (const tab of screen.getAllByRole('tab')) {
      expect(StyleSheet.flatten(tab.props.style).minHeight).toBeGreaterThanOrEqual(minTouch);
    }
  });
});

describe('TabBar', () => {
  it('shows five labelled tabs and marks the active one', () => {
    const onPress = jest.fn();
    renderUi(<TabBar activeTab="Home" onPress={onPress} />);

    const tabs = screen.getAllByRole('tab');
    expect(tabs.map((tab) => tab.props.accessibilityLabel)).toEqual([
      'Home',
      'Discover',
      'Create',
      'Groups',
      'Profile',
    ]);
    expect(screen.getByRole('tab', { name: 'Home' })).toBeSelected();
    expect(screen.getByRole('tab', { name: 'Groups' })).not.toBeSelected();
    for (const label of ['Home', 'Discover', 'Create', 'Groups', 'Profile']) {
      expect(screen.getByText(label)).toBeTruthy();
    }

    fireEvent.press(screen.getByRole('tab', { name: 'Groups' }));
    expect(onPress).toHaveBeenCalledWith('Groups');
  });
});
