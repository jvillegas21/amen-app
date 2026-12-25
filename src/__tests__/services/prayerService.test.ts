/**
 * Prayer Service Unit Tests
 *
 * Comprehensive tests for the PrayerService class to ensure all methods
 * work correctly and handle errors appropriately.
 */

import { prayerService } from '@/services/api/prayerService';
import { supabase } from '@/config/supabase';
import { Prayer, CreatePrayerRequest, PrayerInteractionRequest } from '@/types/database.types';
import { queryMock } from '../utils/queryMock';

// Mock Supabase
jest.mock('@/config/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn(),
    },
    from: jest.fn(),
  },
}));

const mockFrom = supabase.from as jest.Mock;
const mockGetUser = supabase.auth.getUser as jest.Mock;

const signIn = () =>
  mockGetUser.mockResolvedValue({ data: { user: { id: 'user1' } }, error: null });

const basePrayer = {
  id: '1',
  user_id: 'user1',
  text: 'Test prayer',
  privacy_level: 'public',
  status: 'open',
  created_at: '2023-01-01T00:00:00Z',
  updated_at: '2023-01-01T00:00:00Z',
} as Prayer;

const noInteractions = {
  user_interaction: null,
  user_interactions: { isPrayed: false, isSaved: false, isLiked: false, isShared: false },
};

