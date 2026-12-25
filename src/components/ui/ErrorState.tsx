import React from 'react';
import { StyleProp, ViewStyle } from 'react-native';
import EmptyState from './EmptyState';

export interface ErrorStateProps {
  title?: string;
  /** Say what failed and what to do next. */
  message?: string;
  /** Shows the retry button. */
  onRetry?: () => void;
  /** Default "Try again". */
  retryLabel?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** What a list or screen shows when loading it failed. */
const ErrorState: React.FC<ErrorStateProps> = ({
  title = 'Something went wrong',
  message = 'Check your connection and try again.',
  onRetry,
  retryLabel = 'Try again',
  testID,
  style,
}) => (
  <EmptyState
    icon="cloud-offline-outline"
    iconColor="error"
    title={title}
    message={message}
    actionLabel={retryLabel}
    onAction={onRetry}
    testID={testID}
    style={style}
  />
);

export default ErrorState;
