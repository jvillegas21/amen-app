/**
 * The answered-prayer journey on the prayer's own screen: the owner marks it
 * answered through a sheet, it is saved, and a celebration shows once.
 */
import React, { ReactNode } from 'react';
import { AccessibilityInfo, Image, Share } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ToastProvider } from '@/components/ui';
import { ReducedMotionProvider } from '@/hooks/useReducedMotion';
import PrayerDetailsScreen from '@/screens/prayer/PrayerDetailsScreen';
import { commentService } from '@/services/api/commentService';
import { prayerService } from '@/services/api/prayerService';
import { useAuthStore } from '@/store/auth/authStore';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { ThemeProvider } from '@/theme/ThemeContext';
import { Comment, Prayer } from '@/types/database.types';

jest.mock('@/config/supabase', () => ({ supabase: {} }));
jest.mock('@/services/api/prayerService');
jest.mock('@/services/api/commentService');
jest.mock('@/services/realtime/prayerRealtimeService', () => ({
  prayerRealtimeService: { subscribeToPrayerFeed: jest.fn(), unsubscribe: jest.fn() },
}));
jest.mock('@/store/auth/authStore');
jest.mock('expo-haptics', () => ({
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  ImpactFeedbackStyle: { Light: 'light' },
  NotificationFeedbackType: { Success: 'success' },
}));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);
jest.mock('@react-navigation/native', () => ({
  ...jest.requireActual('@react-navigation/native'),
  useNavigation: () => ({ navigate: jest.fn(), dispatch: jest.fn(), setOptions: jest.fn() }),
  useRoute: () => ({ params: { prayerId: 'prayer-1' } }),
}));

const mockPrayers = prayerService as jest.Mocked<typeof prayerService>;
const mockComments = commentService as jest.Mocked<typeof commentService>;

const OWNER = 'user-me';
const TESTIMONY = 'The surgery went well. Thank you all.';

const prayer = (overrides: Partial<Prayer> = {}): Prayer => ({
  id: 'prayer-1',
  user_id: OWNER,
  text: 'Please pray for my surgery on Friday.',
  privacy_level: 'public',
  location_granularity: 'hidden',
  status: 'open',
  is_anonymous: false,
  tags: [],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
  user: { id: OWNER, display_name: 'Sam Rivera' },
  pray_count: 3,
  comment_count: 0,
  user_interactions: { isPrayed: false, isSaved: false, isLiked: false, isShared: false },
  ...overrides,
});

const comment = (text: string): Comment => ({
  id: `comment-${text.length}`,
  prayer_id: 'prayer-1',
  user_id: OWNER,
  text,
  is_edited: false,
  created_at: '2026-12-02T10:00:00Z',
  updated_at: '2026-12-02T10:00:00Z',
  user: {
    id: OWNER,
    display_name: 'Sam Rivera',
    location_granularity: 'hidden',
    onboarding_completed: true,
    email_notifications: true,
    push_notifications: true,
    is_verified: false,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: '2026-01-01T00:00:00Z',
  } as Comment['user'],
});

const Providers: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <ReducedMotionProvider>
      <ToastProvider>{children}</ToastProvider>
    </ReducedMotionProvider>
  </ThemeProvider>
);

const storedPrayer = () => usePrayerStore.getState().prayers[0];

/** Renders the screen for a prayer that is in the feed, and waits for it. */
const openPrayer = async (stored: Prayer = prayer(), viewer = OWNER) => {
  (useAuthStore as unknown as jest.Mock).mockReturnValue({ profile: { id: viewer } });
  usePrayerStore.setState({ prayers: [stored], deletingPrayerIds: new Set() });
  const view = render(<PrayerDetailsScreen />, { wrapper: Providers });
  await screen.findByText(stored.text);
  return view;
};

const openSheet = async () => {
  fireEvent.press(screen.getByRole('button', { name: 'Mark as answered' }));
  await screen.findByRole('button', { name: "Yes, it's answered" });
};

const confirm = () => fireEvent.press(screen.getByRole('button', { name: "Yes, it's answered" }));