describe('PrayerService', () => {
  beforeEach(() => {
    mockFrom.mockReset();
    mockGetUser.mockReset();
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
  });

  describe('fetchPrayers', () => {
    it('should fetch prayers for discover feed', async () => {
      const query = queryMock({ data: [basePrayer], error: null });
      mockFrom.mockReturnValueOnce(query).mockReturnValueOnce(queryMock({ count: 3 }));

      const result = await prayerService.fetchPrayers({
        feedType: 'discover',
        page: 1,
        limit: 20,
      });

      expect(result).toEqual([
        {
          ...basePrayer,
          pray_count: 0,
          like_count: 0,
          save_count: 0,
          share_count: 0,
          comment_count: 3,
        },
      ]);
      expect(query.eq).toHaveBeenCalledWith('privacy_level', 'public');
    });

    it('should fetch prayers for group', async () => {
      const query = queryMock({ data: [], error: null });
      mockFrom.mockReturnValue(query);

      await prayerService.fetchPrayers({
        feedType: 'discover',
        groupId: 'group1',
        page: 1,
        limit: 20,
      });

      expect(query.eq).toHaveBeenCalledWith('group_id', 'group1');
    });

    it('should handle database errors', async () => {
      mockFrom.mockReturnValue(
        queryMock({ data: null, error: { code: 'PGRST205', message: 'Table not found' } })
      );

      await expect(prayerService.fetchPrayers({
        feedType: 'discover',
        page: 1,
        limit: 20,
      })).rejects.toThrow('Table not found');
    });
  });

  describe('getPrayer', () => {
    it('should get prayer by ID', async () => {
      const query = queryMock({ data: basePrayer, error: null });
      mockFrom.mockReturnValue(query);

      const result = await prayerService.getPrayer('1');

      expect(result).toEqual({
        ...basePrayer,
        ...noInteractions,
        pray_count: 0,
        like_count: 0,
        save_count: 0,
        share_count: 0,
        comment_count: 0,
      });
      expect(query.eq).toHaveBeenCalledWith('id', '1');
    });

    it("does not count someone else's prayer as the reader's own", async () => {
      signIn();
      mockFrom.mockReturnValue(
        queryMock({
          data: { ...basePrayer, interactions: [{ type: 'PRAY', user_id: 'someone-else' }] },
          error: null,
        })
      );

      const result = await prayerService.getPrayer('1');

      expect(result.pray_count).toBe(1);
      expect(result.user_interactions?.isPrayed).toBe(false);
    });

    it("marks the reader's own prayer", async () => {
      signIn();
      mockFrom.mockReturnValue(
        queryMock({
          data: {
            ...basePrayer,
            interactions: [
              { type: 'PRAY', user_id: 'someone-else' },
              { type: 'PRAY', user_id: 'user1' },
            ],
          },
          error: null,
        })
      );

      const result = await prayerService.getPrayer('1');

      expect(result.pray_count).toBe(2);
      expect(result.user_interactions?.isPrayed).toBe(true);
    });

    it('should throw error when prayer not found', async () => {
      mockFrom.mockReturnValue(queryMock({ data: null, error: null }));

      await expect(prayerService.getPrayer('nonexistent')).rejects.toThrow('Prayer not found');
    });

    it('should handle database errors', async () => {
      mockFrom.mockReturnValue(
        queryMock({ data: null, error: { code: 'PGRST202', message: 'Column not found' } })
      );

      await expect(prayerService.getPrayer('1')).rejects.toThrow('Column not found');
    });
  });

  describe('createPrayer', () => {
    const createRequest: CreatePrayerRequest = {
      text: 'Test prayer',
      privacy_level: 'public',
    };

    it('should create prayer successfully', async () => {
      signIn();
      const query = queryMock({ data: basePrayer, error: null });
      mockFrom.mockReturnValue(query);

      const result = await prayerService.createPrayer(createRequest);

      expect(result).toEqual(basePrayer);
      expect(query.insert).toHaveBeenCalledWith({
        user_id: 'user1',
        text: 'Test prayer',
        privacy_level: 'public',
        location_city: undefined,
        location_lat: undefined,
        location_lon: undefined,
        location_granularity: 'hidden',
        group_id: undefined,
        is_anonymous: false,
        tags: [],
        images: [],
        status: 'open',
      });
    });

    it('should handle authentication errors', async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: 'Auth error' },
      });

      await expect(prayerService.createPrayer(createRequest)).rejects.toThrow('Authentication error');
    });

    it('should handle database errors during creation', async () => {
      signIn();
      mockFrom.mockReturnValue(
        queryMock({
          data: null,
          error: {
            code: 'PGRST204',
            message: 'Failed to create prayer',
            details: 'Constraint violation',
            hint: 'Check your data',
          },
        })
      );

      await expect(prayerService.createPrayer(createRequest)).rejects.toThrow(
        'Database operation failed: Failed to create prayer'
      );
    });

    it('should handle no data returned', async () => {
      signIn();
      mockFrom.mockReturnValue(queryMock({ data: null, error: null }));

      await expect(prayerService.createPrayer(createRequest)).rejects.toThrow(
        'No data returned from database'
      );
    });
  });

  describe('updatePrayer', () => {
    it('should update prayer successfully', async () => {
      signIn();
      const updated = { ...basePrayer, text: 'Updated prayer' };
      const update = queryMock({ data: updated, error: null });
      mockFrom
        .mockReturnValueOnce(queryMock({ data: { user_id: 'user1' }, error: null }))
        .mockReturnValueOnce(update)
        .mockReturnValueOnce(queryMock({ data: updated, error: null }));

      const result = await prayerService.updatePrayer('1', { text: 'Updated prayer' });

      expect(result).toMatchObject(updated);
      expect(update.update).toHaveBeenCalledWith({
        text: 'Updated prayer',
        updated_at: expect.any(String),
      });
    });

    it("should not update another user's prayer", async () => {
      signIn();
      const ownerQuery = queryMock({ data: { user_id: 'someone-else' }, error: null });
      mockFrom.mockReturnValue(ownerQuery);

      await expect(prayerService.updatePrayer('1', { text: 'Updated' })).rejects.toThrow(
        'You can only edit your own prayers'
      );
      expect(ownerQuery.update).not.toHaveBeenCalled();
    });

    it('should handle update errors', async () => {
      signIn();
      mockFrom
        .mockReturnValueOnce(queryMock({ data: { user_id: 'user1' }, error: null }))
        .mockReturnValueOnce(
          queryMock({ data: null, error: { code: 'PGRST202', message: 'Column not found' } })
        );

      await expect(prayerService.updatePrayer('1', { text: 'Updated' })).rejects.toThrow('Column not found');
    });
  });

  describe('deletePrayer', () => {
    it('should delete prayer successfully', async () => {
      const query = queryMock({ error: null });
      mockFrom.mockReturnValue(query);

      await expect(prayerService.deletePrayer('1')).resolves.not.toThrow();
      expect(query.delete).toHaveBeenCalled();
      expect(query.eq).toHaveBeenCalledWith('id', '1');
    });

    it('should handle delete errors', async () => {
      mockFrom.mockReturnValue(
        queryMock({ error: { code: 'PGRST204', message: 'Foreign key constraint' } })
      );

      await expect(prayerService.deletePrayer('1')).rejects.toThrow('Foreign key constraint');
    });
  });

  describe('interactWithPrayer', () => {
    const interaction: PrayerInteractionRequest = {
      type: 'LIKE',
      committed_at: '2023-01-01T00:00:00Z',
      reminder_frequency: 'none',
    };

    it('should create new interaction', async () => {
      signIn();
      const insert = queryMock({ data: { id: 'interaction1' }, error: null });
      mockFrom
        .mockReturnValueOnce(queryMock({ data: null, error: null }))
        .mockReturnValueOnce(insert);

      await expect(prayerService.interactWithPrayer('prayer1', interaction)).resolves.not.toThrow();

      expect(insert.insert).toHaveBeenCalledWith({
        prayer_id: 'prayer1',
        user_id: 'user1',
        type: 'LIKE',
        committed_at: interaction.committed_at,
        reminder_frequency: 'none',
      });
    });

    it('should remove an existing interaction (toggle)', async () => {
      signIn();
      const remove = queryMock({ error: null });
      mockFrom
        .mockReturnValueOnce(queryMock({ data: { id: 'interaction1' }, error: null }))
        .mockReturnValueOnce(remove);

      await expect(prayerService.interactWithPrayer('prayer1', interaction)).resolves.not.toThrow();

      expect(remove.delete).toHaveBeenCalled();
      expect(remove.eq).toHaveBeenCalledWith('id', 'interaction1');
    });

    it('should handle authentication errors', async () => {
      await expect(prayerService.interactWithPrayer('prayer1', interaction)).rejects.toThrow('Not authenticated');
    });
  });

  describe('removeInteraction', () => {
    it('should remove interaction successfully', async () => {
      signIn();
      const query = queryMock({ error: null });
      mockFrom.mockReturnValue(query);

      await expect(prayerService.removeInteraction('prayer1', 'LIKE')).resolves.not.toThrow();

      expect(query.delete).toHaveBeenCalled();
      expect(query.eq).toHaveBeenCalledWith('prayer_id', 'prayer1');
      expect(query.eq).toHaveBeenCalledWith('user_id', 'user1');
      expect(query.eq).toHaveBeenCalledWith('type', 'LIKE');
    });
  });

  describe('getUserPrayers', () => {
    it('should fetch user prayers with pagination', async () => {
      const query = queryMock({ data: [], error: null });
      mockFrom.mockReturnValue(query);

      const result = await prayerService.getUserPrayers('user1', 2, 10);

      expect(result).toEqual([]);
      expect(query.eq).toHaveBeenCalledWith('user_id', 'user1');
      expect(query.range).toHaveBeenCalledWith(10, 19); // (page-1) * limit, page * limit - 1
    });
  });

  describe('getSavedPrayers', () => {
    it('should fetch saved prayers', async () => {
      signIn();
      const query = queryMock({
        data: [{ prayer: { id: '1', text: 'Saved prayer' } }],
        error: null,
      });
      mockFrom.mockReturnValue(query);

      const result = await prayerService.getSavedPrayers(1, 20);

      expect(result).toEqual([{ id: '1', text: 'Saved prayer' }]);
      expect(query.eq).toHaveBeenCalledWith('user_id', 'user1');
      expect(query.eq).toHaveBeenCalledWith('type', 'SAVE');
    });
  });

  describe('searchPrayers', () => {
    it('should search prayers with text search', async () => {
      const query = queryMock({ data: [], error: null });
      mockFrom.mockReturnValue(query);

      const result = await prayerService.searchPrayers('test query', {
        tags: ['faith'],
        location: 'New York',
        status: 'open',
      });

      expect(result).toEqual([]);
      expect(query.textSearch).toHaveBeenCalledWith('text', 'test query', {
        type: 'websearch',
        config: 'english',
      });
    });

    it('should handle search errors', async () => {
      mockFrom.mockReturnValue(
        queryMock({ data: null, error: { code: 'PGRST202', message: 'Text search error' } })
      );

      await expect(prayerService.searchPrayers('test')).rejects.toThrow('Text search error');
    });
  });
});
