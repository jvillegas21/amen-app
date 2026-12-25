import React, { ReactNode } from 'react';
import { render, fireEvent, waitFor, screen } from '@testing-library/react-native';
import EditPrayerScreen from '@/screens/prayer/EditPrayerScreen';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { useAuthStore } from '@/store/auth/authStore';
import { PrayerRepository } from '@/repositories/prayer.repository';
import { ToastProvider } from '@/components/ui';
import { ThemeProvider } from '@/theme/ThemeContext';

// Mock dependencies
jest.mock('@/store/prayer/prayerStore');
jest.mock('@/store/auth/authStore');
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  CommonActions: {
    reset: jest.fn((config) => ({ type: 'RESET', ...config })),
  },
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);
jest.mock('expo-image-picker');
jest.mock('expo-location');

// The providers App.tsx mounts above every screen
const Providers: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <ToastProvider>{children}</ToastProvider>
  </ThemeProvider>
);

describe('EditPrayerScreen - Deletion Flow', () => {
  const mockDeleteOptimistic = jest.fn();
  const mockNavigationDispatch = jest.fn();

  // The screen receives navigation and route as props from the stack navigator
  const renderScreen = () => {
    const props = {
      navigation: {
        navigate: jest.fn(),
        goBack: jest.fn(),
        canGoBack: jest.fn(() => false),
        dispatch: mockNavigationDispatch,
        setOptions: jest.fn(),
      },
      route: { key: 'EditPrayer', name: 'EditPrayer', params: { prayerId: 'prayer-123' } },
    } as unknown as React.ComponentProps<typeof EditPrayerScreen>;
    return render(<EditPrayerScreen {...props} />, { wrapper: Providers });
  };

  const mockPrayer = {
    id: 'prayer-123',
    user_id: 'user-456',
    text: 'Test prayer content',
    privacy_level: 'public' as const,
    location_granularity: 'hidden' as const,
    status: 'open' as const,
    is_anonymous: false,
    tags: ['health_healing'],
    images: [],
    created_at: '2024-01-01T00:00:00Z',
    updated_at: '2024-01-01T00:00:00Z',
    pray_count: 5,
    like_count: 2,
    comment_count: 1,
  };

  /** Opens the confirmation sheet. */
  const pressDelete = () => fireEvent.press(screen.getByText('Delete Prayer'));

  /** Confirms in the sheet. The delete runs once the sheet has closed. */
  const confirmDelete = () => fireEvent.press(screen.getByRole('button', { name: 'Delete' }));

  beforeEach(() => {
    jest.clearAllMocks();

    // Mock prayer store
    (usePrayerStore as unknown as jest.Mock).mockReturnValue({
      prayers: [mockPrayer],
      deletePrayerOptimistic: mockDeleteOptimistic,
      updatePrayer: jest.fn(),
    });

    // Mock auth store
    (useAuthStore as unknown as jest.Mock).mockReturnValue({
      profile: { id: 'user-456', display_name: 'Test User' },
    });
  });

  describe('Optimistic Deletion', () => {
    it('should call deletePrayerOptimistic when delete confirmed', async () => {
      mockDeleteOptimistic.mockResolvedValue(undefined);
      renderScreen();

      pressDelete();

      // The confirmation offers both ways out, and nothing is deleted yet
      expect(screen.getByText('Delete prayer?')).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();
      expect(screen.getByRole('button', { name: 'Delete' })).toBeTruthy();
      expect(mockDeleteOptimistic).not.toHaveBeenCalled();

      confirmDelete();

      await waitFor(() => expect(mockDeleteOptimistic).toHaveBeenCalledWith('prayer-123'));
    });

    it('should navigate immediately after optimistic deletion', async () => {
      mockDeleteOptimistic.mockResolvedValue(undefined);
      renderScreen();

      pressDelete();
      confirmDelete();

      // Navigation follows the store's optimistic removal, not a second wait
      await waitFor(() => {
        expect(mockNavigationDispatch).toHaveBeenCalledWith(
          expect.objectContaining({
            type: 'RESET',
            index: 0,
            routes: [{ name: 'Main', params: { screen: 'Home' } }],
          })
        );
      });
    });

    it('should show success message after navigation completes', async () => {
      mockDeleteOptimistic.mockResolvedValue(undefined);
      renderScreen();

      pressDelete();
      confirmDelete();

      expect(await screen.findByText('Prayer deleted')).toBeTruthy();
      expect(mockNavigationDispatch).toHaveBeenCalledTimes(1);
    });

    it('should show error message if deletion fails', async () => {
      mockDeleteOptimistic.mockRejectedValue(new Error('Network error'));
      renderScreen();

      pressDelete();
      confirmDelete();

      expect(await screen.findByText("Couldn't delete the prayer. Try again.")).toBeTruthy();

      // Verify navigation did NOT happen
      expect(mockNavigationDispatch).not.toHaveBeenCalled();
    });

    it('should not navigate if deletion throws error', async () => {
      mockDeleteOptimistic.mockRejectedValue(new Error('API Error'));
      renderScreen();

      pressDelete();
      confirmDelete();

      await waitFor(() => expect(mockDeleteOptimistic).toHaveBeenCalled());
      // The form is back, with the prayer still in it
      expect(await screen.findByDisplayValue('Test prayer content')).toBeTruthy();
      expect(mockNavigationDispatch).not.toHaveBeenCalled();
    });
  });

  describe('Delete Button Accessibility', () => {
    it('should have proper accessibility labels', () => {
      renderScreen();

      expect(screen.getByRole('button', { name: 'Delete Prayer' })).toBeTruthy();
    });

    it('should show confirmation before deletion', () => {
      renderScreen();

      pressDelete();

      // Verify user must confirm before deletion
      expect(screen.getByText('Delete prayer?')).toBeTruthy();
      expect(screen.getByText(/permanently removes/)).toBeTruthy();
      expect(mockDeleteOptimistic).not.toHaveBeenCalled();
    });

    it('should allow cancellation of deletion', async () => {
      renderScreen();

      pressDelete();
      fireEvent.press(screen.getByRole('button', { name: 'Cancel' }));

      await waitFor(() => expect(screen.queryByText('Delete prayer?')).toBeNull());
      expect(mockDeleteOptimistic).not.toHaveBeenCalled();
      expect(mockNavigationDispatch).not.toHaveBeenCalled();
    });
  });

  describe('Edge Cases', () => {
    it('should handle rapid delete button clicks', async () => {
      mockDeleteOptimistic.mockResolvedValue(undefined);
      renderScreen();

      // Click multiple times rapidly
      pressDelete();
      pressDelete();
      pressDelete();

      // Only one confirmation is shown, and one confirmation deletes once
      expect(screen.getAllByText('Delete prayer?')).toHaveLength(1);
      confirmDelete();
      await waitFor(() => expect(mockNavigationDispatch).toHaveBeenCalled());
      expect(mockDeleteOptimistic).toHaveBeenCalledTimes(1);
    });

    it('should handle prayer not found in store', async () => {
      // Mock empty prayers array
      (usePrayerStore as unknown as jest.Mock).mockReturnValue({
        prayers: [],
        deletePrayerOptimistic: mockDeleteOptimistic,
        updatePrayer: jest.fn(),
      });
      jest.spyOn(PrayerRepository.prototype, 'getPrayerWithDetails').mockResolvedValue(null);

      renderScreen();

      // The screen fetches the prayer, reports it missing and leaves
      expect(await screen.findByText('Prayer not found')).toBeTruthy();
      expect(mockNavigationDispatch).toHaveBeenCalledWith(
        expect.objectContaining({ type: 'RESET' })
      );
    });
  });
});
