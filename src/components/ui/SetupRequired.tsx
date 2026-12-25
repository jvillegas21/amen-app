import React from 'react';
import { StyleSheet, View } from 'react-native';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';

/**
 * Shown instead of the app when the Supabase environment variables are missing.
 */
const SetupRequired: React.FC = () => {
  const styles = useThemedStyles(makeStyles);

  return (
    <View testID="setup-required" style={styles.container}>
      <AppText variant="title1" align="center" accessibilityRole="header">
        Setup required
      </AppText>
      <AppText color="textSecondary" align="center" style={styles.message}>
        Add these to your .env file, then restart with npx expo start --clear.
      </AppText>
      <View style={styles.variables}>
        <AppText variant="label" selectable>
          EXPO_PUBLIC_SUPABASE_URL{'\n'}EXPO_PUBLIC_SUPABASE_ANON_KEY
        </AppText>
      </View>
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    container: {
      flex: 1,
      justifyContent: 'center',
      backgroundColor: t.color.bg,
      padding: t.space[6],
    },
    message: {
      marginTop: t.space[3],
    },
    variables: {
      alignSelf: 'center',
      marginTop: t.space[6],
      backgroundColor: t.color.sunk,
      borderRadius: t.radius.sm,
      padding: t.space[4],
    },
  });

export default SetupRequired;
