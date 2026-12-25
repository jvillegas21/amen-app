import React, { useRef } from 'react';
import { Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';
import Button from './Button';
import Sheet from './Sheet';

export interface SheetAction {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  /** Red, for deleting or removing. */
  destructive?: boolean;
}

export interface ActionSheetProps {
  visible: boolean;
  onClose: () => void;
  title: string;
  message?: string;
  actions: SheetAction[];
}

/**
 * A list of choices, or a confirmation with one destructive action. Replaces
 * the system alert, which does nothing on web. Choosing an action closes the
 * sheet, then runs it.
 */
const ActionSheet: React.FC<ActionSheetProps> = ({ visible, onClose, title, message, actions }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  // The chosen action runs after the sheet has gone, so that it can open a
  // picker or another sheet
  const chosen = useRef<(() => void) | null>(null);

  const runChosen = () => {
    const action = chosen.current;
    chosen.current = null;
    action?.();
  };

  return (
    <Sheet visible={visible} onClose={onClose} onClosed={runChosen} title={title}>
      {!!message && (
        <AppText color="textSecondary" style={styles.message}>
          {message}
        </AppText>
      )}
      {actions.map((action) => {
        const color = action.destructive ? 'error' : 'text';
        return (
          <Pressable
            key={action.label}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            onPress={() => {
              chosen.current = action.onPress;
              onClose();
            }}
            style={({ pressed }) => [styles.action, pressed && styles.pressed]}
          >
            {action.icon && (
              <Ionicons
                name={action.icon}
                size={t.icon.lg}
                color={t.color[color]}
                style={styles.icon}
              />
            )}
            <AppText variant="bodyStrong" color={color} style={styles.label}>
              {action.label}
            </AppText>
          </Pressable>
        );
      })}
      <Button label="Cancel" variant="secondary" onPress={onClose} style={styles.cancel} />
    </Sheet>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    message: {
      marginBottom: t.space[3],
    },
    action: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 52,
      borderRadius: t.radius.sm,
      paddingHorizontal: t.space[3],
      paddingVertical: t.space[3],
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
    cancel: {
      marginTop: t.space[3],
    },
  });

export default ActionSheet;
