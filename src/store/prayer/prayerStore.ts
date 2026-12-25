import { create } from 'zustand';
import { Comment, Prayer, UpdatePrayerRequest } from '@/types/database.types';
import { FeedType } from '@/repositories/prayer.repository';
import { prayerService } from '@/services/api/prayerService';
import { commentService } from '@/services/api/commentService';
import { prayerRealtimeService } from '@/services/realtime/prayerRealtimeService';
import { offlineService } from '@/services/offline/offlineService';
import { isAnonymousPrayer } from '@/components/prayer/PrayerCard';

/**
 * Prayer Store Interface
 * Manages prayer-related state and operations
 */
interface PrayerState {
  // State
  prayers: Prayer[];
  deletingPrayerIds: Set<string>;
  isLoading: boolean;
  isRefreshing: boolean;
  hasMore: boolean;
  currentPage: number;
  error: string | null;
  /** Set only when loading the feed failed. `error` is also set by writes. */
  feedError: string | null;
  currentFeedType: 'following' | 'discover' | null;
  /** The feed `prayers` belongs to. */
  loadedFeed: FeedType | null;
  realtimeSubscriptions: Set<string>;

  // Actions
  fetchPrayers: (feedType: FeedType, page?: number) => Promise<void>;
  refreshPrayers: (feedType: FeedType) => Promise<void>;
  loadMorePrayers: (feedType: FeedType) => Promise<void>;
  createPrayer: (prayer: any) => Promise<Prayer>;
  updatePrayer: (prayerId: string, updates: UpdatePrayerRequest) => Promise<void>;
  /**
   * @deprecated Use deletePrayerOptimistic instead for better UX
   * This method shows loading states which can cause UI flicker during navigation
   */
  deletePrayer: (prayerId: string) => Promise<void>;
  deletePrayerOptimistic: (prayerId: string) => Promise<void>;
  interactWithPrayer: (prayerId: string, type: 'PRAY' | 'LIKE' | 'SHARE' | 'SAVE') => Promise<void>;
  /**
   * Marks a prayer answered and, when given, posts the testimony as a comment.
   * Rejects, with the prayer back as it was, when the status could not be
   * saved. A testimony that could not be posted does not undo the answer.
   */
  markPrayerAnswered: (
    prayerId: string,
    testimony?: string
  ) => Promise<{ testimony?: Comment; testimonyFailed: boolean }>;
  /** Forgets everything that belongs to the signed-in user. Call on sign-out. */
  reset: () => void;
  clearError: () => void;
  setLoading: (loading: boolean) => void;
  
  // Real-time actions
  subscribeToRealtime: (feedType: 'following' | 'discover') => void;
  unsubscribeFromRealtime: () => void;
  addPrayerFromRealtime: (prayer: Prayer) => void;
  updatePrayerFromRealtime: (prayer: Prayer) => void;
  updatePrayerInteraction: (prayerId: string, interactionCount: number, userInteraction: any) => void;
}

/** Counts feed requests, so that a response that arrives late is dropped. */
let latestFeedRequest = 0;

/**
 * Counts resets. A write that began before a reset belongs to the user who
 * left: when it settles, it must not touch the list or queue anything.
 */
let resets = 0;

/**
 * Prayer Store Implementation
 */