beforeEach(() => {
  jest.clearAllMocks();
  jest.spyOn(AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
  jest.spyOn(Share, 'share').mockResolvedValue({
    action: Share.sharedAction,
    activityType: undefined,
  });

  // The feed's copy is what the screen shows; a direct read adds nothing here
  mockPrayers.getPrayer.mockRejectedValue(new Error('Prayer not found'));
  // The saved prayer comes back with the anonymity it was stored with
  mockPrayers.updatePrayer.mockImplementation(async (_id, { status }) => ({
    ...storedPrayer(),
    status: status ?? 'open',
  }));
  mockPrayers.interactWithPrayer.mockResolvedValue(undefined);
  mockComments.getPrayerComments.mockResolvedValue([]);
  mockComments.createComment.mockImplementation(async ({ text }) => comment(text));
});

describe('marking a prayer answered', () => {
  it('saves the answer, posts the testimony as a comment and celebrates once', async () => {
    const view = await openPrayer();
    expect(screen.queryByTestId('answered-mark')).toBeNull();

    await openSheet();
    fireEvent.changeText(screen.getByLabelText('Your testimony (optional)'), `  ${TESTIMONY}  `);
    confirm();

    // The celebration, with how many people prayed and both ways on
    expect(await screen.findByText('Prayer answered')).toBeTruthy();
    expect(screen.getByText('3 people prayed with you')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Share the praise' })).toBeTruthy();
    expect(screen.getAllByTestId('celebration-particle').length).toBeGreaterThan(0);

    // Saved, and the testimony is a comment on the prayer
    expect(mockPrayers.updatePrayer).toHaveBeenCalledTimes(1);
    expect(mockPrayers.updatePrayer).toHaveBeenCalledWith('prayer-1', { status: 'answered' });
    expect(mockComments.createComment).toHaveBeenCalledWith({
      prayer_id: 'prayer-1',
      text: TESTIMONY,
    });
    expect(storedPrayer().status).toBe('answered');

    // It stays until the owner leaves it
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 600));
    });
    expect(screen.getByText('Prayer answered')).toBeTruthy();

    fireEvent.press(screen.getByRole('button', { name: 'Done' }));

    expect(screen.queryByText('Prayer answered')).toBeNull();
    expect(screen.getByTestId('answered-mark')).toBeTruthy();
    expect(screen.getByText(TESTIMONY)).toBeTruthy();
    // Nothing left to mark, so it cannot be celebrated twice
    expect(screen.queryByRole('button', { name: 'Mark as answered' })).toBeNull();

    view.rerender(<PrayerDetailsScreen />);
    expect(screen.queryByText('Prayer answered')).toBeNull();
  });

  it('needs no testimony', async () => {
    await openPrayer(prayer({ pray_count: 1 }));

    await openSheet();
    confirm();

    expect(await screen.findByText('1 person prayed with you')).toBeTruthy();
    expect(mockPrayers.updatePrayer).toHaveBeenCalledWith('prayer-1', { status: 'answered' });
    expect(mockComments.createComment).not.toHaveBeenCalled();
  });

  it('rolls back, keeps the sheet and does not celebrate when saving fails', async () => {
    mockPrayers.updatePrayer.mockRejectedValueOnce(new Error('Network request failed'));
    await openPrayer();

    await openSheet();
    fireEvent.changeText(screen.getByLabelText('Your testimony (optional)'), TESTIMONY);
    confirm();

    expect(await screen.findByText(/Couldn't mark this prayer as answered/)).toBeTruthy();
    expect(storedPrayer().status).toBe('open');
    expect(screen.queryByTestId('answered-mark')).toBeNull();
    expect(screen.queryByText('Prayer answered')).toBeNull();
    expect(mockComments.createComment).not.toHaveBeenCalled();
    // What was typed is still there, and so is the way to try again
    expect(screen.getByDisplayValue(TESTIMONY)).toBeTruthy();

    // Closing the sheet after a failure does not celebrate either
    fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByLabelText('Your testimony (optional)')).toBeNull());
    expect(screen.queryByText('Prayer answered')).toBeNull();
    expect(screen.getByRole('button', { name: 'Mark as answered' })).toBeTruthy();

    // Trying again works
    await openSheet();
    confirm();
    expect(await screen.findByText('Prayer answered')).toBeTruthy();
    expect(storedPrayer().status).toBe('answered');
  });

  it('still celebrates when only the testimony could not be posted, and says so after', async () => {
    mockComments.createComment.mockRejectedValueOnce(new Error('Network request failed'));
    await openPrayer();

    await openSheet();
    fireEvent.changeText(screen.getByLabelText('Your testimony (optional)'), TESTIMONY);
    confirm();

    expect(await screen.findByText('Prayer answered')).toBeTruthy();
    expect(storedPrayer().status).toBe('answered');

    fireEvent.press(screen.getByRole('button', { name: 'Done' }));

    expect(await screen.findByText(/Your testimony wasn't posted/)).toBeTruthy();
  });

  it('shares the praise from the celebration, without the author name', async () => {
    await openPrayer(prayer({ is_anonymous: true }));
    await openSheet();
    confirm();
    await screen.findByText('Prayer answered');

    fireEvent.press(screen.getByRole('button', { name: 'Share the praise' }));

    await waitFor(() => expect(Share.share).toHaveBeenCalledTimes(1));
    const { message } = (Share.share as jest.Mock).mock.calls[0][0];
    expect(message).toContain('my prayer was answered');
    expect(message).toContain('Please pray for my surgery on Friday.');
    expect(message).not.toContain('Sam Rivera');
    // The celebration stays until Done
    expect(screen.getByText('Prayer answered')).toBeTruthy();
  });

  it('says so when the device cannot share', async () => {
    (Share.share as jest.Mock).mockRejectedValue(new Error('Share is not supported'));
    await openPrayer();
    await openSheet();
    confirm();
    await screen.findByText('Prayer answered');

    fireEvent.press(screen.getByRole('button', { name: 'Share the praise' }));

    expect(await screen.findByText("Sharing isn't available on this device.")).toBeTruthy();
  });

  it('is static under reduced motion', async () => {
    (AccessibilityInfo.isReduceMotionEnabled as jest.Mock).mockResolvedValue(true);
    await openPrayer();

    await openSheet();
    confirm();

    expect(await screen.findByText('Prayer answered')).toBeTruthy();
    expect(screen.getByText('3 people prayed with you')).toBeTruthy();
    expect(screen.queryAllByTestId('celebration-particle')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Done' })).toBeTruthy();
  });
});

describe('marking an anonymous prayer answered', () => {
  // A testimony is a comment, and a comment carries its author's name
  it('offers no testimony and posts no comment', async () => {
    await openPrayer(prayer({ is_anonymous: true }));

    await openSheet();
    expect(screen.queryByLabelText('Your testimony (optional)')).toBeNull();
    expect(screen.getByText(/A testimony is posted as a comment and would show your name/)).toBeTruthy();
    confirm();

    expect(await screen.findByText('Prayer answered')).toBeTruthy();
    expect(mockPrayers.updatePrayer).toHaveBeenCalledWith('prayer-1', { status: 'answered' });
    expect(storedPrayer().status).toBe('answered');
    expect(mockComments.createComment).not.toHaveBeenCalled();
  });

  it('offers no testimony when the prayer came without the flag', async () => {
    const unflagged = prayer();
    delete (unflagged as Partial<Prayer>).is_anonymous;
    await openPrayer(unflagged);

    await openSheet();

    expect(screen.queryByLabelText('Your testimony (optional)')).toBeNull();
  });

  it('says so and keeps the sheet when saving fails', async () => {
    mockPrayers.updatePrayer.mockRejectedValueOnce(new Error('Network request failed'));
    await openPrayer(prayer({ is_anonymous: true }));

    await openSheet();
    confirm();

    expect(await screen.findByText(/Couldn't mark this prayer as answered/)).toBeTruthy();
    expect(storedPrayer().status).toBe('open');
    expect(screen.queryByText('Prayer answered')).toBeNull();
    expect(screen.getByRole('button', { name: "Yes, it's answered" })).toBeTruthy();
  });

  it('posts no testimony from the store either, whatever it is handed', async () => {
    usePrayerStore.setState({ prayers: [prayer({ is_anonymous: true })] });
    mockPrayers.updatePrayer.mockResolvedValue(
      prayer({ is_anonymous: true, status: 'answered' })
    );

    const result = await usePrayerStore.getState().markPrayerAnswered('prayer-1', TESTIMONY);

    expect(storedPrayer().status).toBe('answered');
    expect(mockComments.createComment).not.toHaveBeenCalled();
    expect(result).toEqual({ testimonyFailed: false });
  });

  it('posts no testimony when the saved prayer does not come back', async () => {
    usePrayerStore.setState({ prayers: [prayer()] });
    mockPrayers.updatePrayer.mockResolvedValue(null as never);

    const result = await usePrayerStore.getState().markPrayerAnswered('prayer-1', TESTIMONY);

    expect(storedPrayer().status).toBe('answered');
    expect(mockComments.createComment).not.toHaveBeenCalled();
    expect(result).toEqual({ testimonyFailed: false });
  });

  it('posts the testimony of a named prayer from the store', async () => {
    usePrayerStore.setState({ prayers: [prayer()] });

    const result = await usePrayerStore.getState().markPrayerAnswered('prayer-1', TESTIMONY);

    expect(mockComments.createComment).toHaveBeenCalledWith({
      prayer_id: 'prayer-1',
      text: TESTIMONY,
    });
    expect(result.testimony?.text).toBe(TESTIMONY);
  });
});

describe('who can mark a prayer answered', () => {
  it('gives someone else no control', async () => {
    await openPrayer(prayer(), 'user-someone-else');

    expect(screen.queryByRole('button', { name: 'Mark as answered' })).toBeNull();
    expect(screen.queryByText('Prayer answered')).toBeNull();
  });

  it('gives nobody a control for an anonymous prayer that came without an author', async () => {
    const anonymous = prayer({ is_anonymous: true, user: undefined });
    (anonymous as { user_id: string | null }).user_id = null;
    await openPrayer(anonymous, 'user-someone-else');

    expect(screen.getByText('Anonymous')).toBeTruthy();
    expect(screen.queryByText('Sam Rivera')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Mark as answered' })).toBeNull();
  });

  it('shows an answered prayer with its mark, no control and no celebration', async () => {
    await openPrayer(prayer({ status: 'answered' }));

    expect(screen.getByTestId('answered-mark')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Mark as answered' })).toBeNull();
    expect(screen.queryByText('Prayer answered')).toBeNull();
  });
});

describe('comments on a prayer', () => {
  it('posts a comment and shows it', async () => {
    await openPrayer();

    fireEvent.changeText(screen.getByLabelText('Add a comment'), 'Praying for you.');
    fireEvent.press(screen.getByRole('button', { name: 'Post comment' }));

    expect(await screen.findByText('Praying for you.')).toBeTruthy();
    expect(mockComments.createComment).toHaveBeenCalledWith({
      prayer_id: 'prayer-1',
      text: 'Praying for you.',
    });
    expect(screen.getByLabelText('Add a comment').props.value).toBe('');
    // The feed's count follows
    await waitFor(() => expect(storedPrayer().comment_count).toBe(1));
  });

  it('keeps what was typed and says so when posting fails', async () => {
    mockComments.createComment.mockRejectedValueOnce(new Error('Network request failed'));
    await openPrayer();

    fireEvent.changeText(screen.getByLabelText('Add a comment'), 'Praying for you.');
    fireEvent.press(screen.getByRole('button', { name: 'Post comment' }));

    expect(await screen.findByText("Couldn't post your comment. Try again.")).toBeTruthy();
    expect(screen.getByDisplayValue('Praying for you.')).toBeTruthy();
  });

  it('says the comment is not allowed when the server refuses it', async () => {
    // The database refuses a comment by the author of an anonymous prayer
    mockComments.createComment.mockRejectedValueOnce({
      code: '42501',
      message: 'new row violates row-level security policy for table "comments"',
    });
    await openPrayer(prayer(), 'user-someone-else');

    fireEvent.changeText(screen.getByLabelText('Add a comment'), 'Praying for you.');
    fireEvent.press(screen.getByRole('button', { name: 'Post comment' }));

    expect(await screen.findByText("You can't comment on this prayer.")).toBeTruthy();
    expect(screen.queryByText("Couldn't post your comment. Try again.")).toBeNull();
    expect(screen.queryByText('Praying for you.')).toBeNull();
    expect(screen.getByDisplayValue('Praying for you.')).toBeTruthy();
  });

  it('does not show a comment twice when it also arrives live', async () => {
    await openPrayer();
    const live = mockComments.subscribeToComments.mock.calls[0][1];

    fireEvent.changeText(screen.getByLabelText('Add a comment'), 'Praying for you.');
    fireEvent.press(screen.getByRole('button', { name: 'Post comment' }));
    await screen.findByText('Praying for you.');
    act(() => live(comment('Praying for you.')));

    expect(screen.getAllByText('Praying for you.')).toHaveLength(1);
  });

  describe('on an anonymous prayer', () => {
    it('gives its owner no way to comment, and says why', async () => {
      await openPrayer(prayer({ is_anonymous: true }));

      expect(screen.queryByLabelText('Add a comment')).toBeNull();
      expect(screen.queryByRole('button', { name: 'Post comment' })).toBeNull();
      expect(screen.getByText(/A comment would show your name/)).toBeTruthy();
    });

    it('tells its owner why when they press Comment on the card', async () => {
      await openPrayer(prayer({ is_anonymous: true }));
      expect(screen.getAllByText(/A comment would show your name/)).toHaveLength(1);

      fireEvent.press(screen.getByRole('button', { name: 'Comment on prayer' }));

      // The note under the comments, and now a message where the press happened
      expect(screen.getAllByText(/A comment would show your name/)).toHaveLength(2);
    });

    it('gives its owner no way to comment when the prayer came without the flag', async () => {
      const unflagged = prayer();
      delete (unflagged as Partial<Prayer>).is_anonymous;
      await openPrayer(unflagged);

      expect(screen.queryByLabelText('Add a comment')).toBeNull();
    });

    it('lets everyone else comment', async () => {
      await openPrayer(prayer({ is_anonymous: true }), 'user-someone-else');

      fireEvent.changeText(screen.getByLabelText('Add a comment'), 'Praying for you.');
      fireEvent.press(screen.getByRole('button', { name: 'Post comment' }));

      expect(await screen.findByText('Praying for you.')).toBeTruthy();
      expect(screen.queryByText(/A comment would show your name/)).toBeNull();
    });

    it('does not put the name or picture of its author on a comment they wrote', async () => {
      const earlier = comment('Thank you all for praying.');
      earlier.user = { ...earlier.user!, avatar_url: 'https://example.com/sam.jpg' };
      mockComments.getPrayerComments.mockResolvedValue([earlier]);
      await openPrayer(prayer({ is_anonymous: true }));

      expect(await screen.findByText('Thank you all for praying.')).toBeTruthy();
      expect(screen.queryByText('Sam Rivera')).toBeNull();
      expect(screen.queryByText('SR', { includeHiddenElements: true })).toBeNull();
      expect(
        screen.UNSAFE_queryAllByType(Image).map((image) => image.props.source?.uri)
      ).not.toContain('https://example.com/sam.jpg');
    });

    it('keeps the name of anyone else who commented', async () => {
      const other = comment('Praying with you.');
      other.user_id = 'user-lee';
      other.user = { ...other.user!, id: 'user-lee', display_name: 'Lee Park' };
      mockComments.getPrayerComments.mockResolvedValue([other]);
      await openPrayer(prayer({ is_anonymous: true }));

      expect(await screen.findByText('Lee Park')).toBeTruthy();
    });
  });
});

describe('praying from the prayer screen', () => {
  it('counts a double tap once, and holds Save until it is done', async () => {
    let finish: () => void = () => undefined;
    mockPrayers.interactWithPrayer.mockReturnValue(
      new Promise<void>((resolve) => (finish = resolve))
    );
    await openPrayer(prayer(), 'user-someone-else');

    fireEvent.press(screen.getByRole('button', { name: 'Pray for this' }));
    fireEvent.press(screen.getByRole('button', { name: 'You prayed for this' }));
    fireEvent.press(screen.getByRole('button', { name: 'Save prayer' }));

    await waitFor(() => expect(mockPrayers.interactWithPrayer).toHaveBeenCalledTimes(1));
    await act(async () => finish());

    expect(mockPrayers.interactWithPrayer).toHaveBeenCalledTimes(1);
    expect(mockPrayers.interactWithPrayer).toHaveBeenCalledWith('prayer-1', { type: 'PRAY' });
    expect(storedPrayer().pray_count).toBe(4);
    expect(storedPrayer().user_interactions?.isSaved).toBe(false);
  });
});
