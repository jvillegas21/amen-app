import React from 'react';
import { createStackNavigator } from '@react-navigation/stack';
import { GroupsStackParamList } from '@/types/navigation.types';
import { IconButton } from '@/components/ui';
import { useTokens } from '@/theme/ThemeContext';
import { createHeaderOptions } from './headerUtils';

// Groups Screen imports
import GroupsListScreen from '@/screens/groups/GroupsListScreen';
import MyGroupsScreen from '@/screens/groups/MyGroupsScreen';
import DiscoverGroupsScreen from '@/screens/groups/DiscoverGroupsScreen';
import GroupChatScreen from '@/screens/groups/GroupChatScreen';
import GroupMembersScreen from '@/screens/groups/GroupMembersScreen';
import GroupSettingsScreen from '@/screens/groups/GroupSettingsScreen';

const Stack = createStackNavigator<GroupsStackParamList>();

/**
 * Groups Navigator - Manages group-related navigation
 */
const GroupsNavigator: React.FC = () => {
  const t = useTokens();

  return (
    <Stack.Navigator
      initialRouteName="GroupsList"
      screenOptions={createHeaderOptions(t)}
    >
      <Stack.Screen
        name="GroupsList"
        component={GroupsListScreen}
        options={({ navigation }) => ({
          title: 'Groups',
          headerRight: () => (
            <IconButton
              icon="add"
              accessibilityLabel="Create group"
              accessibilityHint="Create a new group"
              onPress={() => navigation.navigate('CreateGroup')}
            />
          ),
        })}
      />
      <Stack.Screen
        name="MyGroups"
        component={MyGroupsScreen}
        options={{ title: 'My Groups' }}
      />
      <Stack.Screen
        name="DiscoverGroups"
        component={DiscoverGroupsScreen}
        options={{ title: 'Discover Groups' }}
      />
      <Stack.Screen
        name="GroupChat"
        component={GroupChatScreen}
        options={{ title: 'Group Chat' }}
      />
      <Stack.Screen
        name="GroupMembers"
        component={GroupMembersScreen}
        options={{ title: 'Members' }}
      />
      <Stack.Screen
        name="GroupSettings"
        component={GroupSettingsScreen}
        options={{ title: 'Group Settings' }}
      />
    </Stack.Navigator>
  );
};

export default GroupsNavigator;
