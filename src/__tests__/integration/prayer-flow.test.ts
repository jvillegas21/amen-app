/**
 * Prayer Flow Integration Tests
 *
 * End-to-end tests for critical prayer-related user flows to ensure
 * the entire system works together correctly.
 */

import { prayerService } from '@/services/api/prayerService';
import { supabase } from '@/config/supabase';
import { Prayer, CreatePrayerRequest, PrayerInteractionRequest } from '@/types/database.types';
import { queryMock } from '../utils/queryMock';

// Mock Supabase for integration tests
jest.mock('@/config/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn(),
    },
    from: jest.fn(),
    rpc: jest.fn(),
  },
}));

const mockFrom = supabase.from as jest.Mock;
const mockGetUser = supabase.auth.getUser as jest.Mock;

const signIn = () =>
  mockGetUser.mockResolvedValue({ data: { user: { id: 'user1' } }, error: null });

describe('Prayer Flow Integration Tests', () => {
  beforeEach(() => {
    mockFrom.mockReset();
    mockGetUser.mockReset();
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
  });

  describe('Complete Prayer Creation Flow', () => {
    it('should create prayer and verify it exists in database', async () => {
      const createRequest: CreatePrayerRequest = {
        text: 'Please pray for my family during this difficult time',
        privacy_level: 'public',
        location_city: 'New York',
        location_lat: 40.7128,
        location_lon: -74.0060,
        location_granularity: 'city',
        tags: ['family', 'health'],
      };

      const mockCreatedPrayer: Prayer = {
        id: 'prayer1',
        user_id: 'user1',
        text: createRequest.text,
        privacy_level: 'public',
        location_city: 'New York',
        location_lat: 40.7128,
        location_lon: -74.0060,
        location_granularity: 'city',
        tags: ['family', 'health'],
        status: 'open',
        is_anonymous: false,
        images: [],
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z',
      };

      signIn();
      mockFrom.mockReturnValue(queryMock({ data: mockCreatedPrayer, error: null }));

      // Create prayer
      const createdPrayer = await prayerService.createPrayer(createRequest);
      expect(createdPrayer).toEqual(mockCreatedPrayer);

      // Verify prayer exists
      const retrievedPrayer = await prayerService.getPrayer('prayer1');
      expect(retrievedPrayer).toMatchObject(mockCreatedPrayer);
    });

    it('should handle prayer creation with all optional fields', async () => {
      const createRequest: CreatePrayerRequest = {
        text: 'Prayer for guidance and wisdom',
        privacy_level: 'friends',
        group_id: 'group1',
        is_anonymous: true,
        tags: ['guidance', 'wisdom'],
        images: ['image1.jpg', 'image2.jpg'],
        location_city: 'Los Angeles',
        location_lat: 34.0522,
        location_lon: -118.2437,
        location_granularity: 'precise',
      };

      const mockCreatedPrayer: Prayer = {
        id: 'prayer2',
        user_id: 'user1',
        text: createRequest.text,
        privacy_level: 'friends',
        group_id: 'group1',
        is_anonymous: true,
        tags: ['guidance', 'wisdom'],
        images: ['image1.jpg', 'image2.jpg'],
        location_city: 'Los Angeles',
        location_lat: 34.0522,
        location_lon: -118.2437,
        location_granularity: 'precise',
        status: 'open',
        created_at: '2023-01-01T00:00:00Z',
        updated_at: '2023-01-01T00:00:00Z',
      };

      signIn();
      const query = queryMock({ data: mockCreatedPrayer, error: null });
      mockFrom.mockReturnValue(query);

      const result = await prayerService.createPrayer(createRequest);

      expect(result).toEqual(mockCreatedPrayer);
      expect(query.insert).toHaveBeenCalledWith({
        user_id: 'user1',
        text: createRequest.text,
        privacy_level: 'friends',
        location_city: 'Los Angeles',
        location_lat: 34.0522,
        location_lon: -118.2437,
        location_granularity: 'precise',
        group_id: 'group1',
        is_anonymous: true,
        tags: ['guidance', 'wisdom'],
        images: ['image1.jpg', 'image2.jpg'],
        status: 'open',
      });
    });
  });

  describe('Prayer Interaction Flow', () => {
    const interaction: PrayerInteractionRequest = {
      type: 'LIKE',
      committed_at: '2023-01-01T00:00:00Z',
      reminder_frequency: 'none',
    };

    it('should handle complete interaction lifecycle', async () => {
      const prayerId = 'prayer1';
      signIn();

      const insert = queryMock({ data: { id: 'interaction1' }, error: null });
      const toggleOff = queryMock({ error: null });
      const remove = queryMock({ error: null });
      mockFrom
        .mockReturnValueOnce(queryMock({ data: null, error: null })) // Check existing interaction
        .mockReturnValueOnce(insert) // Create new interaction
        .mockReturnValueOnce(queryMock({ data: { id: 'interaction1' }, error: null })) // Check again
        .mockReturnValueOnce(toggleOff) // Same type again removes it
        .mockReturnValueOnce(remove); // Remove interaction

      await prayerService.interactWithPrayer(prayerId, interaction);
      expect(insert.insert).toHaveBeenCalledWith({
        prayer_id: prayerId,
        user_id: 'user1',
        type: 'LIKE',
        committed_at: interaction.committed_at,
        reminder_frequency: 'none',
      });

      await prayerService.interactWithPrayer(prayerId, interaction);
      expect(toggleOff.delete).toHaveBeenCalled();

      await prayerService.removeInteraction(prayerId, 'LIKE');
      expect(remove.delete).toHaveBeenCalled();
    });

    it('should handle different interaction types', async () => {
      const prayerId = 'prayer1';
      signIn();

      const interactionTypes = ['PRAY', 'LIKE', 'SHARE', 'SAVE'] as const;

      for (const type of interactionTypes) {
        const insert = queryMock({ data: { id: type }, error: null });
        mockFrom
          .mockReturnValueOnce(queryMock({ data: null, error: null }))
          .mockReturnValueOnce(insert);

        await prayerService.interactWithPrayer(prayerId, { ...interaction, type });

        expect(insert.insert).toHaveBeenCalledWith({
          prayer_id: prayerId,
          user_id: 'user1',
          type,
          committed_at: interaction.committed_at,
          reminder_frequency: 'none',
        });
      }
    });
  });

  describe('Prayer Feed Flow', () => {
    it('should fetch and display prayer feed correctly', async () => {
      const mockPrayers: Prayer[] = [
        {
          id: 'prayer1',
          user_id: 'user1',
          text: 'Prayer for peace',
          privacy_level: 'public',
          status: 'open',
          created_at: '2023-01-01T00:00:00Z',
          updated_at: '2023-01-01T00:00:00Z',
        } as Prayer,
        {
          id: 'prayer2',
          user_id: 'user2',
          text: 'Prayer for healing',
          privacy_level: 'public',
          status: 'open',
          created_at: '2023-01-01T01:00:00Z',
          updated_at: '2023-01-01T01:00:00Z',
        } as Prayer,
      ];

      const query = queryMock({ data: mockPrayers, error: null });
      mockFrom.mockReturnValue(query);

      // Test discover feed
      const discoverFeed = await prayerService.fetchPrayers({
        feedType: 'discover',
        page: 1,
        limit: 20,
      });

      expect(discoverFeed).toMatchObject(mockPrayers);
      expect(query.eq).toHaveBeenCalledWith('privacy_level', 'public');

      // Test group feed
      const groupFeed = await prayerService.fetchPrayers({
        feedType: 'discover',
        groupId: 'group1',
        page: 1,
        limit: 20,
      });

      expect(groupFeed).toMatchObject(mockPrayers);
      expect(query.eq).toHaveBeenCalledWith('group_id', 'group1');
    });

    it('should handle pagination correctly', async () => {
      const query = queryMock({ data: [], error: null });
      mockFrom.mockReturnValue(query);

      // Test different pages
      await prayerService.fetchPrayers({
        feedType: 'discover',
        page: 1,
        limit: 10,
      });
      expect(query.range).toHaveBeenCalledWith(0, 9);

      await prayerService.fetchPrayers({
        feedType: 'discover',
        page: 2,
        limit: 10,
      });
      expect(query.range).toHaveBeenCalledWith(10, 19);

      await prayerService.fetchPrayers({
        feedType: 'discover',
        page: 3,
        limit: 5,
      });
      expect(query.range).toHaveBeenCalledWith(10, 14);
    });
  });

  describe('Prayer Search Flow', () => {
    it('should search prayers with various filters', async () => {
      const query = queryMock({ data: [], error: null });
      mockFrom.mockReturnValue(query);

      // Test text search
      await prayerService.searchPrayers('healing', {
        tags: ['health'],
        location: 'New York',
        status: 'open',
      });

      expect(query.textSearch).toHaveBeenCalledWith('text', 'healing', {
        type: 'websearch',
        config: 'english',
      });
      expect(query.contains).toHaveBeenCalledWith('tags', ['health']);
      expect(query.ilike).toHaveBeenCalledWith('location_city', '%New York%');
      expect(query.eq).toHaveBeenCalledWith('status', 'open');
    });

    it('should handle search errors gracefully', async () => {
      mockFrom.mockReturnValue(
        queryMock({ data: null, error: { code: 'PGRST202', message: 'Text search column not found' } })
      );

      await expect(prayerService.searchPrayers('test')).rejects.toThrow('Text search column not found');
    });
  });

  describe('Error Handling Integration', () => {
    const fetchDiscover = () =>
      prayerService.fetchPrayers({ feedType: 'discover', page: 1, limit: 20 });

    it('should handle database connection errors', async () => {
      mockFrom.mockReturnValue(
        queryMock({ data: null, error: { code: 'PGRST301', message: 'Database connection failed' } })
      );

      await expect(fetchDiscover()).rejects.toThrow('Database connection failed');
    });

    it('should handle authentication errors consistently', async () => {
      mockGetUser.mockResolvedValue({
        data: { user: null },
        error: { message: 'Session expired' },
      });

      await expect(
        prayerService.createPrayer({ text: 'Test prayer', privacy_level: 'public' })
      ).rejects.toThrow('Authentication error');
    });

    it('should handle table not found errors (like the prayer_likes error)', async () => {
      mockFrom.mockReturnValue(
        queryMock({
          data: null,
          error: {
            code: 'PGRST205',
            message: "Could not find the table 'public.prayer_likes' in the schema cache",
            hint: "Perhaps you meant the table 'public.prayer_feed'",
          },
        })
      );

      await expect(fetchDiscover()).rejects.toThrow(
        "Could not find the table 'public.prayer_likes' in the schema cache"
      );
    });
  });
});
