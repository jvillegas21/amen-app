import React from 'react';
import { ActivityIndicator, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';

export interface LoadingStateProps {
  /** Shown under the spinner and read by screen readers. Default "Loading". */
  label?: string;
  testID?: string;
  style?: StyleProp<ViewStyle>;
}

/** A centered spinner. Prefer a skeleton where the layout is known. */
const LoadingState: React.FC<LoadingStateProps> = ({ label = 'Loading', testID, style }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);

  return (
    <View
      testID={testID}
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      style={[styles.container, style]}
    >
      <ActivityIndicator size="large" color={t.color.primary} />
      <AppText variant="label" color="textSecondary" style={styles.label}>
        {label}
      </AppText>
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    container: {
      flexGrow: 1,
      alignItems: 'center',
      justifyContent: 'center',
      padding: t.space[8],
    },
    label: {
      marginTop: t.space[3],
    },
  });

export default LoadingState;
