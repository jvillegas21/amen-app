import React from 'react';
import { Pressable, ScrollView, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText, Sheet } from '@/components/ui';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

interface Option {
  label: string;
  value: string;
  icon?: string;
}

interface SelectionSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  options: Option[];
  onSelect: (value: string) => void;
  selectedValue?: string;
}

/** A bottom sheet for picking one option from a short list. */
const SelectionSheet: React.FC<SelectionSheetProps> = ({
  visible,
  onClose,
  title,
  options,
  onSelect,
  selectedValue,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);

  return (
    <Sheet visible={visible} onClose={onClose} title={title}>
      <ScrollView accessibilityRole="radiogroup">
        {options.map((option) => {
          const isSelected = option.value === selectedValue;
          const color = isSelected ? 'primary' : 'text';

          return (
            <Pressable
              key={option.value}
              accessibilityRole="radio"
              accessibilityLabel={option.label}
              accessibilityState={{ checked: isSelected }}
              onPress={() => {
                onSelect(option.value);
                onClose();
              }}
              style={({ pressed }) => [
                styles.option,
                isSelected && styles.selected,
                pressed && styles.pressed,
              ]}
            >
              {option.icon && (
                <Ionicons
                  name={option.icon as keyof typeof Ionicons.glyphMap}
                  size={t.icon.lg}
                  color={t.color[color]}
                  style={styles.icon}
                />
              )}
              <AppText variant={isSelected ? 'bodyStrong' : 'body'} color={color} style={styles.label}>
                {option.label}
              </AppText>
              {isSelected && (
                <Ionicons name="checkmark-circle" size={t.icon.lg} color={t.color.primary} />
              )}
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 52,
      borderRadius: t.radius.sm,
      paddingHorizontal: t.space[3],
      paddingVertical: t.space[3],
      marginBottom: t.space[1],
    },
    selected: {
      backgroundColor: t.color.primarySoft,
    },
    pressed: {
      backgroundColor: t.color.sunk,
    },
    icon: {
      marginRight: t.space[3],
    },
    label: {
      flex: 1,
    },
  });

export default SelectionSheet;
