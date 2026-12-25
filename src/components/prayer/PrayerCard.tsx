import React, { useEffect, useRef } from 'react';
import { Animated, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { formatDistanceToNow } from 'date-fns';
import { AppText, Avatar, IconButton } from '@/components/ui';
import { PRAYER_CATEGORIES } from '@/constants/prayerCategories';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { transition } from '@/theme/motion';
import { Tokens } from '@/theme/tokens';
import { Prayer } from '@/types/database.types';

export interface PrayerCardProps {
  prayer: Prayer;
  /** Opens the prayer. Leave out on the prayer's own screen. */
  onPress?: (prayer: Prayer) => void;
  onPrayPress: (prayer: Prayer) => void;
  onCommentPress: (prayer: Prayer) => void;
  onSharePress: (prayer: Prayer) => void;
  onSavePress?: (prayer: Prayer) => void;
  /** Shows the "More options" button. */
  onMorePress?: (prayer: Prayer) => void;
  /** Shows the whole prayer and its pictures instead of the first lines. */
  expanded?: boolean;
  isPraying?: boolean;
  isSharing?: boolean;
  isSaving?: boolean;
}

const AUDIENCE: Record<
  Exclude<Prayer['privacy_level'], 'public'>,
  { label: string; icon: keyof typeof Ionicons.glyphMap }
> = {
  friends: { label: 'Friends', icon: 'people-outline' },
  groups: { label: 'Group', icon: 'people-circle-outline' },
  private: { label: 'Only me', icon: 'lock-closed-outline' },
};

/**
 * Anything not explicitly public by name is treated as anonymous, so a row
 * that arrives without the flag never shows its author.
 */
export const isAnonymousPrayer = (prayer: Prayer): boolean => prayer.is_anonymous !== false;

/** The name to show for a prayer's author. Never a real name for an anonymous prayer. */
export const prayerAuthorName = (prayer: Prayer): string =>
  isAnonymousPrayer(prayer) ? 'Anonymous' : prayer.user?.display_name || 'Someone';

const tagLabel = (tag: string): string =>
  PRAYER_CATEGORIES.find((category) => category.id === tag)?.name ?? `#${tag}`;

/**
 * A prayer: who asked, the words in serif, and the three things you can do
 * with it. An answered prayer carries a gold band.
 */
const PrayerCard: React.FC<PrayerCardProps> = ({
  prayer,
  onPress,
  onPrayPress,
  onCommentPress,
  onSharePress,
  onSavePress,
  onMorePress,
  expanded = false,
  isPraying = false,
  isSharing = false,
  isSaving = false,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const reduceMotion = useReducedMotion();

  const anonymous = isAnonymousPrayer(prayer);
  const authorName = prayerAuthorName(prayer);
  const timeAgo = formatDistanceToNow(new Date(prayer.created_at), { addSuffix: true });
  const audience = prayer.privacy_level === 'public' ? null : AUDIENCE[prayer.privacy_level];
  const city = prayer.location_granularity !== 'hidden' ? prayer.location_city : undefined;
  const isAnswered = prayer.status === 'answered';
  const isPrayed = prayer.user_interactions?.isPrayed ?? prayer.user_interaction?.type === 'PRAY';
  const isSaved = prayer.user_interactions?.isSaved ?? false;
  const prayCount = prayer.pray_count ?? 0;
  const commentCount = prayer.comment_count ?? 0;
  const pictures = expanded ? prayer.images ?? [] : [];
  const headerButtons = (onSavePress ? 1 : 0) + (onMorePress ? 1 : 0);

  // The heart swells once when you pray
  const heartScale = useRef(new Animated.Value(1)).current;
  const wasPrayed = useRef(isPrayed);
  useEffect(() => {
    const justPrayed = isPrayed && !wasPrayed.current;
    wasPrayed.current = isPrayed;
    if (!justPrayed || reduceMotion) return undefined;

    const swell = Animated.sequence([
      transition(heartScale, 1.3, t.motion.fast, false),
      transition(heartScale, 1, t.motion.base, false, t.motion.easing.exit),
    ]);
    swell.start();
    return () => swell.stop();
  }, [isPrayed, reduceMotion, heartScale, t]);

  const handlePray = () => {
    // Haptics are missing on some devices and on web; praying must still work
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    onPrayPress(prayer);
  };

  const body = (
    <>
      <View style={[styles.header, { paddingRight: headerButtons * t.minTouch }]}>
        <Avatar
          uri={anonymous ? null : prayer.user?.avatar_url}
          name={anonymous ? null : prayer.user?.display_name}
        />
        <View style={styles.headerText}>
          <AppText variant="labelStrong" numberOfLines={1}>
            {authorName}
          </AppText>
          <View style={styles.meta}>
            <AppText variant="caption" color="textTertiary">
              {timeAgo}
            </AppText>
            {!!city && (
              <View style={styles.metaItem}>
                <Ionicons name="location-outline" size={t.icon.sm} color={t.color.textTertiary} />
                <AppText variant="caption" color="textTertiary" numberOfLines={1}>
                  {city}
                </AppText>
              </View>
            )}
            {audience && (
              <View style={styles.metaItem}>
                <Ionicons name={audience.icon} size={t.icon.sm} color={t.color.textTertiary} />
                <AppText variant="caption" color="textTertiary">
                  {audience.label}
                </AppText>
              </View>
            )}
          </View>
        </View>
      </View>

      <AppText variant="prayer" numberOfLines={expanded ? undefined : 6} style={styles.text}>
        {prayer.text}
      </AppText>

      {!!prayer.tags?.length && (
        <View style={styles.tags}>
          {prayer.tags.slice(0, 3).map((tag) => (
            <View key={tag} style={styles.tag}>
              <AppText variant="captionStrong" color="primary">
                {tagLabel(tag)}
              </AppText>
            </View>
          ))}
        </View>
      )}
    </>
  );

  return (
    <View style={[styles.card, isAnswered && styles.cardAnswered]}>
      {isAnswered && (
        <View style={styles.answeredBand} testID="answered-mark">
          <Ionicons name="checkmark-circle" size={t.icon.md} color={t.color.goldText} />
          <AppText variant="labelStrong" color="goldText">
            Answered prayer
          </AppText>
        </View>
      )}

      <View>
        {onPress ? (
          <Pressable
            onPress={() => onPress(prayer)}
            accessibilityRole="button"
            accessibilityLabel={`Prayer by ${authorName}, ${timeAgo}. ${prayer.text}`}
            accessibilityHint="Opens the prayer and its comments"
            style={({ pressed }) => [styles.body, pressed && styles.pressed]}
          >
            {body}
          </Pressable>
        ) : (
          <View style={styles.body}>{body}</View>
        )}

        {/* Beside the body, not inside it: a button inside a button has no name of its own */}
        {headerButtons > 0 && (
          <View style={styles.headerButtons}>
            {onSavePress && (
              <IconButton
                icon={isSaved ? 'bookmark' : 'bookmark-outline'}
                color={isSaved ? 'primary' : 'textSecondary'}
                accessibilityLabel={isSaved ? 'Remove from saved prayers' : 'Save prayer'}
                accessibilityState={{ selected: isSaved }}
                disabled={isSaving}
                onPress={() => onSavePress(prayer)}
              />
            )}
            {onMorePress && (
              <IconButton
                icon="ellipsis-horizontal"
                color="textSecondary"
                accessibilityLabel="More options"
                onPress={() => onMorePress(prayer)}
              />
            )}
          </View>
        )}
      </View>

      {pictures.length > 0 && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.pictures}
        >
          {pictures.map((uri, index) => (
            <Image
              key={uri}
              source={{ uri }}
              accessibilityLabel={`Photo ${index + 1} of ${pictures.length}`}
              style={styles.picture}
            />
          ))}
        </ScrollView>
      )}

      <View style={styles.actions}>
        <Pressable
          onPress={handlePray}
          disabled={isPraying}
          accessibilityRole="button"
          accessibilityLabel={isPrayed ? 'You prayed for this' : 'Pray for this'}
          accessibilityHint={isPrayed ? 'Removes your prayer' : 'Lets them know you prayed'}
          accessibilityValue={{ text: `${prayCount} prayed` }}
          accessibilityState={{ selected: isPrayed, disabled: isPraying }}
          style={({ pressed }) => [
            styles.action,
            styles.pray,
            isPrayed && styles.prayed,
            pressed && styles.pressedAction,
          ]}
        >
          <Animated.View style={{ transform: [{ scale: heartScale }] }}>
            <Ionicons
              name={isPrayed ? 'heart' : 'heart-outline'}
              size={t.icon.md}
              color={t.color.primary}
            />
          </Animated.View>
          <AppText variant="labelStrong" color="primary">
            {isPrayed ? 'Prayed' : 'Pray'}
          </AppText>
          {prayCount > 0 && (
            <AppText variant="labelStrong" color="primary" testID="pray-count">
              {prayCount}
            </AppText>
          )}
        </Pressable>

        <Pressable
          onPress={() => onCommentPress(prayer)}
          accessibilityRole="button"
          accessibilityLabel={`Comment on prayer${commentCount ? `, ${commentCount} comments` : ''}`}
          style={({ pressed }) => [styles.action, pressed && styles.pressedAction]}
        >
          <Ionicons name="chatbubble-outline" size={t.icon.md} color={t.color.textSecondary} />
          <AppText variant="label" color="textSecondary">
            {commentCount > 0 ? commentCount : 'Comment'}
          </AppText>
        </Pressable>

        <Pressable
          onPress={() => onSharePress(prayer)}
          disabled={isSharing}
          accessibilityRole="button"
          accessibilityLabel="Share prayer"
          accessibilityState={{ disabled: isSharing }}
          style={({ pressed }) => [
            styles.action,
            pressed && styles.pressedAction,
            isSharing && styles.disabled,
          ]}
        >
          <Ionicons name="share-outline" size={t.icon.md} color={t.color.textSecondary} />
          <AppText variant="label" color="textSecondary">
            Share
          </AppText>
        </Pressable>
      </View>
    </View>
  );
};

