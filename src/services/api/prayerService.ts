import { supabase } from '@/config/supabase';
import { Prayer, CreatePrayerRequest, UpdatePrayerRequest, PrayerInteractionRequest, PrayerReminder, Interaction } from '@/types/database.types';
import { FeedType, PrayerRepository } from '@/repositories/prayer.repository';
import { InteractionRepository } from '@/repositories/interaction.repository';
import { ErrorTransformationService } from '@/services/errorTransformationService';

/**
 * Prayer Service - Manages prayer-related API operations
 * Uses repository pattern for database operations and proper error handling
 */
class PrayerService {
  private prayerRepository: PrayerRepository;
  private interactionRepository: InteractionRepository;

  constructor() {
    // Create new instances to ensure we have the latest methods
    this.prayerRepository = new PrayerRepository();
    this.interactionRepository = new InteractionRepository();
  }
  /**
   * Fetch prayers based on feed type
   * Uses repository pattern to avoid N+1 queries
   */
  async fetchPrayers(params: {
    feedType: FeedType;
    groupId?: string;
    page: number;
    limit: number;
  }): Promise<Prayer[]> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id;


      // Use repository to get prayers with optimized queries
      const prayers = await this.prayerRepository.getPrayersWithDetails({
        feedType: params.feedType,
        groupId: params.groupId,
        page: params.page,
        limit: params.limit,
        userId,
      });

      // If we have prayers and a user, get interaction counts and user interactions in batch
      if (prayers.length > 0 && userId) {
        const prayerIds = prayers.map(p => p.id);
        
        // Get interaction counts for all prayers in one query
        const interactionCounts = await this.interactionRepository.getInteractionCountsForPrayers(prayerIds);
        
        // Get user's interactions for all prayers in one query
        const userInteractions = await this.interactionRepository.getUserInteractionsForPrayers(prayerIds, userId);

        // Merge the data
        return prayers.map(prayer => {
          const { interactions, ...rest } = prayer as any;
          const aggregated = this.buildUserInteractionState(userInteractions[rest.id] || []);
          const counts = interactionCounts[rest.id] || {};

          return {
            ...rest,
            ...counts,
            ...aggregated,
          } as Prayer;
        });
      }

