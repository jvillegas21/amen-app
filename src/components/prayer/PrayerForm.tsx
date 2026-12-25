import React, { ReactNode, useRef, useState } from 'react';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Location from 'expo-location';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppText, Button, IconButton, Input } from '@/components/ui';
import { PRAYER_CATEGORIES } from '@/constants/prayerCategories';
import { imageUploadService } from '@/services/api/imageUploadService';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { Prayer } from '@/types/database.types';

export interface PrayerFormValues {
  text: string;
  privacyLevel: Prayer['privacy_level'];
  isAnonymous: boolean;
  category: string | null;
  /** Public URLs of the uploaded pictures. */
  images: string[];
  /** Only the city is kept, never coordinates. */
  city: string | null;
}

export interface PrayerFormProps {
  initial: PrayerFormValues;
  submitLabel: string;
  /** Reject when saving failed: the form keeps what was typed and says so. */
  onSubmit: (values: PrayerFormValues) => Promise<void>;
  /** The prayer belongs to a group, which adds the "This group" audience. */
  inGroup: boolean;
  /** Storage folder for new pictures. Without it, pictures cannot be added. */
  uploadPath?: string;
  onTextChange?: (text: string) => void;
  /** Shown under the prayer text, for example Bible study suggestions. */
  accessory?: ReactNode;
  /** Shown under the submit button, for example Delete. */
  children?: ReactNode;
}

export const MAX_PRAYER_LENGTH = 4000;
const MIN_PRAYER_LENGTH = 10;
const MAX_PICTURES = 3;

type Audience = {
  value: Prayer['privacy_level'];
  label: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
};

const EVERYONE: Audience = {
  value: 'public',
  label: 'Everyone',
  description: 'Anyone on Amen can see it and pray',
  icon: 'globe-outline',
};
const FRIENDS: Audience = {
  value: 'friends',
  label: 'Friends',
  description: 'People you follow who follow you back',
  icon: 'people-outline',
};
// Without a group, a "groups" prayer is visible to nobody but its author
const GROUP: Audience = {
  value: 'groups',
  label: 'This group',
  description: 'Only members of the group',
  icon: 'people-circle-outline',
};
const ONLY_ME: Audience = {
  value: 'private',
  label: 'Only me',
  description: 'A prayer between you and God',
  icon: 'lock-closed-outline',
};

/**
 * The fields of a prayer, shared by the create and edit screens. Every field
 * has a visible label, and every error is shown next to what caused it.
 */
