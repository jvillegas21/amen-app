/**
 * Signing out with no connection, against the real Supabase auth client: the
 * session must be gone from this device before any request is sent, and stay
 * gone when every request fails.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { supabase } from '@/config/supabase';
import { authService } from '@/services/auth/authService';

// The key supabase-js derives from the project URL. Under Jest that is the
// placeholder src/config/supabase.ts uses when no project is configured.
const SESSION_KEY = 'sb-localhost-auth-token';
const USER_ID = '11111111-1111-4111-8111-111111111111';

const storedSession = (expiresInSeconds: number) => ({
  access_token: 'access-token-ana',
  refresh_token: 'refresh-token-ana',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + expiresInSeconds,
  user: { id: USER_ID, email: 'ana@example.com', aud: 'authenticated' },
});

interface SeenRequest {
  url: string;
  method: string;
  authorization: string | null;
  /** What this device still held when the request was sent. */
  sessionOnDevice: string | null;
}

let requests: SeenRequest[];
const realFetch = global.fetch;

/** Runs the sign-out through every retry and back-off of the app's fetch. */
const signOutOffline = async () => {
  const signingOut = authService.signOut();
  await jest.advanceTimersByTimeAsync(5 * 60 * 1000);
  await signingOut;
};

describe('Sign-out with no connection', () => {
  beforeAll(() => {
    supabase.auth.stopAutoRefresh();
  });

  beforeEach(async () => {
    jest.useFakeTimers();
    requests = [];
    global.fetch = jest.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      requests.push({
        url: String(input),
        method: init?.method ?? 'GET',
        authorization: new Headers(init?.headers).get('Authorization'),
        sessionOnDevice: await AsyncStorage.getItem(SESSION_KEY),
      });
      throw new TypeError('Network request failed');
    }) as typeof fetch;
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(storedSession(3600)));
  });

  afterEach(() => {
    jest.useRealTimers();
    global.fetch = realFetch;
  });

  it('starts from a session the client can read', async () => {
    const { data } = await supabase.auth.getSession();

    expect(data.session?.user.id).toBe(USER_ID);
  });

  it('removes the session from this device before it sends anything', async () => {
    await signOutOffline();

    expect(requests.length).toBeGreaterThan(0);
    expect(requests.filter((request) => request.sessionOnDevice !== null)).toEqual([]);
  });

  it('leaves no session behind when every request fails', async () => {
    await signOutOffline();

    const { data } = await supabase.auth.getSession();
    expect(data.session).toBeNull();
    expect(await AsyncStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('leaves no session behind when the stored one had expired', async () => {
    await AsyncStorage.setItem(SESSION_KEY, JSON.stringify(storedSession(-60)));

    await signOutOffline();

    const { data } = await supabase.auth.getSession();
    expect(data.session).toBeNull();
    expect(await AsyncStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('still tries the server: the session is revoked and the push token cleared as that user', async () => {
    await signOutOffline();

    const logout = requests.find((request) => request.url.includes('/auth/v1/logout'));
    const tokenClear = requests.find((request) => request.url.includes('/rest/v1/profile_private'));
    expect(logout).toMatchObject({ method: 'POST', authorization: 'Bearer access-token-ana' });
    expect(tokenClear).toMatchObject({ method: 'PATCH', authorization: 'Bearer access-token-ana' });
    expect(tokenClear?.url).toContain(`id=eq.${USER_ID}`);
  });

  it('reports that the session ended', async () => {
    const onSignedOut = jest.fn();
    const { data } = authService.onSignedOut(onSignedOut);

    await signOutOffline();
    data.subscription.unsubscribe();

    expect(onSignedOut).toHaveBeenCalledTimes(1);
  });
});
