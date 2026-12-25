import React, { useState } from 'react';
import { ActivityIndicator, Image, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { ActionSheet, AppText, IconButton, useToast } from '@/components/ui';
import { imageUploadService, ImageUploadResult } from '@/services/api/imageUploadService';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

interface ImagePickerProps {
  onImageSelected: (result: ImageUploadResult) => void;
  onImageRemoved?: () => void;
  currentImageUrl?: string;
  type: 'profile' | 'group' | 'prayer' | 'comment';
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

const SIZE = 120;

export default function ImagePicker({
  onImageSelected,
  onImageRemoved,
  currentImageUrl,
  type,
  disabled = false,
  style,
}: ImagePickerProps) {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const { showToast } = useToast();
  const [uploading, setUploading] = useState(false);
  const [sheet, setSheet] = useState<'source' | 'remove' | null>(null);

  const handleImagePicker = async (source: 'camera' | 'library') => {
    if (disabled || uploading) return;

    try {
      setUploading(true);

      let result;
      if (source === 'camera') {
        result = await imageUploadService.pickImageFromCamera(
          imageUploadService.getImagePickerOptions(type)
        );
      } else {
        result = await imageUploadService.pickImageFromLibrary(
          imageUploadService.getImagePickerOptions(type)
        );
      }

      if (!result.canceled && result.assets && result.assets[0]) {
        const asset = result.assets[0];

        // Upload the image
        let uploadResult: ImageUploadResult;
        switch (type) {
          case 'profile':
            uploadResult = await imageUploadService.uploadProfilePicture(asset.uri);
            break;
          case 'group':
            uploadResult = await imageUploadService.uploadGroupAvatar(asset.uri, 'temp');
            break;
          case 'prayer':
            uploadResult = await imageUploadService.uploadPrayerImage(asset.uri, 'temp');
            break;
          case 'comment':
            uploadResult = await imageUploadService.uploadCommentImage(asset.uri, 'temp');
            break;
          default:
            throw new Error('Invalid image type');
        }

        onImageSelected(uploadResult);
      }
    } catch (error) {
      console.error('Error picking image:', error);
      showToast({ tone: 'error', message: 'We could not add that image. Please try again.' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <View style={[styles.container, style]}>
      {currentImageUrl ? (
        <View>
          <Image
            source={{ uri: currentImageUrl }}
            style={styles.image}
            accessibilityRole="image"
            accessibilityLabel="Selected image"
          />
          {!disabled && (
            <IconButton
              icon="close"
              accessibilityLabel="Remove image"
              onPress={() => setSheet('remove')}
              disabled={uploading}
              style={styles.removeButton}
            />
          )}
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Add image"
          accessibilityState={{ disabled: disabled || uploading, busy: uploading }}
          onPress={() => setSheet('source')}
          disabled={disabled || uploading}
          style={({ pressed }) => [
            styles.placeholder,
            pressed && styles.pressed,
            disabled && styles.disabled,
          ]}
        >
          {uploading ? (
            <ActivityIndicator size="large" color={t.color.primary} />
          ) : (
            <>
              <Ionicons name="camera-outline" size={t.icon.xl} color={t.color.primary} />
              <AppText variant="labelStrong" color="primary" style={styles.placeholderText}>
                Add image
              </AppText>
            </>
          )}
        </Pressable>
      )}

      <ActionSheet
        visible={sheet === 'source'}
        onClose={() => setSheet(null)}
        title="Add an image"
        actions={[
          { label: 'Take a photo', icon: 'camera-outline', onPress: () => handleImagePicker('camera') },
          {
            label: 'Choose from library',
            icon: 'images-outline',
            onPress: () => handleImagePicker('library'),
          },
        ]}
      />
      <ActionSheet
        visible={sheet === 'remove'}
        onClose={() => setSheet(null)}
        title="Remove this image?"
        actions={[
          {
            label: 'Remove',
            icon: 'trash-outline',
            destructive: true,
            onPress: () => onImageRemoved?.(),
          },
        ]}
      />
    </View>
  );
}

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    container: {
      alignItems: 'center',
    },
    image: {
      width: SIZE,
      height: SIZE,
      borderRadius: t.radius.full,
      backgroundColor: t.color.sunk,
    },
    removeButton: {
      position: 'absolute',
      top: -t.space[2],
      right: -t.space[2],
      backgroundColor: t.color.card,
      borderWidth: 1,
      borderColor: t.color.border,
    },
    placeholder: {
      width: SIZE,
      height: SIZE,
      borderRadius: t.radius.full,
      backgroundColor: t.color.card,
      justifyContent: 'center',
      alignItems: 'center',
      borderWidth: 2,
      borderColor: t.color.border,
      borderStyle: 'dashed',
    },
    pressed: {
      backgroundColor: t.color.sunk,
    },
    disabled: {
      opacity: 0.45,
    },
    placeholderText: {
      marginTop: t.space[1],
    },
  });