const PrayerForm: React.FC<PrayerFormProps> = ({
  initial,
  submitLabel,
  onSubmit,
  inGroup,
  uploadPath,
  onTextChange,
  accessory,
  children,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();
  const textRef = useRef<React.ComponentRef<typeof TextInput>>(null);

  const [values, setValues] = useState(initial);
  const [textError, setTextError] = useState<string | null>(null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [locating, setLocating] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const change = (patch: Partial<PrayerFormValues>) =>
    setValues((current) => ({ ...current, ...patch }));

  const audiences = inGroup ? [GROUP, EVERYONE, FRIENDS, ONLY_ME] : [EVERYONE, FRIENDS, ONLY_ME];
  const friendsOnly = values.privacyLevel === 'friends';

  const addPhoto = async () => {
    setPhotoError(null);
    if (!uploadPath) {
      setPhotoError('Sign in again to add photos.');
      return;
    }

    setUploading(true);
    try {
      const picked = await imageUploadService.pickImageFromLibrary(
        imageUploadService.getImagePickerOptions('prayer')
      );
      const asset = picked.canceled ? undefined : picked.assets?.[0];
      if (!asset) return;

      const uploaded = await imageUploadService.uploadPrayerImage(asset.uri, uploadPath);
      setValues((current) => ({ ...current, images: [...current.images, uploaded.url] }));
    } catch (error) {
      console.error('Error adding a photo:', error);
      setPhotoError("Couldn't add that photo. Try again.");
    } finally {
      setUploading(false);
    }
  };

  const addCity = async () => {
    setLocationError(null);
    setLocating(true);
    try {
      const { status } = await Location.requestForegroundPermissionsAsync();
      if (status !== 'granted') {
        setLocationError('Allow location access in your device settings to add your city.');
        return;
      }

      const { coords } = await Location.getCurrentPositionAsync({});
      const [place] = await Location.reverseGeocodeAsync(coords);
      const city = place?.city || place?.subregion;
      if (city) change({ city });
      else setLocationError("Couldn't work out your city. Try again.");
    } catch (error) {
      console.error('Error finding the city:', error);
      setLocationError("Couldn't find your location. Try again.");
    } finally {
      setLocating(false);
    }
  };

  const submit = async () => {
    const text = values.text.trim();
    const problem = !text
      ? 'Write your prayer before sharing it.'
      : text.length < MIN_PRAYER_LENGTH
        ? `Add a little more. A prayer needs at least ${MIN_PRAYER_LENGTH} characters.`
        : null;
    setTextError(problem);
    setSubmitError(null);
    if (problem) {
      textRef.current?.focus();
      return;
    }

    setSubmitting(true);
    try {
      await onSubmit({ ...values, text });
    } catch (error) {
      console.error('Error saving the prayer:', error);
      setSubmitError("Couldn't save your prayer. Check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView
        style={styles.screen}
        contentContainerStyle={[styles.content, { paddingBottom: insets.bottom + t.space[8] }]}
        keyboardShouldPersistTaps="handled"
      >
        <Input
          ref={textRef}
          label="Your prayer"
          value={values.text}
          onChangeText={(text) => {
            change({ text });
            if (textError) setTextError(null);
            onTextChange?.(text);
          }}
          placeholder="What would you like prayer for?"
          multiline
          maxLength={MAX_PRAYER_LENGTH}
          hint={`${values.text.length} of ${MAX_PRAYER_LENGTH} characters`}
          error={textError}
        />
        {accessory}

        <View style={styles.section}>
          <AppText variant="labelStrong">Category (optional)</AppText>
          <View style={styles.chips}>
            {PRAYER_CATEGORIES.map((category) => {
              const selected = values.category === category.id;
              return (
                <Pressable
                  key={category.id}
                  onPress={() => change({ category: selected ? null : category.id })}
                  accessibilityRole="button"
                  accessibilityLabel={category.name}
                  accessibilityState={{ selected }}
                  style={({ pressed }) => [
                    styles.chip,
                    selected && styles.chipSelected,
                    pressed && styles.pressed,
                  ]}
                >
                  <Ionicons
                    name={category.icon}
                    size={t.icon.sm}
                    color={selected ? t.color.primary : t.color.textSecondary}
                  />
                  <AppText variant="label" color={selected ? 'primary' : 'text'}>
                    {category.name}
                  </AppText>
                </Pressable>
              );
            })}
          </View>
        </View>

        <View style={styles.section} accessibilityRole="radiogroup">
          <AppText variant="labelStrong">Who can see this prayer?</AppText>
          {audiences.map((audience) => {
            const selected = values.privacyLevel === audience.value;
            // An anonymous prayer for friends only would reach nobody
            const disabled = audience.value === 'friends' && values.isAnonymous;
            return (
              <Pressable
                key={audience.value}
                onPress={() => change({ privacyLevel: audience.value })}
                disabled={disabled}
                accessibilityRole="radio"
                accessibilityLabel={`${audience.label}. ${audience.description}`}
                accessibilityState={{ checked: selected, disabled }}
                style={({ pressed }) => [
                  styles.option,
                  selected && styles.optionSelected,
                  pressed && styles.pressed,
                  disabled && styles.disabled,
                ]}
              >
                <Ionicons
                  name={audience.icon}
                  size={t.icon.lg}
                  color={selected ? t.color.primary : t.color.textSecondary}
                />
                <View style={styles.optionText}>
                  <AppText variant="bodyStrong">{audience.label}</AppText>
                  <AppText variant="label" color="textSecondary">
                    {disabled ? 'Not available for an anonymous prayer' : audience.description}
                  </AppText>
                </View>
                <Ionicons
                  name={selected ? 'radio-button-on' : 'radio-button-off'}
                  size={t.icon.lg}
                  color={selected ? t.color.primary : t.color.border}
                />
              </Pressable>
            );
          })}
        </View>

        <View style={[styles.section, styles.switchRow]}>
          <View style={styles.optionText}>
            <AppText variant="bodyStrong">Post anonymously</AppText>
            <AppText variant="label" color="textSecondary">
              {friendsOnly
                ? 'Not available for a prayer shared with friends only'
                : 'Your name and photo are not shown to anyone'}
            </AppText>
          </View>
          <Switch
            value={values.isAnonymous}
            onValueChange={(isAnonymous) => change({ isAnonymous })}
            disabled={friendsOnly}
            accessibilityLabel="Post anonymously"
            trackColor={{ false: t.color.border, true: t.color.primary }}
            thumbColor={t.color.card}
          />
        </View>

        <View style={styles.section}>
          <AppText variant="labelStrong">Photos (optional)</AppText>
          {values.images.length > 0 && (
            <View style={styles.photos}>
              {values.images.map((uri, index) => (
                <View key={uri}>
                  <Image
                    source={{ uri }}
                    accessibilityLabel={`Photo ${index + 1}`}
                    style={styles.photo}
                  />
                  <IconButton
                    icon="close-circle"
                    color="error"
                    accessibilityLabel={`Remove photo ${index + 1}`}
                    onPress={() =>
                      change({ images: values.images.filter((image) => image !== uri) })
                    }
                    style={styles.removePhoto}
                  />
                </View>
              ))}
            </View>
          )}
          <Button
            label={`Add a photo (${values.images.length} of ${MAX_PICTURES})`}
            variant="secondary"
            icon="camera-outline"
            fullWidth={false}
            loading={uploading}
            disabled={values.images.length >= MAX_PICTURES}
            onPress={addPhoto}
          />
          {!!photoError && <FieldError message={photoError} />}
        </View>

        <View style={styles.section}>
          <AppText variant="labelStrong">City (optional)</AppText>
          {values.city ? (
            <View style={styles.city}>
              <Ionicons name="location-outline" size={t.icon.md} color={t.color.textSecondary} />
              <AppText style={styles.optionText}>{values.city}</AppText>
              <IconButton
                icon="close"
                color="textSecondary"
                accessibilityLabel="Remove city"
                onPress={() => change({ city: null })}
              />
            </View>
          ) : (
            <Button
              label="Add my city"
              variant="secondary"
              icon="location-outline"
              fullWidth={false}
              loading={locating}
              onPress={addCity}
            />
          )}
          {locationError ? (
            <FieldError message={locationError} />
          ) : (
            <AppText variant="label" color="textSecondary">
              Only the city is shared, never your exact location.
            </AppText>
          )}
        </View>

        <View style={styles.section}>
          {!!submitError && <FieldError message={submitError} />}
          <Button label={submitLabel} loading={submitting} onPress={submit} />
          {children}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

/** An error for a control that is not a text field, in the same shape as Input's. */
const FieldError: React.FC<{ message: string }> = ({ message }) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);

  return (
    <View accessible accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.error}>
      <Ionicons name="alert-circle" size={t.icon.sm} color={t.color.error} />
      <AppText variant="label" color="error" style={styles.optionText}>
        {message}
      </AppText>
    </View>
  );
};

const PHOTO_SIZE = 96;

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: t.color.bg,
    },
    content: {
      padding: t.space[4],
    },
    section: {
      marginTop: t.space[6],
      gap: t.space[2],
    },
    chips: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: t.space[2],
    },
    chip: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: t.space[2],
      minHeight: t.minTouch,
      paddingHorizontal: t.space[3],
      borderRadius: t.radius.full,
      borderWidth: 1,
      borderColor: t.color.border,
      backgroundColor: t.color.card,
    },
    chipSelected: {
      borderColor: t.color.primary,
      backgroundColor: t.color.primarySoft,
    },
    option: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: t.space[3],
      minHeight: t.minTouch,
      padding: t.space[3],
      borderRadius: t.radius.sm,
      borderWidth: 1,
      borderColor: t.color.border,
      backgroundColor: t.color.card,
    },
    optionSelected: {
      borderColor: t.color.primary,
      backgroundColor: t.color.primarySoft,
    },
    optionText: {
      flex: 1,
    },
    switchRow: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: t.space[3],
    },
    photos: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: t.space[3],
    },
    photo: {
      width: PHOTO_SIZE,
      height: PHOTO_SIZE,
      borderRadius: t.radius.sm,
      backgroundColor: t.color.sunk,
    },
    removePhoto: {
      position: 'absolute',
      top: -t.space[2],
      right: -t.space[2],
      backgroundColor: t.color.card,
    },
    city: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: t.space[2],
      minHeight: t.minTouch,
      paddingLeft: t.space[3],
      borderRadius: t.radius.sm,
      backgroundColor: t.color.sunk,
    },
    error: {
      flexDirection: 'row',
      gap: t.space[1],
    },
    pressed: {
      opacity: 0.6,
    },
    disabled: {
      opacity: 0.45,
    },
  });

export default PrayerForm;
