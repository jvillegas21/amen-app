/**
 * Integration test for the services and architecture
 * This test verifies that all major services are properly configured
 */

import { aiService } from '@/services/aiService';
import { ErrorBoundary } from '@/components/ErrorBoundary';

// Mock Supabase
jest.mock('@/config/supabase', () => ({
  supabase: {
    auth: {
      getUser: jest.fn(() => Promise.resolve({ data: { user: null } })),
      getSession: jest.fn(() => Promise.resolve({ data: { session: null } })),
    },
    from: jest.fn(() => ({
      insert: jest.fn(() => ({ select: jest.fn(() => ({ single: jest.fn() })) })),
      select: jest.fn(() => ({ eq: jest.fn() })),
    })),
  },
}));

describe('Services Integration', () => {
  describe('AI Service', () => {
    it('should be properly configured', () => {
      expect(aiService).toBeDefined();
      expect(typeof aiService.getConfigurationStatus).toBe('function');
      expect(typeof aiService.isConfigured).toBe('function');

      const status = aiService.getConfigurationStatus();
      expect(status).toHaveProperty('configured');
      expect(status).toHaveProperty('message');
    });

    it('should report Bible study generation as unavailable without an API key', async () => {
      const result = await aiService.generateBibleStudy('Test prayer', 'faith');

      expect(result).toEqual({ success: false, error: 'OpenAI API key not configured' });
    });
  });
});

describe('Architecture Integrity', () => {
  it('should have proper error boundaries', () => {
    expect(ErrorBoundary).toBeDefined();
    expect(typeof ErrorBoundary).toBe('function');
  });
});
