/**
 * Database Error Handling Tests
 *
 * Specific tests for database error scenarios to ensure proper error handling
 * and user-friendly error messages.
 */

import { prayerService } from '@/services/api/prayerService';
import { supabase } from '@/config/supabase';
import { CreatePrayerRequest, PrayerInteractionRequest } from '@/types/database.types';
import { queryMock } from '../utils/queryMock';

// Mock Supabase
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

/** Make every query fail with this database error. */
const failWith = (code: string, message: string, hint: string | null = null) =>
  mockFrom.mockReturnValue(
    queryMock({ data: null, error: { code, message, details: null, hint } })
  );

const fetchDiscover = () =>
  prayerService.fetchPrayers({ feedType: 'discover', page: 1, limit: 20 });

const createRequest: CreatePrayerRequest = { text: 'Valid prayer text', privacy_level: 'public' };

const like: PrayerInteractionRequest = {
  type: 'LIKE',
  committed_at: '2023-01-01T00:00:00Z',
  reminder_frequency: 'none',
};

describe('Database Error Handling', () => {
  beforeEach(() => {
    mockFrom.mockReset();
    mockGetUser.mockReset();
    mockGetUser.mockResolvedValue({ data: { user: null }, error: null });
  });

  describe('PGRST Error Codes', () => {
    describe('PGRST205 - Table not found in schema cache', () => {
      it('should handle prayer_likes table error (specific user issue)', async () => {
        const message = "Could not find the table 'public.prayer_likes' in the schema cache";
        failWith('PGRST205', message, "Perhaps you meant the table 'public.prayer_feed'");

        await expect(fetchDiscover()).rejects.toThrow(message);
      });

      it('should handle other table not found errors', async () => {
        const message = "Could not find the table 'public.nonexistent_table' in the schema cache";
        failWith('PGRST205', message);

        await expect(fetchDiscover()).rejects.toThrow(message);
      });
    });

    describe('PGRST202 - Column not found', () => {
      it('should handle column not found errors', async () => {
        const message = "Could not find the column 'nonexistent_column' in the table 'public.prayers'";
        failWith('PGRST202', message);

        await expect(fetchDiscover()).rejects.toThrow(message);
      });

      it('should handle column not found in text search', async () => {
        const message = "Could not find the column 'search_text' in the table 'public.prayers'";
        failWith('PGRST202', message);

        await expect(prayerService.searchPrayers('test query')).rejects.toThrow(message);
      });
    });

    describe('PGRST301 - Table does not exist', () => {
      it('should handle table does not exist errors', async () => {
        failWith('PGRST301', 'relation "nonexistent_table" does not exist');

        await expect(fetchDiscover()).rejects.toThrow('relation "nonexistent_table" does not exist');
      });
    });
  });

  describe('Authentication Errors', () => {
    it('should handle user not authenticated', async () => {
      await expect(prayerService.createPrayer(createRequest)).rejects.toThrow('Not authenticated - no user found');
    });

    it('should handle authentication service errors', async () => {
      mockGetUser.mockResolvedValue({ data: { user: null }, error: { message: 'JWT expired' } });

      await expect(prayerService.createPrayer(createRequest)).rejects.toThrow(
        'Authentication error. Please try again.'
      );
    });

    it('should handle interaction without authentication', async () => {
      await expect(prayerService.interactWithPrayer('prayer1', like)).rejects.toThrow('Not authenticated');
    });
  });

  describe('Data Validation Errors', () => {
    const constraint = 'new row for relation "prayers" violates check constraint "prayers_text_check"';

    it.each(['short', 'a'.repeat(4001)])('should surface the text length constraint (%#)', async (text) => {
      signIn();
      failWith('PGRST204', constraint, 'Text must be between 10 and 4000 characters');

      await expect(prayerService.createPrayer({ ...createRequest, text })).rejects.toThrow(
        `Database operation failed: ${constraint}`
      );
    });

    it('should handle invalid privacy level', async () => {
      signIn();
      failWith('PGRST204', 'invalid input value for enum privacy_level: "invalid"');

      await expect(prayerService.createPrayer(createRequest)).rejects.toThrow(
        'Database operation failed: invalid input value for enum privacy_level: "invalid"'
      );
    });
  });

  describe('Foreign Key Constraint Errors', () => {
    it('should handle invalid group reference', async () => {
      const message = 'insert or update on table "prayers" violates foreign key constraint "prayers_group_id_fkey"';
      signIn();
      failWith('PGRST204', message);

      await expect(
        prayerService.createPrayer({ ...createRequest, group_id: 'nonexistent-group' })
      ).rejects.toThrow(`Database operation failed: ${message}`);
    });

    it('should handle invalid prayer_id in interactions', async () => {
      const message = 'insert or update on table "interactions" violates foreign key constraint "interactions_prayer_id_fkey"';
      signIn();
      mockFrom
        .mockReturnValueOnce(queryMock({ data: null, error: null }))
        .mockReturnValueOnce(
          queryMock({ data: null, error: { code: 'PGRST204', message } })
        );

      await expect(prayerService.interactWithPrayer('nonexistent-prayer', like)).rejects.toThrow(message);
    });
  });

  describe('Network and Connection Errors', () => {
    it('should handle network timeout errors', async () => {
      mockFrom.mockReturnValue(queryMock(new Error('Network timeout')));

      await expect(fetchDiscover()).rejects.toThrow('Network timeout');
    });

    it('should handle connection refused errors', async () => {
      mockFrom.mockReturnValue(queryMock(new Error('Connection refused')));

      await expect(fetchDiscover()).rejects.toThrow('Connection refused');
    });
  });

  describe('Permission and RLS Errors', () => {
    it('should handle insufficient permissions', async () => {
      failWith('PGRST301', 'permission denied for table prayers', 'Check your RLS policies');

      await expect(fetchDiscover()).rejects.toThrow('permission denied for table prayers');
    });

    it('should handle RLS policy violations', async () => {
      const message = 'new row violates row-level security policy for table "prayers"';
      signIn();
      failWith('PGRST301', message);

      await expect(
        prayerService.createPrayer({ ...createRequest, privacy_level: 'private' })
      ).rejects.toThrow(`Database operation failed: ${message}`);
    });
  });

  describe('Error Recovery and Fallbacks', () => {
    it('should log detailed error information for debugging', async () => {
      const consoleSpy = jest.spyOn(console, 'error').mockImplementation();
      const error = {
        code: 'PGRST204',
        message: 'Database error',
        details: 'Detailed error info',
        hint: 'Helpful hint',
      };
      signIn();
      mockFrom.mockReturnValue(queryMock({ data: null, error }));

      await expect(prayerService.createPrayer(createRequest)).rejects.toThrow();

      expect(consoleSpy).toHaveBeenCalledWith('Database error in createPrayer:', error);

      consoleSpy.mockRestore();
    });
  });
});