export const usePrayerStore = create<PrayerState>((set: any, get: any) => ({
  // Initial State
  prayers: [],
  deletingPrayerIds: new Set<string>(),
  isLoading: false,
  isRefreshing: false,
  hasMore: true,
  currentPage: 1,
  error: null,
  feedError: null,
  currentFeedType: null,
  loadedFeed: null,
  realtimeSubscriptions: new Set(),

  // Fetch Prayers
  fetchPrayers: async (feedType: FeedType, page = 1) => {
    const request = ++latestFeedRequest;
    // Another feed's prayers must not show under this one while it loads
    const switched = get().loadedFeed !== feedType;
    set({
      isLoading: true,
      isRefreshing: false,
      error: null,
      feedError: null,
      loadedFeed: feedType,
      ...(switched ? { prayers: [], currentPage: 1, hasMore: true } : {}),
    });

    try {
      const prayers = await prayerService.fetchPrayers({
        feedType,
        page,
        limit: 20,
      });
      // A newer request (another feed, a refresh) owns the list now
      if (request !== latestFeedRequest) return;

      set({
        prayers: page === 1 ? prayers : [...get().prayers, ...prayers],
        currentPage: page,
        hasMore: prayers.length === 20,
        isLoading: false,
      });
    } catch (error) {
      if (request !== latestFeedRequest) return;
      const message = error instanceof Error ? error.message : 'Failed to fetch prayers';
      set({ error: message, feedError: message, isLoading: false });
    }
  },

  // Refresh Prayers
  refreshPrayers: async (feedType: FeedType) => {
    const request = ++latestFeedRequest;
    set({ isRefreshing: true, isLoading: false, error: null, feedError: null });

    try {
      const prayers = await prayerService.fetchPrayers({
        feedType,
        page: 1,
        limit: 20,
      });
      if (request !== latestFeedRequest) return;

      set({
        prayers,
        currentPage: 1,
        hasMore: prayers.length === 20,
        isRefreshing: false,
      });
    } catch (error) {
      if (request !== latestFeedRequest) return;
      const message = error instanceof Error ? error.message : 'Failed to refresh prayers';
      set({ error: message, feedError: message, isRefreshing: false });
    }
  },

  // Load More Prayers
  loadMorePrayers: async (feedType: FeedType) => {
    const { currentPage, hasMore, isLoading } = get();
    
    if (!hasMore || isLoading) return;

    const nextPage = currentPage + 1;
    await get().fetchPrayers(feedType, nextPage);
  },

  // Create Prayer
  createPrayer: async (prayerData: any) => {
    const startedAt = resets;
    set({ isLoading: true, error: null });

    try {
      const isOnline = await offlineService.isOnline();

      if (isOnline) {
        // Online: Create prayer directly
        const newPrayer = await prayerService.createPrayer(prayerData);
        if (startedAt !== resets) return newPrayer;
        // A new prayer is not answered, and Discover lists public prayers only
        const { loadedFeed } = get();
        const belongs =
          loadedFeed !== 'answered' &&
          (loadedFeed !== 'discover' || newPrayer.privacy_level === 'public');

        set({
          prayers: belongs ? [newPrayer, ...get().prayers] : get().prayers,
          isLoading: false,
        });

        return newPrayer;
      } else {
        // Offline: Queue action and store locally
        const tempPrayer: Prayer = {
          id: `temp-${Date.now()}`,
          user_id: prayerData.user_id,
          text: prayerData.text,
          privacy_level: prayerData.privacy_level,
          location_city: prayerData.location_city,
          location_lat: prayerData.location_lat,
          location_lon: prayerData.location_lon,
          location_granularity: prayerData.location_granularity || 'hidden',
          group_id: prayerData.group_id,
          status: 'open',
          is_anonymous: prayerData.is_anonymous || false,
          tags: prayerData.tags || [],
          images: prayerData.images || [],
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
          expires_at: prayerData.expires_at,
          user: prayerData.user,
          pray_count: 0,
          like_count: 0,
          comment_count: 0,
        };

        // Queued now, it would be sent under the next account
        if (startedAt !== resets) return tempPrayer;

        // Store offline and queue for sync
        await offlineService.storePrayerOffline(tempPrayer);
        await offlineService.queueAction({
          type: 'CREATE_PRAYER',
          data: prayerData,
        });

        set({
          prayers: [tempPrayer, ...get().prayers],
          isLoading: false,
        });

        return tempPrayer;
      }
    } catch (error) {
      if (startedAt !== resets) throw error;
      set({
        error: error instanceof Error ? error.message : 'Failed to create prayer',
        isLoading: false,
      });
      throw error;
    }
  },

  // Update Prayer
  updatePrayer: async (prayerId: string, updates: UpdatePrayerRequest) => {
    set({ isLoading: true, error: null });
    
    try {
      const updatedPrayer = await prayerService.updatePrayer(prayerId, updates);
      
      set({
        prayers: get().prayers.map((prayer: Prayer) => 
          prayer.id === prayerId ? updatedPrayer : prayer
        ),
        isLoading: false,
      });
    } catch (error) {
      set({
        error: error instanceof Error ? error.message : 'Failed to update prayer',
        isLoading: false,
      });
      throw error;
    }
  },

  /**
   * @deprecated Legacy deletion method - use deletePrayerOptimistic instead
   *
   * This method waits for API response before updating UI, which causes:
   * - Loading states during navigation
   * - "Prayer not found" flickers
   * - Delayed UI feedback
   *
   * Kept for backward compatibility only
   */
  deletePrayer: async (prayerId: string) => {
    // Mark prayer as deleting BEFORE removing from store
    const currentDeletingIds = get().deletingPrayerIds;
    const newDeletingIds = new Set(currentDeletingIds);
    newDeletingIds.add(prayerId);

    set({
      deletingPrayerIds: newDeletingIds,
      isLoading: true,
      error: null
    });

    try {
      // Delete from backend
      await prayerService.deletePrayer(prayerId);

      // Remove from store AND clear deleting flag
      const updatedDeletingIds = new Set(get().deletingPrayerIds);
      updatedDeletingIds.delete(prayerId);

      set({
        prayers: get().prayers.filter((prayer: Prayer) => prayer.id !== prayerId),
        deletingPrayerIds: updatedDeletingIds,
        isLoading: false,
      });
    } catch (error) {
      // Remove deleting flag on error
      const updatedDeletingIds = new Set(get().deletingPrayerIds);
      updatedDeletingIds.delete(prayerId);

      set({
        deletingPrayerIds: updatedDeletingIds,
        error: error instanceof Error ? error.message : 'Failed to delete prayer',
        isLoading: false
      });
      throw error;
    }
  },

  // Optimistic Delete - Remove from UI immediately, API call in background
  deletePrayerOptimistic: async (prayerId: string) => {
    const startedAt = resets;
    // Store original prayers for rollback
    const originalPrayers = [...get().prayers];
    const prayerToDelete = originalPrayers.find((p: Prayer) => p.id === prayerId);

    if (!prayerToDelete) {
      throw new Error('Prayer not found');
    }

    // IMMEDIATE: Remove from UI (optimistic update)
    set({
      prayers: originalPrayers.filter((p: Prayer) => p.id !== prayerId),
      isLoading: false,
      error: null,
    });

    try {
      // Background: Call API
      await prayerService.deletePrayer(prayerId);
      // Success - prayer stays deleted
    } catch (error) {
      if (startedAt !== resets) throw error;
      // ROLLBACK: Restore prayer on failure
      set({
        prayers: originalPrayers,
        error: error instanceof Error ? error.message : 'Failed to delete prayer'
      });
      throw error;
    }
  },

  // Interact with Prayer
  interactWithPrayer: async (prayerId: string, type: 'PRAY' | 'LIKE' | 'SHARE' | 'SAVE') => {
    const startedAt = resets;
    const originalPrayers = [...get().prayers];

    try {
      // Optimistic update
      set({
        prayers: get().prayers.map((prayer: Prayer) => {
          if (prayer.id === prayerId) {
            // Initialize user_interactions if it doesn't exist
            const currentInteractions = prayer.user_interactions || {
              isPrayed: false,
              isSaved: false,
              isLiked: false,
              isShared: false,
            };

            // Check if user has this specific interaction type
            let hasCurrentInteraction = false;
            if (type === 'PRAY') hasCurrentInteraction = currentInteractions.isPrayed;
            else if (type === 'SAVE') hasCurrentInteraction = currentInteractions.isSaved;
            else if (type === 'LIKE') hasCurrentInteraction = currentInteractions.isLiked;
            else if (type === 'SHARE') hasCurrentInteraction = currentInteractions.isShared;

            const increment = hasCurrentInteraction ? -1 : 1;

            // Update the appropriate count field
            const updatedPrayer = { ...prayer };
            if (type === 'PRAY') {
              updatedPrayer.pray_count = Math.max(0, (prayer.pray_count || 0) + increment);
            } else if (type === 'LIKE') {
              updatedPrayer.like_count = Math.max(0, (prayer.like_count || 0) + increment);
            } else if (type === 'SHARE') {
              updatedPrayer.share_count = Math.max(0, (prayer.share_count || 0) + increment);
            } else if (type === 'SAVE') {
              updatedPrayer.save_count = Math.max(0, (prayer.save_count || 0) + increment);
            }

            // Update user_interactions with independent states
            const updatedInteractions = { ...currentInteractions };
            const now = new Date().toISOString();

            if (type === 'PRAY') {
              updatedInteractions.isPrayed = !hasCurrentInteraction;
              updatedInteractions.prayedAt = !hasCurrentInteraction ? now : undefined;
            } else if (type === 'SAVE') {
              updatedInteractions.isSaved = !hasCurrentInteraction;
              updatedInteractions.savedAt = !hasCurrentInteraction ? now : undefined;
            } else if (type === 'LIKE') {
              updatedInteractions.isLiked = !hasCurrentInteraction;
              updatedInteractions.likedAt = !hasCurrentInteraction ? now : undefined;
            } else if (type === 'SHARE') {
              updatedInteractions.isShared = !hasCurrentInteraction;
              updatedInteractions.sharedAt = !hasCurrentInteraction ? now : undefined;
            }

            // Keep user_interaction for backwards compatibility
            // Only update it if this is the first interaction or if toggling off
            const shouldUpdateLegacy = !prayer.user_interaction ||
                                      (prayer.user_interaction.type === type && hasCurrentInteraction);

            return {
              ...updatedPrayer,
              user_interactions: updatedInteractions,
              user_interaction: shouldUpdateLegacy ?
                (hasCurrentInteraction ? null : {
                  id: 'temp-' + Date.now(),
                  prayer_id: prayerId,
                  user_id: 'current-user',
                  type,
                  created_at: now,
                  committed_at: now,
                  reminder_frequency: 'none',
                }) : prayer.user_interaction,
            };
          }
          return prayer;
        }),
      });

      const isOnline = await offlineService.isOnline();
      // Sent or queued now, it would count for the next account
      if (startedAt !== resets) return;

      if (isOnline) {
        // Online: Make API call
        await prayerService.interactWithPrayer(prayerId, { type });
      } else {
        // Offline: Queue action for later sync
        await offlineService.queueAction({
          type: 'INTERACT_PRAYER',
          data: {
            prayer_id: prayerId,
            type,
            committed_at: new Date().toISOString(),
          },
        });
      }
      
    } catch (error) {
      if (startedAt !== resets) throw error;
      // Rollback on error
      set({ prayers: originalPrayers });
      set({
        error: error instanceof Error ? error.message : 'Failed to interact with prayer',
      });
      throw error;
    }
  },

  markPrayerAnswered: async (prayerId: string, testimony?: string) => {
    const setStatus = (status: Prayer['status']) =>
      set({
        prayers: get().prayers.map((prayer: Prayer) =>
          prayer.id === prayerId ? { ...prayer, status } : prayer
        ),
      });
    const previous: Prayer['status'] | undefined = get().prayers.find(
      (prayer: Prayer) => prayer.id === prayerId
    )?.status;

    setStatus('answered');
    let saved: Prayer;
    try {
      saved = await prayerService.updatePrayer(prayerId, { status: 'answered' });
    } catch (error) {
      // Not saved, or not known to be saved: show the prayer as it was. Saving
      // again is safe, because it sets the same status.
      if (previous) setStatus(previous);
      throw error;
    }

    // A comment carries its author's name, which would unmask an anonymous
    // prayer. A save that returned no prayer cannot show it is a named one.
    if (!testimony || !saved || isAnonymousPrayer(saved)) return { testimonyFailed: false };
    try {
      const comment = await commentService.createComment({ prayer_id: prayerId, text: testimony });
      return { testimony: comment, testimonyFailed: false };
    } catch {
      return { testimonyFailed: true };
    }
  },

  reset: () => {
    // A feed still loading, or a write still running, belongs to the user who is leaving
    latestFeedRequest++;
    resets++;
    get().unsubscribeFromRealtime();
    set({
      prayers: [],
      deletingPrayerIds: new Set<string>(),
      isLoading: false,
      isRefreshing: false,
      hasMore: true,
      currentPage: 1,
      error: null,
      feedError: null,
      loadedFeed: null,
    });
  },

  // Clear Error
  clearError: () => set({ error: null }),

  // Set Loading
  setLoading: (loading: boolean) => set({ isLoading: loading }),

  // Real-time actions
  subscribeToRealtime: (feedType: 'following' | 'discover') => {
    const { currentFeedType, realtimeSubscriptions } = get();
    
    // Unsubscribe from previous feed if different
    if (currentFeedType && currentFeedType !== feedType) {
      get().unsubscribeFromRealtime();
    }
    
    // Subscribe to new feed
    const channelName = prayerRealtimeService.subscribeToPrayerFeed(
      feedType,
      undefined,
      (prayer: Prayer) => {
        // Add or replace: the same callback reports updates, and a prayer
        // created on this device is already in the list
        const others = get().prayers.filter((item: Prayer) => item.id !== prayer.id);
        set({ prayers: [prayer, ...others] });
      }
    );
    
    set({
      currentFeedType: feedType,
      realtimeSubscriptions: new Set([...realtimeSubscriptions, channelName]),
    });
  },

  unsubscribeFromRealtime: () => {
    const { realtimeSubscriptions } = get();
    
    realtimeSubscriptions.forEach((channelName: string) => {
      prayerRealtimeService.unsubscribe(channelName);
    });
    
    set({
      currentFeedType: null,
      realtimeSubscriptions: new Set(),
    });
  },

  addPrayerFromRealtime: (prayer: Prayer) => {
    set({
      prayers: [prayer, ...get().prayers],
    });
  },

  updatePrayerFromRealtime: (updatedPrayer: Prayer) => {
    set({
      prayers: get().prayers.map((prayer: Prayer) =>
        prayer.id === updatedPrayer.id ? updatedPrayer : prayer
      ),
    });
  },

  updatePrayerInteraction: (prayerId: string, counts: {
    pray_count?: number;
    like_count?: number;
    comment_count?: number;
  }, userInteraction?: any) => {
    set({
      prayers: get().prayers.map((prayer: Prayer) => {
        if (prayer.id === prayerId) {
          return {
            ...prayer,
            ...counts,
            user_interaction: userInteraction,
          };
        }
        return prayer;
      }),
    });
  },
}));