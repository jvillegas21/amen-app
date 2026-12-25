import React from 'react';
import { MainStackParamList, MainTabParamList } from '@/types/navigation.types';
import { CompositeNavigationProp } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { BottomTabNavigationProp } from '@react-navigation/bottom-tabs';
import TabBar from './TabBar';

type MainStackNavigation = StackNavigationProp<MainStackParamList>;
type TabNavigation = BottomTabNavigationProp<MainTabParamList>;

interface PersistentFooterNavProps {
  /**
   * Active root tab to highlight in the footer.
   */
  activeTab: keyof MainTabParamList;
  /**
   * Navigation reference used to switch back to the primary tab navigator.
   */
  navigation: CompositeNavigationProp<MainStackNavigation, TabNavigation>;
}

/**
 * PersistentFooterNav renders the bottom navigation bar for stack screens that sit
 * outside the primary TabNavigator. When a user drills into a detail screen we still
 * show the tab controls so they can jump across the main areas without having to backtrack.
 */
const PersistentFooterNav: React.FC<PersistentFooterNavProps> = ({ activeTab, navigation }) => (
  <TabBar
    activeTab={activeTab}
    onPress={(tab) => navigation.navigate('MainTabs', { screen: tab })}
  />
);

export default PersistentFooterNav;
