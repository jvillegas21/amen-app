/**
 * What the create and edit screens send for a prayer: who can see it, whether
 * it is anonymous, and how much of the author's location.
 */
import React, { ReactNode } from 'react';
import { Switch } from 'react-native';
import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ToastProvider } from '@/components/ui';
import CreatePrayerScreen from '@/screens/prayer/CreatePrayerScreen';
import EditPrayerScreen from '@/screens/prayer/EditPrayerScreen';
import { useAuthStore } from '@/store/auth/authStore';
import { usePrayerStore } from '@/store/prayer/prayerStore';
import { ThemeProvider } from '@/theme/ThemeContext';
import { Prayer } from '@/types/database.types';

jest.mock('@/store/prayer/prayerStore');
jest.mock('@/store/auth/authStore');
jest.mock('@/hooks/useAIIntegration', () => ({
  useAIIntegration: () => ({
    suggestions: [],
    isLoadingSuggestions: false,
    generateSuggestions: jest.fn(),
    isConfigured: false,
  }),
}));
jest.mock('@/services/api/imageUploadService', () => ({ imageUploadService: {} }));
jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);
jest.mock('expo-location', () => ({
  requestForegroundPermissionsAsync: jest.fn(() => Promise.resolve({ status: 'granted' })),
  getCurrentPositionAsync: jest.fn(() =>
    Promise.resolve({ coords: { latitude: 38.7223, longitude: -9.1393 } })
  ),
  reverseGeocodeAsync: jest.fn(() => Promise.resolve([{ city: 'Lisbon' }])),
}));

const PRAYER_TEXT = 'Please pray for my interview on Monday.';

const mockCreate = jest.fn();
const mockUpdate = jest.fn();

const Providers: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <ToastProvider>{children}</ToastProvider>
  </ThemeProvider>
);

const navigation = {
  navigate: jest.fn(),
  goBack: jest.fn(),
  canGoBack: jest.fn(() => true),
  dispatch: jest.fn(),
  setOptions: jest.fn(),
};

const renderCreate = (groupId?: string) => {
  const props = {
    navigation,
    route: { key: 'CreatePrayer', name: 'CreatePrayer', params: groupId ? { groupId } : {} },
  } as unknown as React.ComponentProps<typeof CreatePrayerScreen>;
  return render(<CreatePrayerScreen {...props} />, { wrapper: Providers });
};

const stored: Prayer = {
  id: 'prayer-1',
  user_id: 'user-me',
  text: PRAYER_TEXT,
  privacy_level: 'public',
  location_city: 'Lisbon',
  location_lat: 38.7,
  location_lon: -9.1,
  location_granularity: 'city',
  status: 'open',
  is_anonymous: false,
  tags: [],
  images: [],
  created_at: '2026-12-01T10:00:00Z',
  updated_at: '2026-12-01T10:00:00Z',
};

const renderEdit = () => {
  const props = {
    navigation,
    route: { key: 'EditPrayer', name: 'EditPrayer', params: { prayerId: 'prayer-1' } },
  } as unknown as React.ComponentProps<typeof EditPrayerScreen>;
  return render(<EditPrayerScreen {...props} />, { wrapper: Providers });
};

const audience = (label: string) => screen.getByRole('radio', { name: new RegExp(`^${label}\\.`) });
const anonymousSwitch = () => screen.getByLabelText('Post anonymously');

/** Writes the prayer, shares it, and returns what the screen asked the store to create. */
const share = async () => {
  fireEvent.changeText(screen.getByLabelText('Your prayer'), PRAYER_TEXT);
  fireEvent.press(screen.getByRole('button', { name: 'Share prayer' }));
  await waitFor(() => expect(mockCreate).toHaveBeenCalledTimes(1));
  return mockCreate.mock.calls[0][0];
};

beforeEach(() => {
  jest.clearAllMocks();
  mockCreate.mockResolvedValue(stored);
  mockUpdate.mockResolvedValue(undefined);
  (usePrayerStore as unknown as jest.Mock).mockReturnValue({
    prayers: [stored],
    createPrayer: mockCreate,
    updatePrayer: mockUpdate,
    deletePrayerOptimistic: jest.fn(),
  });
  (useAuthStore as unknown as jest.Mock).mockReturnValue({ profile: { id: 'user-me' } });
});

