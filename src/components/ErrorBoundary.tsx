import React, { Component, ErrorInfo, ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppText, ErrorState } from '@/components/ui';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

interface Props {
  children: ReactNode;
  fallback?: ReactNode;
  onError?: (error: Error, errorInfo: ErrorInfo) => void;
}

interface State {
  error: Error | null;
}

/** Default error UI. A function component so it can follow the active theme. */
const ErrorFallback: React.FC<{ error: Error; onRetry: () => void }> = ({ error, onRetry }) => {
  const styles = useThemedStyles(makeStyles);

  return (
    <View style={styles.container}>
      <ErrorState
        message="We're sorry, but something unexpected happened."
        onRetry={onRetry}
        style={styles.state}
      />

      {__DEV__ && (
        <ScrollView style={styles.errorDetails}>
          <AppText variant="caption" color="textSecondary">
            {error.toString()}
          </AppText>
        </ScrollView>
      )}
    </View>
  );
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo) {
    console.error('ErrorBoundary caught an error:', error, errorInfo);

    // Call custom error handler if provided
    this.props.onError?.(error, errorInfo);

    // Log to analytics/monitoring service
    this.logError(error, errorInfo);
  }

  private async logError(error: Error, errorInfo: ErrorInfo) {
    try {
      // Import analytics service dynamically to avoid circular dependencies
      const { analyticsService } = await import('@/services/api/analyticsService');

      await analyticsService.trackEvent('error_boundary_triggered', {
        error_name: error.name,
        error_message: error.message,
        error_stack: error.stack,
        component_stack: errorInfo.componentStack,
        timestamp: new Date().toISOString(),
      });
    } catch (logError) {
      console.error('Failed to log error to analytics:', logError);
    }
  }

  private handleRetry = () => {
    this.setState({ error: null });
  };

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    return this.props.fallback ?? <ErrorFallback error={error} onRetry={this.handleRetry} />;
  }
}

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: 'center',
      backgroundColor: t.color.bg,
      padding: t.space[6],
    },
    state: {
      flexGrow: 0,
    },
    errorDetails: {
      maxHeight: 200,
      flexGrow: 0,
    },
  });

export default ErrorBoundary;
