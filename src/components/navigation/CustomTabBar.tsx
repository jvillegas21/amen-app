import React from 'react';
import { BottomTabBarProps } from '@react-navigation/bottom-tabs';
import TabBar, { TabName } from './TabBar';

/** Connects the tab navigator's state to the shared TabBar. */
const CustomTabBar: React.FC<BottomTabBarProps> = ({ state, navigation }) => {
  const routeFor = (name: string) => state.routes.find((route) => route.name === name);

  return (
    <TabBar
      activeTab={state.routes[state.index].name as TabName}
      onPress={(name) => {
        const route = routeFor(name);
        if (!route) return;

        const event = navigation.emit({
          type: 'tabPress',
          target: route.key,
          canPreventDefault: true,
        });

        if (state.routes[state.index].key !== route.key && !event.defaultPrevented) {
          navigation.navigate(route.name, route.params);
        }
      }}
      onLongPress={(name) => {
        const route = routeFor(name);
        if (route) navigation.emit({ type: 'tabLongPress', target: route.key });
      }}
    />
  );
};

export default CustomTabBar;
