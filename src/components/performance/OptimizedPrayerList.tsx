/**
 * The prayer feed list. It owns every state a feed can be in: first load
 * (skeletons), failed, empty, loading more, failed to load more, and the end.
 */
import React, { useCallback } from 'react';
import { ActivityIndicator, FlatList, Platform, RefreshControl, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText, Button, ErrorState, SkeletonCard } from '@/components/ui';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { Tokens } from '@/theme/tokens';
import { Prayer } from '@/types/database.types';

interface OptimizedPrayerListProps {
  prayers: Prayer[];
  renderPrayerCard: (prayer: Prayer) => React.ReactElement;
  /** A page is being fetched. */
  isLoading?: boolean;
  /** Set when the last fetch failed. */
  error?: string | null;
  /** Fetches the first page again, from the error state. */
  onRetry?: () => void;
  /** Shown when the feed loaded and has nothing in it. */
  ListEmptyComponent: React.ReactElement;
  hasMore?: boolean;
  onLoadMore?: () => void;
  onRefresh?: () => void;
  refreshing?: boolean;
  testID?: string;
}

const keyExtractor = (prayer: Prayer) => prayer.id;

export const OptimizedPrayerList: React.FC<OptimizedPrayerListProps> = ({
  prayers,
  renderPrayerCard,
  isLoading = false,
  error = null,
  onRetry,
  ListEmptyComponent,
  hasMore = false,
  onLoadMore,
  onRefresh,
  refreshing = false,
  testID = 'prayer-list',
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const isEmpty = prayers.length === 0;

  const renderItem = useCallback(
    ({ item }: { item: Prayer }) => renderPrayerCard(item),
    [renderPrayerCard]
  );

  // After a failure the next page waits for "Try again", so a broken
  // connection is not hammered while the end of the list is on screen
  const handleEndReached = () => {
    if (hasMore && !isLoading && !error) onLoadMore?.();
  };

  const empty = isLoading ? (
    <View testID="feed-skeleton" style={styles.skeletons}>
      <SkeletonCard />
      <SkeletonCard lines={2} />
      <SkeletonCard />
    </View>
  ) : error ? (
    <ErrorState
      title="Couldn't load prayers"
      message="Check your connection and try again."
      onRetry={onRetry}
    />
  ) : (
    ListEmptyComponent
  );

  const footer = isEmpty ? null : isLoading ? (
    <View
      accessible
      accessibilityRole="progressbar"
      accessibilityLabel="Loading more prayers"
      style={styles.footer}
    >
      <ActivityIndicator color={t.color.primary} />
    </View>
  ) : error ? (
    <View style={styles.footer}>
      <AppText variant="label" color="textSecondary" align="center">
        Couldn&apos;t load prayers. Check your connection.
      </AppText>
      <Button
        label="Try again"
        variant="ghost"
        fullWidth={false}
        onPress={() => (hasMore ? onLoadMore : onRetry)?.()}
        style={styles.retry}
      />
    </View>
  ) : hasMore ? null : (
    <View style={styles.footer}>
      <Ionicons name="checkmark-done" size={t.icon.md} color={t.color.textTertiary} />
      <AppText variant="label" color="textTertiary" align="center">
        You&apos;re all caught up
      </AppText>
    </View>
  );

  return (
    <FlatList
      testID={testID}
      data={prayers}
      renderItem={renderItem}
      keyExtractor={keyExtractor}
      ListEmptyComponent={empty}
      ListFooterComponent={footer ?? undefined}
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[t.color.primary]}
            tintColor={t.color.primary}
          />
        ) : undefined
      }
      onEndReached={handleEndReached}
      onEndReachedThreshold={0.5}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      removeClippedSubviews={Platform.OS === 'android'}
      initialNumToRender={6}
      maxToRenderPerBatch={5}
      windowSize={10}
    />
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    content: {
      flexGrow: 1,
      gap: t.space[3],
      padding: t.space[4],
    },
    skeletons: {
      gap: t.space[3],
    },
    footer: {
      alignItems: 'center',
      gap: t.space[2],
      paddingVertical: t.space[6],
    },
    retry: {
      alignSelf: 'center',
    },
  });

export default OptimizedPrayerList;