describe('who a new prayer is for', () => {
  it('is for everyone by default, with no group audience on offer', async () => {
    renderCreate();

    expect(audience('Everyone')).toBeChecked();
    expect(screen.queryByRole('radio', { name: /^This group\./ })).toBeNull();

    expect(await share()).toMatchObject({ privacy_level: 'public', is_anonymous: false });
  });

  it('is for the group by default when written inside a group', async () => {
    renderCreate('group-1');

    expect(audience('This group')).toBeChecked();
    expect(audience('Everyone')).not.toBeChecked();

    expect(await share()).toMatchObject({ privacy_level: 'groups', group_id: 'group-1' });
  });
});

describe('anonymous and friends only', () => {
  it('does not offer Friends for an anonymous prayer', async () => {
    renderCreate();

    fireEvent(anonymousSwitch(), 'valueChange', true);

    expect(audience('Friends')).toBeDisabled();
    expect(screen.getByText('Not available for an anonymous prayer')).toBeTruthy();

    fireEvent.press(audience('Friends'));
    expect(audience('Friends')).not.toBeChecked();

    expect(await share()).toMatchObject({ privacy_level: 'public', is_anonymous: true });
  });

  it('does not offer anonymous for a prayer shared with friends only', async () => {
    renderCreate();
    // The host switch of the test renderer does not carry `disabled`
    const switchDisabled = () => screen.UNSAFE_getByType(Switch).props.disabled;
    expect(switchDisabled()).toBe(false);

    fireEvent.press(audience('Friends'));

    expect(audience('Friends')).toBeChecked();
    expect(switchDisabled()).toBe(true);
    expect(screen.getByText('Not available for a prayer shared with friends only')).toBeTruthy();

    expect(await share()).toMatchObject({ privacy_level: 'friends', is_anonymous: false });
  });
});

describe('the location of a prayer', () => {
  it('sends the city of a new prayer and never the coordinates', async () => {
    renderCreate();

    fireEvent.press(screen.getByRole('button', { name: 'Add my city' }));
    expect(await screen.findByText('Lisbon')).toBeTruthy();

    const sent = await share();
    expect(sent).toEqual({
      text: PRAYER_TEXT,
      privacy_level: 'public',
      is_anonymous: false,
      tags: [],
      images: [],
      location_city: 'Lisbon',
      location_granularity: 'city',
    });
    expect(Object.keys(sent)).not.toEqual(expect.arrayContaining(['location_lat']));
    expect(Object.keys(sent)).not.toEqual(expect.arrayContaining(['location_lon']));
    expect(JSON.stringify(sent)).not.toMatch(/38\.7|9\.1/);
  });

  it('hides the location of a new prayer that has no city', async () => {
    renderCreate();

    const sent = await share();

    expect(sent.location_granularity).toBe('hidden');
    expect(sent.location_city).toBeUndefined();
  });

  it('clears the stored city when it is removed from a prayer', async () => {
    renderEdit();

    fireEvent.press(screen.getByRole('button', { name: 'Remove city' }));
    fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    const [id, sent] = mockUpdate.mock.calls[0];
    expect(id).toBe('prayer-1');
    // Null, not undefined: a key that is left out keeps the stored city
    expect(sent.location_city).toBeNull();
    expect(sent.location_granularity).toBe('hidden');
  });

  it('keeps the city of an edited prayer and never sends coordinates', async () => {
    renderEdit();

    fireEvent.press(screen.getByRole('button', { name: 'Save changes' }));

    await waitFor(() => expect(mockUpdate).toHaveBeenCalledTimes(1));
    const sent = mockUpdate.mock.calls[0][1];
    expect(sent).toEqual({
      text: PRAYER_TEXT,
      privacy_level: 'public',
      is_anonymous: false,
      tags: [],
      images: [],
      location_city: 'Lisbon',
      location_granularity: 'city',
    });
    expect(Object.keys(sent)).not.toEqual(expect.arrayContaining(['location_lat']));
    expect(Object.keys(sent)).not.toEqual(expect.arrayContaining(['location_lon']));
  });
});
