import React, { useCallback, useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MainTabScreenProps } from '@/types/navigation.types';
import { Prayer } from '@/types/database.types';
import { FeedType } from '@/repositories/prayer.repository';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { useAuthStore } from '@/store/auth/authStore';
import { contentModerationService } from '@/services/api/contentModerationService';
import { useSharing } from '@/hooks/useSharing';
import PrayerCard, { isAnonymousPrayer } from '@/components/prayer/PrayerCard';
import { OptimizedPrayerList } from '@/components/performance/OptimizedPrayerList';
import OfflineStatusBanner from '@/components/offline/OfflineStatusBanner';
import { ActionSheet, EmptyState, SegmentedControl, SheetAction, useToast } from '@/components/ui';
import { useThemedStyles } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';

const FEEDS: { value: FeedType; label: string }[] = [
  { value: 'following', label: 'Following' },
  { value: 'discover', label: 'Discover' },
  { value: 'answered', label: 'Answered' },
];

/** Home: the prayer feed, as Following, Discover or Answered. */
const HomeScreen: React.FC<MainTabScreenProps<'Home'>> = ({ navigation }) => {
  const {
    prayers,
    isLoading,
    isRefreshing,
    hasMore,
    feedError,
    fetchPrayers,
    refreshPrayers,
    loadMorePrayers,
    interactWithPrayer,
    subscribeToRealtime,
    unsubscribeFromRealtime,
  } = usePrayerStore();
  const { profile } = useAuthStore();
  const { sharePrayer, isSharing } = useSharing();
  const { showToast } = useToast();
  const styles = useThemedStyles(makeStyles);

  const [feedType, setFeedType] = useState<FeedType>('following');
  // "PRAY:<id>" or "SAVE:<id>" while that request is running
  const [busy, setBusy] = useState<string[]>([]);
  // The prayer stays while the menu closes, so its actions do not vanish mid-animation
  const [menuPrayer, setMenuPrayer] = useState<Prayer | null>(null);
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    fetchPrayers(feedType);
    // Answered prayers are not pushed live; the list is fetched when opened
    if (feedType === 'answered') return undefined;

    subscribeToRealtime(feedType);
    return unsubscribeFromRealtime;
  }, [feedType, fetchPrayers, subscribeToRealtime, unsubscribeFromRealtime]);

  const interact = useCallback(
    async (prayer: Prayer, type: 'PRAY' | 'SAVE') => {
      const key = `${type}:${prayer.id}`;
      setBusy((current) => [...current, key]);
      try {
        // The store shows the change at once and takes it back if this fails
        await interactWithPrayer(prayer.id, type);
      } catch {
        showToast({
          tone: 'error',
          message:
            type === 'PRAY'
              ? "Couldn't record your prayer. Try again."
              : "Couldn't save this prayer. Try again.",
        });
      } finally {
        setBusy((current) => current.filter((item) => item !== key));
      }
    },
    [interactWithPrayer, showToast]
  );

  const openPrayer = useCallback(
    (prayer: Prayer) => navigation.navigate('PrayerDetails', { prayerId: prayer.id }),
    [navigation]
  );
  const pray = useCallback((prayer: Prayer) => interact(prayer, 'PRAY'), [interact]);
  const save = useCallback((prayer: Prayer) => interact(prayer, 'SAVE'), [interact]);
  const openMenu = useCallback((prayer: Prayer) => {
    setMenuPrayer(prayer);
    setMenuOpen(true);
  }, []);

  const share = useCallback(
    async (prayer: Prayer) => {
      const shared = await sharePrayer(prayer);
      // Recording a share toggles it, so a second share must not undo the first
      if (shared && !prayer.user_interactions?.isShared) {
        interactWithPrayer(prayer.id, 'SHARE').catch(() => undefined);
      }
    },
    [sharePrayer, interactWithPrayer]
  );

  const blockAuthor = async (prayer: Prayer) => {
    try {
      await contentModerationService.blockUser(prayer.user_id, 'User requested block');
      showToast({ tone: 'success', message: "Blocked. You won't see their prayers." });
      refreshPrayers(feedType);
    } catch {
      showToast({ tone: 'error', message: "Couldn't block this person. Try again." });
    }
  };

  const menuActions = (prayer: Prayer): SheetAction[] => {
    if (profile && prayer.user_id === profile.id) {
      return [
        {
          label: 'Edit prayer',
          icon: 'create-outline',
          onPress: () => navigation.navigate('EditPrayer', { prayerId: prayer.id }),
        },
      ];
    }

    const actions: SheetAction[] = [
      {
        label: 'Report prayer',
        icon: 'flag-outline',
        onPress: () => navigation.navigate('ReportContent', { type: 'prayer', id: prayer.id }),
      },
    ];
    // An anonymous prayer has no author to block, and must not reveal one
    if (!isAnonymousPrayer(prayer) && prayer.user_id) {
      actions.push({
        label: `Block ${prayer.user?.display_name || 'this person'}`,
        icon: 'ban-outline',
        destructive: true,
        onPress: () => blockAuthor(prayer),
      });
    }
    return actions;
  };

  const renderPrayerCard = useCallback(
    (prayer: Prayer) => (
      <PrayerCard
        prayer={prayer}
        onPress={openPrayer}
        onPrayPress={pray}
        onCommentPress={openPrayer}
        onSharePress={share}
        onSavePress={save}
        onMorePress={openMenu}
        isPraying={busy.includes(`PRAY:${prayer.id}`)}
        isSaving={busy.includes(`SAVE:${prayer.id}`)}
        isSharing={isSharing}
      />
    ),
    [openPrayer, pray, share, save, openMenu, busy, isSharing]
  );

  const empty =
    feedType === 'following' ? (
      <EmptyState
        icon="people-outline"
        title="Your feed is quiet"
        message="Prayers from the people you follow and your groups show up here."
        actionLabel="See Discover"
        onAction={() => setFeedType('discover')}
      />
    ) : feedType === 'discover' ? (
      <EmptyState
        icon="heart-outline"
        title="No prayers yet"
        message="Be the first to ask for prayer."
        actionLabel="Share a prayer"
        onAction={() => navigation.navigate('CreatePrayer', {})}
      />
    ) : (
      <EmptyState
        icon="sparkles-outline"
        iconColor="goldText"
        title="No answered prayers yet"
        message="When a prayer is marked answered, it is celebrated here."
      />
    );

  return (
    <View style={styles.screen}>
      <OfflineStatusBanner />
      <SegmentedControl
        options={FEEDS}
        value={feedType}
        onChange={setFeedType}
        accessibilityLabel="Feed"
        style={styles.feeds}
      />
      <OptimizedPrayerList
        prayers={prayers}
        renderPrayerCard={renderPrayerCard}
        isLoading={isLoading}
        error={feedError}
        onRetry={() => fetchPrayers(feedType)}
        ListEmptyComponent={empty}
        hasMore={hasMore}
        onLoadMore={() => loadMorePrayers(feedType)}
        onRefresh={() => refreshPrayers(feedType)}
        refreshing={isRefreshing}
        testID="home-prayer-list"
      />
      <ActionSheet
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        title="Prayer options"
        actions={menuPrayer ? menuActions(menuPrayer) : []}
      />
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: t.color.bg,
    },
    feeds: {
      marginHorizontal: t.space[4],
      marginTop: t.space[3],
    },
  });

export default HomeScreen;
