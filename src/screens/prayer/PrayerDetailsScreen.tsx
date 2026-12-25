import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  RefreshControl,
  ScrollView,
  Share,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRoute, useNavigation, CommonActions } from '@react-navigation/native';
import { formatDistanceToNow } from 'date-fns';
import { useAuthStore } from '@/store/auth/authStore';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { MainStackScreenProps } from '@/types/navigation.types';
import { prayerService } from '@/services/api/prayerService';
import { commentService } from '@/services/api/commentService';
import { Comment, Prayer } from '@/types/database.types';
import { useSharing } from '@/hooks/useSharing';
import PrayerCard, { isAnonymousPrayer } from '@/components/prayer/PrayerCard';
import AnsweredCelebration from '@/components/prayer/AnsweredCelebration';
import MarkAnsweredSheet from '@/components/prayer/MarkAnsweredSheet';
import {
  ActionSheet,
  AppText,
  Avatar,
  Button,
  ErrorState,
  IconButton,
  Input,
  LoadingState,
  useToast,
} from '@/components/ui';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

type PrayerDetailsScreenProps = MainStackScreenProps<'PrayerDetails'>;

/** A prayer with its comments. Its owner can mark it answered from here. */
export default function PrayerDetailsScreen() {
  const route = useRoute<PrayerDetailsScreenProps['route']>();
  const navigation = useNavigation<PrayerDetailsScreenProps['navigation']>();
  const { prayerId } = route.params;
  const { profile } = useAuthStore();
  const {
    interactWithPrayer,
    markPrayerAnswered,
    updatePrayerFromRealtime,
    prayers,
    deletingPrayerIds,
  } = usePrayerStore();
  const { sharePrayer, isSharing } = useSharing();
  const { showToast } = useToast();
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const insets = useSafeAreaInsets();

  // The feed's copy is the one that changes when you pray or mark it answered.
  // A prayer opened from outside the feed is fetched and kept here instead.
  const storePrayer = prayers.find((item) => item.id === prayerId) ?? null;
  const [fetched, setFetched] = useState<Prayer | null>(null);
  const prayer = storePrayer ?? fetched;
  const isDeleting = deletingPrayerIds.has(prayerId);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [wasDeleted, setWasDeleted] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentsFailed, setCommentsFailed] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [commentError, setCommentError] = useState<string | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [busy, setBusy] = useState<'PRAY' | 'SAVE' | null>(null);
  const [reminderOpen, setReminderOpen] = useState(false);
  const [answerSheetOpen, setAnswerSheetOpen] = useState(false);
  const [celebrating, setCelebrating] = useState(false);

  const scrollViewRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const commentInputRef = useRef<React.ComponentRef<typeof TextInput>>(null);
  // Set when the answer was saved, read once the sheet has closed
  const answered = useRef<{ testimonyFailed: boolean } | null>(null);
  // The latest values, for callbacks that outlive a render
  const latest = useRef({ storePrayer, updatePrayerFromRealtime });
  latest.current = { storePrayer, updatePrayerFromRealtime };

  const isOwner = !!prayer && !!profile && prayer.user_id === profile.id;
  const canMarkAnswered = isOwner && prayer.status !== 'answered';

  const addComment = (comment: Comment) =>
    // The author's own comment also arrives over the live subscription
    setComments((current) =>
      current.some((item) => item.id === comment.id) ? current : [...current, comment]
    );

  const load = useCallback(async () => {
    const [prayerResult, commentsResult] = await Promise.allSettled([
      prayerService.getPrayer(prayerId),
      commentService.getPrayerComments(prayerId),
    ]);

    // Someone else's anonymous prayer cannot be read directly, only through
    // the feed, so a failure here is not an error while the feed has it
    if (prayerResult.status === 'fulfilled' && prayerResult.value) {
      if (latest.current.storePrayer) latest.current.updatePrayerFromRealtime(prayerResult.value);
      else setFetched(prayerResult.value);
    }

    if (commentsResult.status === 'fulfilled') {
      setComments(commentsResult.value ?? []);
      setCommentsFailed(false);
    } else {
      setCommentsFailed(true);
    }
    setLoading(false);
  }, [prayerId]);

  useEffect(() => {
    load();

    const commentSubscription = commentService.subscribeToComments(prayerId, addComment);
    const interactionSubscription = prayerService.subscribeToPrayerInteractions(
      prayerId,
      (counts: { prayers: number }) => {
        const current = latest.current.storePrayer;
        if (current) {
          latest.current.updatePrayerFromRealtime({ ...current, pray_count: counts.prayers });
        }
      }
    );

    return () => {
      commentService.unsubscribeFromComments(commentSubscription);
      prayerService.unsubscribeFromPrayerInteractions(interactionSubscription);
    };
  }, [prayerId, load]);

  // A prayer that was on screen and is gone was deleted. One that never
  // loaded keeps the "Prayer not found" state.
  const hadPrayerRef = useRef(false);
  useEffect(() => {
    if (prayer) {
      hadPrayerRef.current = true;
    } else if (hadPrayerRef.current && !loading && !isDeleting) {
      setWasDeleted(true);
    }
  }, [prayer, loading, isDeleting]);

  // Keep the feed's comment count in step with what is on screen
  const commentCount = Math.max(prayer?.comment_count ?? 0, comments.length);
  useEffect(() => {
    if (storePrayer && (storePrayer.comment_count ?? 0) < comments.length) {
      updatePrayerFromRealtime({ ...storePrayer, comment_count: comments.length });
    }
  }, [storePrayer, comments.length, updatePrayerFromRealtime]);

  useLayoutEffect(() => {
    navigation.setOptions({
      title: 'Prayer',
      headerRight: () => (
        <View style={styles.headerButtons}>
          {isOwner && (
            <IconButton
              icon="create-outline"
              accessibilityLabel="Edit prayer"
              onPress={() => navigation.navigate('EditPrayer', { prayerId })}
            />
          )}
          <IconButton
            icon="notifications-outline"
            accessibilityLabel="Remind me to pray"
            onPress={() => setReminderOpen(true)}
          />
        </View>
      ),
    });
  }, [navigation, isOwner, prayerId, styles]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  const interact = async (type: 'PRAY' | 'SAVE') => {
    if (busy) return;
    setBusy(type);
    try {
      // The store shows the change at once and takes it back if this fails
      await interactWithPrayer(prayerId, type);
      if (!storePrayer) await load();
    } catch {
      showToast({
        tone: 'error',
        message:
          type === 'PRAY'
            ? "Couldn't record your prayer. Try again."
            : "Couldn't save this prayer. Try again.",
      });
    } finally {
      setBusy(null);
    }
  };

  const handleShare = async (shared: Prayer) => {
    // Recording a share toggles it, so a second share must not undo the first
    if ((await sharePrayer(shared)) && !shared.user_interactions?.isShared) {
      interactWithPrayer(prayerId, 'SHARE').catch(() => undefined);
    }
  };

  /** From the celebration: the news that it was answered, not the request. */
  const handleSharePraise = async (answeredPrayer: Prayer) => {
    await Share.share({
      message: `Praise God, my prayer was answered!\n\n"${answeredPrayer.text}"\n\nShared from Amen.`,
    });
  };

  const handleSubmitComment = async () => {
    const text = newComment.trim();
    if (!text || submittingComment) return;

    setSubmittingComment(true);
    setCommentError(null);
    try {
      addComment(await commentService.createComment({ prayer_id: prayerId, text }));
      setNewComment('');
      scrollViewRef.current?.scrollToEnd({ animated: true });
    } catch (error) {
      console.error('Error submitting comment:', error);
      // 42501: the database refused it, for example a comment by the author
      // of an anonymous prayer. Trying again would not help.
      setCommentError(
        (error as { code?: string } | null)?.code === '42501'
          ? "You can't comment on this prayer."
          : "Couldn't post your comment. Try again."
      );
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleSetReminder = async () => {
    const reminderTime = new Date();
    reminderTime.setHours(reminderTime.getHours() + 1);
    try {
      await prayerService.createPrayerReminder(prayerId, reminderTime);
      showToast({ tone: 'success', message: 'Reminder set for 1 hour from now' });
    } catch (error) {
      console.error('Error creating reminder:', error);
      showToast({ tone: 'error', message: "Couldn't set the reminder. Try again." });
    }
  };

  /** Rejects when the answer was not saved; the sheet then says so and stays open. */
  const handleMarkAnswered = async (testimony: string) => {
    const result = await markPrayerAnswered(prayerId, testimony || undefined);
    if (!storePrayer) await load();
    if (result.testimony) addComment(result.testimony);

    answered.current = { testimonyFailed: result.testimonyFailed };
    setAnswerSheetOpen(false);
  };

  const handleCelebrationDone = () => {
    setCelebrating(false);
    if (answered.current?.testimonyFailed) {
      showToast({
        tone: 'error',
        message: "Your testimony wasn't posted. You can add it as a comment.",
      });
    }
    answered.current = null;
  };

  if (loading) {
    return <LoadingState label="Loading prayer..." style={styles.screen} />;
  }

  if (isDeleting) {
    return <LoadingState label="Deleting prayer..." style={styles.screen} />;
  }

  if (!prayer) {
    // Deleted from under this screen: navigation is already leaving
    if (wasDeleted) return null;

    return (
      <ErrorState
        title="Prayer not found"
        message="It may have been removed, or you may not be able to see it."
        retryLabel="Go Back"
        onRetry={() =>
          navigation.dispatch(
            CommonActions.reset({ index: 0, routes: [{ name: 'Main', params: { screen: 'Home' } }] })
          )
        }
        style={styles.screen}
      />
    );
  }

  const anonymous = isAnonymousPrayer(prayer);
  // The owner's name on a comment would undo the anonymity of the prayer
  const ownAnonymous = isOwner && anonymous;

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      // The navigation header sits above this view
      keyboardVerticalOffset={insets.top + t.minTouch}
    >
      <ScrollView
        ref={scrollViewRef}
        style={styles.screen}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            colors={[t.color.primary]}
            tintColor={t.color.primary}
          />
        }
      >
        <PrayerCard
          prayer={{ ...prayer, comment_count: commentCount }}
          expanded
          onPrayPress={() => interact('PRAY')}
          onCommentPress={() => {
            // There is no comment field for the owner of an anonymous prayer
            if (ownAnonymous) {
              showToast({
                message:
                  "You can't comment on your own anonymous prayer. A comment would show your name.",
              });
            } else {
              commentInputRef.current?.focus();
            }
          }}
          onSharePress={handleShare}
          onSavePress={() => interact('SAVE')}
          isPraying={busy === 'PRAY'}
          isSaving={busy === 'SAVE'}
          isSharing={isSharing}
        />

        {canMarkAnswered && (
          <Button
            label="Mark as answered"
            variant="gold"
            icon="checkmark-circle"
            accessibilityHint="Tells everyone who prayed that this prayer was answered"
            onPress={() => setAnswerSheetOpen(true)}
          />
        )}

        <View style={styles.comments}>
          <AppText variant="title3" accessibilityRole="header">
            Comments
          </AppText>

          {commentsFailed ? (
            <View style={styles.commentsFailed}>
              <AppText color="textSecondary">Couldn&apos;t load the comments.</AppText>
              <Button label="Try again" variant="ghost" fullWidth={false} onPress={handleRefresh} />
            </View>
          ) : comments.length === 0 ? (
            <AppText color="textSecondary">
              No comments yet. A few words of encouragement go a long way.
            </AppText>
          ) : (
            comments.map((comment) => {
              // A comment by the author of an anonymous prayer would name them
              const masked = anonymous && !!prayer.user_id && comment.user_id === prayer.user_id;
              return (
                <View key={comment.id} style={styles.comment}>
                  <Avatar
                    uri={masked ? null : comment.user?.avatar_url}
                    name={masked ? null : comment.user?.display_name}
                    size={32}
                  />
                  <View style={styles.commentBody}>
                    <View style={styles.commentHeader}>
                      <AppText variant="labelStrong" numberOfLines={1} style={styles.commentAuthor}>
                        {masked ? 'Anonymous' : comment.user?.display_name || 'Someone'}
                      </AppText>
                      <AppText variant="caption" color="textTertiary">
                        {formatDistanceToNow(new Date(comment.created_at), { addSuffix: true })}
                      </AppText>
                    </View>
                    <AppText>{comment.text}</AppText>
                  </View>
                </View>
              );
            })
          )}
        </View>
      </ScrollView>

      <View style={[styles.composer, { paddingBottom: insets.bottom + t.space[3] }]}>
        {ownAnonymous ? (
          <AppText variant="label" color="textSecondary" style={styles.composerInput}>
            You can&apos;t comment on your own anonymous prayer. A comment would show your name.
          </AppText>
        ) : (
          <>
            <Input
              ref={commentInputRef}
              label="Add a comment"
              value={newComment}
              onChangeText={(text) => {
                setNewComment(text);
                if (commentError) setCommentError(null);
              }}
              placeholder="Write an encouragement"
              maxLength={500}
              returnKeyType="send"
              onSubmitEditing={handleSubmitComment}
              error={commentError}
              containerStyle={styles.composerInput}
            />
            <IconButton
              icon="send"
              filled
              accessibilityLabel="Post comment"
              disabled={!newComment.trim() || submittingComment}
              onPress={handleSubmitComment}
              style={styles.send}
            />
          </>
        )}
      </View>

      <ActionSheet
        visible={reminderOpen}
        onClose={() => setReminderOpen(false)}
        title="Remind me to pray"
        actions={[{ label: 'In 1 hour', icon: 'time-outline', onPress: handleSetReminder }]}
      />
      <MarkAnsweredSheet
        visible={answerSheetOpen}
        onClose={() => setAnswerSheetOpen(false)}
        // One sheet at a time: the celebration opens when this one has gone
        onClosed={() => setCelebrating(!!answered.current)}
        onConfirm={handleMarkAnswered}
        anonymous={anonymous}
      />
      <AnsweredCelebration
        visible={celebrating}
        prayCount={prayer.pray_count ?? 0}
        onShare={() => handleSharePraise(prayer)}
        onDone={handleCelebrationDone}
      />
    </KeyboardAvoidingView>
  );
}

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: t.color.bg,
    },
    headerButtons: {
      flexDirection: 'row',
      marginRight: t.space[2],
    },
    content: {
      padding: t.space[4],
      gap: t.space[4],
    },
    comments: {
      gap: t.space[4],
      marginTop: t.space[2],
    },
    commentsFailed: {
      alignItems: 'flex-start',
    },
    comment: {
      flexDirection: 'row',
      gap: t.space[3],
    },
    commentBody: {
      flex: 1,
      backgroundColor: t.color.card,
      borderRadius: t.radius.sm,
      borderWidth: StyleSheet.hairlineWidth,
      borderColor: t.color.divider,
      padding: t.space[3],
    },
    commentHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: t.space[2],
      marginBottom: t.space[1],
    },
    commentAuthor: {
      flexShrink: 1,
    },
    composer: {
      flexDirection: 'row',
      alignItems: 'flex-start',
      gap: t.space[2],
      backgroundColor: t.color.card,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: t.color.divider,
      paddingHorizontal: t.space[4],
      paddingTop: t.space[3],
    },
    composerInput: {
      flex: 1,
    },
    // Lines the button up with the field, under the label
    send: {
      marginTop: (t.type.labelStrong.lineHeight ?? 0) + t.space[2] + t.space[0.5],
    },
  });
