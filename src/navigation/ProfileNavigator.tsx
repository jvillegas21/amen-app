import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { ProfileStackParamList } from '@/types/navigation.types';
import { IconButton } from '@/components/ui';
import { useTokens } from '@/theme/ThemeContext';
import { createHeaderOptions } from './headerUtils';

// Profile Screen imports
import MyProfileScreen from '@/screens/profile/MyProfileScreen';
import SavedPrayersScreen from '@/screens/profile/SavedPrayersScreen';
import PrayerHistoryScreen from '@/screens/profile/PrayerHistoryScreen';
import FollowingScreen from '@/screens/profile/FollowingScreen';
import FollowersScreen from '@/screens/profile/FollowersScreen';
import StatisticsScreen from '@/screens/profile/StatisticsScreen';

const Stack = createStackNavigator<ProfileStackParamList>();

/**
 * Profile Navigator - Manages user profile navigation
 */
const ProfileNavigator: React.FC = () => {
  const t = useTokens();

  return (
    <Stack.Navigator
      initialRouteName="MyProfile"
      screenOptions={createHeaderOptions(t)}
    >
      <Stack.Screen
        name="MyProfile"
        component={MyProfileScreen}
        options={({ navigation }) => ({
          title: 'My Profile',
          headerRight: () => (
            <IconButton
              icon="analytics-outline"
              accessibilityLabel="Statistics"
              accessibilityHint="View prayer statistics"
              onPress={() => navigation.navigate('Statistics')}
            />
          ),
        })}
      />
      <Stack.Screen
        name="SavedPrayers"
        component={SavedPrayersScreen}
        options={{ title: 'Saved Prayers' }}
      />
      <Stack.Screen
        name="PrayerHistory"
        component={PrayerHistoryScreen}
        options={{ title: 'Prayer History' }}
      />
      <Stack.Screen
        name="Following"
        component={FollowingScreen}
        options={{ title: 'Following' }}
      />
      <Stack.Screen
        name="Followers"
        component={FollowersScreen}
        options={{ title: 'Followers' }}
      />
      <Stack.Screen
        name="Statistics"
        component={StatisticsScreen}
        options={{ title: 'Statistics' }}
      />
    </Stack.Navigator>
  );
};

export default ProfileNavigator;