      return prayers;
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'fetchPrayers'));
    }
  }

  private buildUserInteractionState(interactions: Interaction[]) {
    if (!interactions.length) {
      return {
        user_interaction: null,
        user_interactions: {
          isPrayed: false,
          isSaved: false,
          isLiked: false,
          isShared: false,
        },
      };
    }

    const getInteractionTime = (interaction: Interaction) => {
      const timestamp = interaction.committed_at || interaction.created_at;
      return timestamp ? new Date(timestamp).getTime() : 0;
    };

    const sortedInteractions = [...interactions].sort((a, b) => getInteractionTime(b) - getInteractionTime(a));

    const aggregated = {
      isPrayed: false,
      isSaved: false,
      isLiked: false,
      isShared: false,
      prayedAt: undefined as string | undefined,
      savedAt: undefined as string | undefined,
      likedAt: undefined as string | undefined,
      sharedAt: undefined as string | undefined,
    };

    sortedInteractions.forEach((interaction) => {
      const interactionTime = interaction.committed_at || interaction.created_at;
      switch (interaction.type) {
        case 'PRAY':
          aggregated.isPrayed = true;
          aggregated.prayedAt = interactionTime;
          break;
        case 'SAVE':
          aggregated.isSaved = true;
          aggregated.savedAt = interactionTime;
          break;
        case 'LIKE':
          aggregated.isLiked = true;
          aggregated.likedAt = interactionTime;
          break;
        case 'SHARE':
          aggregated.isShared = true;
          aggregated.sharedAt = interactionTime;
          break;
      }
    });

    return {
      user_interaction: sortedInteractions[0] || null,
      user_interactions: aggregated,
    };
  }

  /**
   * Get single prayer by ID
   */
  async getPrayer(prayerId: string): Promise<Prayer> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id;

      const prayer = await this.prayerRepository.getPrayerWithDetails(prayerId, userId);
      
      if (!prayer) {
        throw new Error('Prayer not found');
      }

      const { interactions, ...rest } = prayer as any;
      // The embed lists everyone's interactions; only the reader's own say
      // whether the reader prayed
      const own = ((interactions || []) as Interaction[]).filter(
        (interaction) => interaction.user_id === userId
      );

      return {
        ...rest,
        ...this.buildUserInteractionState(own),
      } as Prayer;
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'getPrayer'));
    }
  }

  /**
   * Create new prayer
   */
  async createPrayer(prayer: CreatePrayerRequest): Promise<Prayer> {
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) {
        throw new Error(ErrorTransformationService.transformAuthError(authError, 'createPrayer'));
      }
      if (!user) {
        throw new Error('Not authenticated - no user found');
      }

      return await this.prayerRepository.createPrayer(prayer, user.id);
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'createPrayer'));
    }
  }

  /**
   * Update prayer
   */
  async updatePrayer(prayerId: string, updates: UpdatePrayerRequest): Promise<Prayer> {
    try {
      const { data: { user }, error: authError } = await supabase.auth.getUser();
      if (authError) {
        throw new Error(ErrorTransformationService.transformAuthError(authError, 'updatePrayer'));
      }
      if (!user) {
        throw new Error('Not authenticated - no user found');
      }

      return await this.prayerRepository.updatePrayer(prayerId, updates, user.id);
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'updatePrayer'));
    }
  }

  /**
   * Delete prayer
   */
  async deletePrayer(prayerId: string): Promise<void> {
    try {
      await this.prayerRepository.delete(prayerId);
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'deletePrayer'));
    }
  }

  /**
   * Interact with prayer (pray, like, share, save)
   */
  async interactWithPrayer(
    prayerId: string,
    interaction: PrayerInteractionRequest
  ): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Not authenticated');
      }

      await this.interactionRepository.toggleInteraction(prayerId, user.id, interaction);
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'interactWithPrayer'));
    }
  }

  /**
   * Remove interaction
   */
  async removeInteraction(prayerId: string, type: Interaction['type']): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Not authenticated');
      }

      await this.interactionRepository.removeInteraction(prayerId, user.id, type);
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'removeInteraction'));
    }
  }

  /**
   * Get user's prayer history
   */
  async getUserPrayers(userId: string, page = 1, limit = 20): Promise<Prayer[]> {
    try {
      return await this.prayerRepository.getUserPrayers(userId, page, limit);
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'getUserPrayers'));
    }
  }

  /**
   * Get saved prayers
   */
  async getSavedPrayers(page = 1, limit = 20): Promise<Prayer[]> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Not authenticated');
      }

      const savedInteractions = await this.interactionRepository.getSavedPrayers(user.id, page, limit);
      return savedInteractions.map(interaction => interaction.prayer).filter(Boolean) as Prayer[];
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'getSavedPrayers'));
    }
  }

  /**
   * Search prayers
   */
  async searchPrayers(query: string, filters?: {
    tags?: string[];
    location?: string;
    status?: 'open' | 'answered' | 'closed';
  }): Promise<Prayer[]> {
    try {
      return await this.prayerRepository.searchPrayers(query, filters);
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'searchPrayers'));
    }
  }

  /**
   * Get prayer interaction counts and user interaction status
   */
  async getPrayerInteractionCounts(prayerId: string): Promise<{
    prayers: number;
    likes: number;
    comments: number;
    isPrayed: boolean;
    isLiked: boolean;
    isSaved: boolean;
  }> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      const userId = user?.id;

      // Use repository method for better performance
      const counts = await this.interactionRepository.getInteractionCountsForPrayers([prayerId]);
      const prayerCounts = counts[prayerId] || { pray_count: 0, like_count: 0, share_count: 0, save_count: 0 };

      // Get comments count
      const { count: commentsCount } = await supabase
        .from('comments')
        .select('*', { count: 'exact', head: true })
        .eq('prayer_id', prayerId);

      // Check user interactions if authenticated
      let isPrayed = false;
      let isLiked = false;
      let isSaved = false;

      if (userId) {
        // Get all user interactions for this prayer
        const { data: userInteractions } = await supabase
          .from('interactions')
          .select('type')
          .eq('prayer_id', prayerId)
          .eq('user_id', userId);

        if (userInteractions) {
          isPrayed = userInteractions.some(i => i.type === 'PRAY');
          isLiked = userInteractions.some(i => i.type === 'LIKE');
          isSaved = userInteractions.some(i => i.type === 'SAVE');
        }
      }

      return {
        prayers: prayerCounts.pray_count,
        likes: prayerCounts.like_count,
        comments: commentsCount || 0,
        isPrayed,
        isLiked,
        isSaved,
      };
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'getPrayerInteractionCounts'));
    }
  }

  /**
   * Create a prayer reminder
   */
  async createPrayerReminder(prayerId: string, reminderTime: Date): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Not authenticated');
      }

      const { error } = await supabase
        .from('prayer_reminders')
        .insert({
          prayer_id: prayerId,
          user_id: user.id,
          reminder_time: reminderTime.toISOString(),
          frequency: 'daily',
          is_active: true,
          is_sent: false,
        });

      if (error) throw error;
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'createPrayerReminder'));
    }
  }

  /**
   * Get user's prayer reminders
   */
  async getPrayerReminders(userId: string): Promise<PrayerReminder[]> {
    try {
      const { data, error } = await supabase
        .from('prayer_reminders')
        .select(`
          *,
          prayer:prayers!prayer_id(*),
          user:profiles!user_id(*)
        `)
        .eq('user_id', userId)
        .gte('reminder_time', new Date().toISOString())
        .order('reminder_time', { ascending: true });

      if (error) throw error;
      return data || [];
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'getPrayerReminders'));
    }
  }

  /**
   * Delete a prayer reminder
   */
  async deletePrayerReminder(reminderId: string): Promise<void> {
    try {
      const { error } = await supabase
        .from('prayer_reminders')
        .delete()
        .eq('id', reminderId);

      if (error) throw error;
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'deletePrayerReminder'));
    }
  }

  /**
   * Subscribe to prayer interactions for real-time updates
   */
  subscribeToPrayerInteractions(prayerId: string, callback: (interactions: any) => void) {
    return supabase
      .channel('prayer-interactions')
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'interactions',
          filter: `prayer_id=eq.${prayerId}`,
        },
        async () => {
          try {
            const interactions = await this.getPrayerInteractionCounts(prayerId);
            callback(interactions);
          } catch (error) {
            console.error('Error fetching updated interactions:', error);
          }
        }
      )
      .subscribe();
  }

  /**
   * Unsubscribe from prayer interactions
   */
  unsubscribeFromPrayerInteractions(subscription: any) {
    supabase.removeChannel(subscription);
  }

  /**
   * Share a prayer (record the share interaction)
   */
  async sharePrayer(prayerId: string, _platform: 'facebook' | 'twitter' | 'whatsapp' | 'copy'): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Not authenticated');
      }

      await this.interactionRepository.toggleInteraction(prayerId, user.id, { type: 'SHARE' });
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'sharePrayer'));
    }
  }

  /**
   * Save/unsave a prayer (toggle save interaction)
   */
  async savePrayer(prayerId: string): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Not authenticated');
      }

      await this.interactionRepository.toggleInteraction(prayerId, user.id, { type: 'SAVE' });
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'savePrayer'));
    }
  }

  /**
   * Unsave a prayer (remove save interaction)
   */
  async unsavePrayer(prayerId: string): Promise<void> {
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) {
        throw new Error('Not authenticated');
      }

      await this.interactionRepository.removeInteraction(prayerId, user.id, 'SAVE');
    } catch (error) {
      throw new Error(ErrorTransformationService.transformError(error, 'unsavePrayer'));
    }
  }
}

// Export singleton instance
export const prayerService = new PrayerService();
