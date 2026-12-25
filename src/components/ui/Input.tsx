import React, { forwardRef, useState } from 'react';
import { StyleProp, StyleSheet, TextInput, TextInputProps, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import AppText from './AppText';
import IconButton from './IconButton';

export interface InputProps extends Omit<TextInputProps, 'style'> {
  /** Always visible above the field. */
  label: string;
  /** Helper text under the field. Replaced by `error` when there is one. */
  hint?: string;
  /** Shown under the field. Keep the typed value when you set it. */
  error?: string | null;
  containerStyle?: StyleProp<ViewStyle>;
}

/**
 * A labelled text field with an inline error. Pass `secureTextEntry` for a
 * password: a show/hide button is added.
 */
const Input = forwardRef<React.ComponentRef<typeof TextInput>, InputProps>(
  (
    { label, hint, error, containerStyle, secureTextEntry, multiline, onFocus, onBlur, ...rest },
    ref
  ) => {
    const t = useTokens();
    const styles = useThemedStyles(makeStyles);
    const [focused, setFocused] = useState(false);
    const [revealed, setRevealed] = useState(false);

    return (
      <View style={containerStyle}>
        <AppText variant="labelStrong" style={styles.label}>
          {label}
        </AppText>
        <View
          style={[
            styles.field,
            focused && styles.fieldFocused,
            !!error && styles.fieldError,
          ]}
        >
          <TextInput
            ref={ref}
            {...rest}
            multiline={multiline}
            secureTextEntry={secureTextEntry && !revealed}
            accessibilityLabel={label}
            accessibilityHint={error ?? hint}
            placeholderTextColor={t.color.textTertiary}
            selectionColor={t.color.primary}
            onFocus={(event) => {
              setFocused(true);
              onFocus?.(event);
            }}
            onBlur={(event) => {
              setFocused(false);
              onBlur?.(event);
            }}
            style={[styles.input, multiline && styles.multiline]}
          />
          {secureTextEntry && (
            <IconButton
              icon={revealed ? 'eye-off-outline' : 'eye-outline'}
              accessibilityLabel={revealed ? 'Hide password' : 'Show password'}
              onPress={() => setRevealed((value) => !value)}
              color="textSecondary"
            />
          )}
        </View>
        {error ? (
          <View
            accessible
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            style={styles.message}
          >
            <Ionicons
              name="alert-circle"
              size={t.icon.sm}
              color={t.color.error}
              style={styles.messageIcon}
            />
            <AppText variant="label" color="error" style={styles.messageText}>
              {error}
            </AppText>
          </View>
        ) : (
          !!hint && (
            <AppText variant="label" color="textSecondary" style={styles.message}>
              {hint}
            </AppText>
          )
        )}
      </View>
    );
  }
);

Input.displayName = 'Input';

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    label: {
      marginBottom: t.space[2],
    },
    field: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: 48,
      borderWidth: 1,
      borderColor: t.color.border,
      borderRadius: t.radius.sm,
      backgroundColor: t.color.card,
    },
    // A ring instead of a thicker border, so focus does not move the layout
    fieldFocused: {
      borderColor: t.color.primary,
      boxShadow: `0px 0px 0px 1px ${t.color.primary}`,
    },
    fieldError: {
      borderColor: t.color.error,
      boxShadow: `0px 0px 0px 1px ${t.color.error}`,
    },
    input: {
      ...t.type.body,
      flex: 1,
      color: t.color.text,
      paddingHorizontal: t.space[4],
      paddingVertical: t.space[3],
      // The field draws its own focus ring; this hides the browser's second one
      outlineStyle: 'solid',
      outlineWidth: 0,
    },
    multiline: {
      minHeight: 120,
      textAlignVertical: 'top',
    },
    message: {
      flexDirection: 'row',
      marginTop: t.space[2],
    },
    messageIcon: {
      marginRight: t.space[1],
      marginTop: t.space[0.5],
    },
    messageText: {
      flex: 1,
    },
  });

export default Input;
