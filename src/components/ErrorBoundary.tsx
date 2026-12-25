import React, { Component, ErrorInfo, ReactNode } from 'react';
import { View, Text, TouchableOpacity, ScrollView, StyleSheet } from 'react-native';
import { useTheme } from '@/theme/ThemeContext';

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
  const { theme } = useTheme();

  return (
    <View
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, padding: theme.spacing[6] },
      ]}
    >
      <Text
        accessibilityRole="header"
        style={[theme.typography.heading.h1, styles.text, { color: theme.colors.text.primary }]}
      >
        Something went wrong
      </Text>
      <Text
        style={[theme.typography.body.medium, styles.text, { color: theme.colors.text.secondary }]}
      >
        We're sorry, but something unexpected happened.
      </Text>

      <TouchableOpacity
        style={[styles.retryButton, { backgroundColor: theme.colors.primary[600] }]}
        onPress={onRetry}
        accessibilityRole="button"
        accessibilityLabel="Try again"
      >
        <Text style={[theme.typography.button.medium, { color: theme.colors.text.inverse }]}>
          Try Again
        </Text>
      </TouchableOpacity>

      {__DEV__ && (
        <ScrollView style={styles.errorDetails}>
          <Text style={[theme.typography.caption.medium, { color: theme.colors.text.secondary }]}>
            {error.toString()}
          </Text>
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

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  text: {
    textAlign: 'center',
    marginBottom: 16,
  },
  retryButton: {
    minHeight: 44,
    minWidth: 120,
    borderRadius: 12,
    paddingHorizontal: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorDetails: {
    marginTop: 20,
    maxHeight: 200,
    flexGrow: 0,
  },
});

export default ErrorBoundary;