const PICTURE_SIZE = 200;

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    card: {
      backgroundColor: t.color.card,
      borderRadius: t.radius.md,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.color.divider,
      overflow: 'hidden',
      ...t.shadow.card,
    },
    cardAnswered: {
      borderWidth: 1,
      borderColor: t.color.gold,
    },
    answeredBand: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: t.space[2],
      backgroundColor: t.color.goldSoft,
      paddingHorizontal: t.space[4],
      paddingVertical: t.space[2],
    },
    body: {
      padding: t.space[4],
      paddingBottom: t.space[3],
    },
    pressed: {
      backgroundColor: t.color.sunk,
    },
    header: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    headerText: {
      flex: 1,
      marginLeft: t.space[3],
    },
    headerButtons: {
      position: 'absolute',
      top: t.space[3],
      right: t.space[2],
      flexDirection: 'row',
    },
    meta: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      alignItems: 'center',
      columnGap: t.space[3],
      marginTop: t.space[0.5],
    },
    metaItem: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: t.space[1],
      flexShrink: 1,
    },
    text: {
      marginTop: t.space[3],
    },
    tags: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: t.space[2],
      marginTop: t.space[3],
    },
    tag: {
      backgroundColor: t.color.primarySoft,
      borderRadius: t.radius.full,
      paddingHorizontal: t.space[3],
      paddingVertical: t.space[1],
    },
    pictures: {
      gap: t.space[2],
      paddingHorizontal: t.space[4],
      paddingBottom: t.space[3],
    },
    picture: {
      width: PICTURE_SIZE,
      height: PICTURE_SIZE,
      borderRadius: t.radius.sm,
      backgroundColor: t.color.sunk,
    },
    actions: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.color.divider,
      paddingHorizontal: t.space[2],
      paddingVertical: t.space[2],
    },
    action: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: t.space[2],
      minHeight: t.minTouch,
      minWidth: t.minTouch,
      borderRadius: t.radius.full,
      paddingHorizontal: t.space[3],
    },
    pray: {
      paddingHorizontal: t.space[4],
      borderWidth: 1,
      borderColor: t.color.primary,
    },
    prayed: {
      backgroundColor: t.color.primarySoft,
      borderColor: t.color.primarySoft,
    },
    pressedAction: {
      opacity: 0.6,
    },
    disabled: {
      opacity: 0.45,
    },
  });

export default React.memo(PrayerCard);
