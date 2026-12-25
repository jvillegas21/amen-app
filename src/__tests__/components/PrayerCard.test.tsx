import React from 'react';
import { render, fireEvent } from '@testing-library/react-native';
import PrayerCard from '@/components/prayer/PrayerCard';
import { ThemeProvider } from '@/theme/ThemeContext';
import { Prayer } from '@/types/database.types';

const mockPrayer: Prayer = {
  id: '1',
  user_id: 'user1',
  text: 'Test prayer request',
  privacy_level: 'public',
  location_granularity: 'hidden',
  is_anonymous: false,
  status: 'open',
  user: {
    id: 'user1',
    display_name: 'Test User',
    avatar_url: 'https://example.com/avatar.jpg',
  },
  created_at: '2024-01-01T00:00:00Z',
  updated_at: '2024-01-01T00:00:00Z',
  pray_count: 5,
  comment_count: 2,
  tags: ['healing', 'family'],
};

describe('PrayerCard', () => {
  const mockOnPress = jest.fn();
  const mockOnPray = jest.fn();
  const mockOnComment = jest.fn();
  const mockOnShare = jest.fn();

  const renderCard = (prayer: Prayer = mockPrayer) =>
    render(
      <PrayerCard
        prayer={prayer}
        onPress={mockOnPress}
        onPrayPress={mockOnPray}
        onCommentPress={mockOnComment}
        onSharePress={mockOnShare}
      />,
      { wrapper: ThemeProvider }
    );

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('renders prayer text correctly', () => {
    const { getByText } = renderCard();

    expect(getByText('Test prayer request')).toBeTruthy();
  });

  it('renders user information correctly', () => {
    const { getByText } = renderCard();

    expect(getByText('Test User')).toBeTruthy();
  });

  it('renders interaction counts correctly', () => {
    const { getByText } = renderCard();

    expect(getByText('5')).toBeTruthy(); // prayer count
    expect(getByText('2')).toBeTruthy(); // comment count
    expect(getByText('Share')).toBeTruthy(); // shares are not counted on the card
  });

  it('calls onPrayPress when pray button is pressed', () => {
    const { getByLabelText } = renderCard();

    fireEvent.press(getByLabelText('Pray for this'));
    expect(mockOnPray).toHaveBeenCalledTimes(1);
  });

  it('calls onCommentPress when comment button is pressed', () => {
    const { getByLabelText } = renderCard();

    fireEvent.press(getByLabelText('Comment on prayer, 2 comments'));
    expect(mockOnComment).toHaveBeenCalledTimes(1);
  });

  it('calls onSharePress when share button is pressed', () => {
    const { getByLabelText } = renderCard();

    fireEvent.press(getByLabelText('Share prayer'));
    expect(mockOnShare).toHaveBeenCalledTimes(1);
  });

  it('renders tags correctly', () => {
    const { getByText } = renderCard();

    expect(getByText('#healing')).toBeTruthy();
    expect(getByText('#family')).toBeTruthy();
  });

  it('shows anonymous indicator when prayer is anonymous', () => {
    const { getByText, queryByText } = renderCard({ ...mockPrayer, is_anonymous: true });

    expect(getByText('Anonymous')).toBeTruthy();
    expect(queryByText('Test User')).toBeNull();
  });

  describe('what the card gives away', () => {
    // No picture, so the avatar falls back to what the card passes as the name
    const withoutPicture: Prayer = {
      ...mockPrayer,
      user: { id: 'user1', display_name: 'Test User' },
    };

    it('shows the initials of a named author who has no picture', () => {
      const { getByText } = renderCard(withoutPicture);

      // The avatar is decorative, so it is hidden from assistive technology
      expect(getByText('TU', { includeHiddenElements: true })).toBeTruthy();
    });

    it('shows no initials and no name in any label for an anonymous prayer', () => {
      const { queryByText, queryByLabelText, getByLabelText } = renderCard({
        ...withoutPicture,
        is_anonymous: true,
      });

      expect(queryByText('TU', { includeHiddenElements: true })).toBeNull();
      expect(queryByLabelText(/Test User/)).toBeNull();
      expect(getByLabelText(/^Prayer by Anonymous/)).toBeTruthy();
    });

    it('gives an anonymous prayer no way to the author', () => {
      const { getAllByRole } = renderCard({ ...withoutPicture, is_anonymous: true });

      // The prayer itself, pray, comment and share: nothing that opens a profile
      expect(getAllByRole('button')).toHaveLength(4);
    });

    it('shows the city only when the location is not hidden', () => {
      const shown = renderCard({
        ...mockPrayer,
        location_city: 'Lisbon',
        location_granularity: 'city',
      });
      expect(shown.getByText('Lisbon')).toBeTruthy();
      shown.unmount();

      const hidden = renderCard({
        ...mockPrayer,
        location_city: 'Lisbon',
        location_granularity: 'hidden',
      });
      expect(hidden.queryByText('Lisbon')).toBeNull();
    });
  });

  it('ignores a second tap on Pray while the first is being saved', () => {
    const { getByLabelText } = render(
      <PrayerCard
        prayer={mockPrayer}
        onPrayPress={mockOnPray}
        onCommentPress={mockOnComment}
        onSharePress={mockOnShare}
        isPraying
      />,
      { wrapper: ThemeProvider }
    );

    fireEvent.press(getByLabelText('Pray for this'));

    expect(mockOnPray).not.toHaveBeenCalled();
  });
});
