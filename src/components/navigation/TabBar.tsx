import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText } from '@/components/ui';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { MainTabParamList } from '@/types/navigation.types';

export type TabName = keyof MainTabParamList;
type IconName = keyof typeof Ionicons.glyphMap;

/** The five tabs, in order. `Create` is drawn as the filled centre action. */
export const TABS: { name: TabName; label: string; icon: IconName; activeIcon: IconName }[] = [
  { name: 'Home', label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { name: 'Discover', label: 'Discover', icon: 'compass-outline', activeIcon: 'compass' },
  { name: 'Create', label: 'Create', icon: 'add', activeIcon: 'add' },
  { name: 'Groups', label: 'Groups', icon: 'people-outline', activeIcon: 'people' },
  { name: 'Profile', label: 'Profile', icon: 'person-outline', activeIcon: 'person' },
];

export interface TabBarProps {
  activeTab: TabName;
  onPress: (tab: TabName) => void;
  onLongPress?: (tab: TabName) => void;
}

/** The bottom bar: five labelled tabs on the card surface, above the home indicator. */
const TabBar: React.FC<TabBarProps> = ({ activeTab, onPress, onLongPress }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  return (
    <View
      accessibilityRole="tablist"
      style={[styles.bar, { paddingBottom: Math.max(insets.bottom, t.space[2]) }]}
    >
      {TABS.map((tab) => {
        const isActive = tab.name === activeTab;
        const isCreate = tab.name === 'Create';
        const tint = isActive ? 'primary' : 'textSecondary';

        return (
          <Pressable
            key={tab.name}
            accessibilityRole="tab"
            accessibilityLabel={tab.label}
            accessibilityState={{ selected: isActive }}
            testID={`tab-${tab.name}`}
            onPress={() => onPress(tab.name)}
            onLongPress={onLongPress && (() => onLongPress(tab.name))}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <View
              style={[
                styles.iconPill,
                isActive && styles.iconPillActive,
                isCreate && styles.iconPillCreate,
              ]}
            >
              <Ionicons
                name={isActive ? tab.activeIcon : tab.icon}
                size={t.icon.lg}
                color={t.color[isCreate ? 'onPrimary' : tint]}
              />
            </View>
            <AppText
              variant={isActive ? 'captionStrong' : 'caption'}
              color={tint}
              numberOfLines={1}
              maxFontSizeMultiplier={1.3}
            >
              {tab.label}
            </AppText>
          </Pressable>
        );
      })}
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    bar: {
      flexDirection: 'row',
      backgroundColor: t.color.card,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.color.divider,
      paddingTop: t.space[2],
    },
    tab: {
      flex: 1,
      minHeight: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    pressed: {
      opacity: 0.6,
    },
    iconPill: {
      width: 56,
      height: 30,
      borderRadius: t.radius.full,
      alignItems: 'center',
      justifyContent: 'center',
      marginBottom: t.space[1],
    },
    iconPillActive: {
      backgroundColor: t.color.primarySoft,
    },
    iconPillCreate: {
      backgroundColor: t.color.primary,
    },
  });

export default TabBar;
