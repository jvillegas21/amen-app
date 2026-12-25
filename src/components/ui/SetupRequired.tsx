import React from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/theme/ThemeContext';

/**
 * Shown instead of the app when the Supabase environment variables are missing.
 */
const SetupRequired: React.FC = () => {
  const { theme } = useTheme();
  const primaryText = { color: theme.colors.text.primary };
  const secondaryText = { color: theme.colors.text.secondary };

  return (
    <View
      testID="setup-required"
      style={[
        styles.container,
        { backgroundColor: theme.colors.background.primary, padding: theme.spacing[6] },
      ]}
    >
      <Text accessibilityRole="header" style={[theme.typography.heading.h1, styles.text, primaryText]}>
        Setup required
      </Text>
      <Text style={[theme.typography.body.medium, styles.text, secondaryText]}>
        Add these to your .env file, then restart with npx expo start --clear.
      </Text>
      <Text style={[theme.typography.body.medium, styles.text, primaryText]}>
        EXPO_PUBLIC_SUPABASE_URL{'\n'}EXPO_PUBLIC_SUPABASE_ANON_KEY
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
  },
  text: {
    textAlign: 'center',
    marginBottom: 16,
  },
});

export default SetupRequired;
