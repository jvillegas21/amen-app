/**
 * Offline Status Banner - Shows offline status and sync information
 */

import React from 'react';
import { ActivityIndicator, StyleSheet, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { AppText, IconButton } from '@/components/ui';
import { useOfflineSync } from '@/hooks/useOfflineSync';
import { useThemedStyles, useTokens } from '@/theme/ThemeContext';
import { ColorRole } from '@/theme/palette';
import { Tokens } from '@/theme/tokens';

interface OfflineStatusBannerProps {
  onSyncPress?: () => void;
  onClearPress?: () => void;
}

interface Status {
  text: string;
  icon: keyof typeof Ionicons.glyphMap;
  color: ColorRole;
}

const OfflineStatusBanner: React.FC<OfflineStatusBannerProps> = ({
  onSyncPress,
  onClearPress,
}) => {
  const t = useTokens();
  const styles = useThemedStyles(makeStyles);
  const {
    isOnline,
    isConnected,
    isSyncing,
    offlineData,
    syncError,
    syncNow,
    clearOfflineData,
    hasOfflineData,
    needsSync,
  } = useOfflineSync();

  // Don't show banner if online and no offline data
  if (isOnline && isConnected && !hasOfflineData) {
    return null;
  }

  const offline = !isOnline || !isConnected;

  const getStatus = (): Status => {
    if (syncError) return { text: 'Sync failed', icon: 'alert-circle', color: 'error' };
    if (isSyncing) return { text: 'Syncing...', icon: 'sync', color: 'primary' };
    if (offline) return { text: "You're offline", icon: 'cloud-offline', color: 'warning' };
    if (needsSync) return { text: 'Sync pending', icon: 'cloud-upload', color: 'warning' };
    return { text: 'All synced', icon: 'cloud-done', color: 'success' };
  };

  const status = getStatus();

  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      <Ionicons name={status.icon} size={t.icon.md} color={t.color[status.color]} />
      <AppText variant="labelStrong" style={styles.statusText}>
        {status.text}
      </AppText>

      {hasOfflineData && (
        <AppText variant="caption" color="textSecondary" style={styles.dataCount}>
          {offlineData.queuedActionsCount} pending
        </AppText>
      )}

      {isSyncing ? (
        <ActivityIndicator size="small" color={t.color.primary} style={styles.spinner} />
      ) : (
        <IconButton
          icon="refresh"
          accessibilityLabel="Sync now"
          onPress={onSyncPress ?? syncNow}
          disabled={!needsSync && !offline}
        />
      )}

      {hasOfflineData && !isSyncing && (
        <IconButton
          icon="trash-outline"
          accessibilityLabel="Clear offline data"
          onPress={onClearPress ?? clearOfflineData}
        />
      )}
    </View>
  );
};

const makeStyles = (t: Tokens) =>
  StyleSheet.create({
    container: {
      flexDirection: 'row',
      alignItems: 'center',
      minHeight: t.minTouch,
      paddingLeft: t.space[4],
      paddingRight: t.space[1],
      backgroundColor: t.color.sunk,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: t.color.divider,
    },
    statusText: {
      flex: 1,
      marginLeft: t.space[2],
    },
    dataCount: {
      marginRight: t.space[1],
    },
    spinner: {
      width: t.minTouch,
    },
  });

export default OfflineStatusBanner;
