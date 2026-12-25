/**
 * Sign-up, email confirmation, onboarding and the auth error paths, through the
 * real navigators, screens, store and services. Only the Supabase client and
 * the signed-in app behind the gate are replaced.
 */
import React, { ReactNode } from 'react';
import { StyleSheet } from 'react-native';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { ToastProvider } from '@/components/ui';
import { supabase } from '@/config/supabase';
import RootNavigator from '@/navigation/RootNavigator';
import { authService } from '@/services/auth/authService';
import { useAuthStore } from '@/store/auth/authStore';
import { ThemeProvider } from '@/theme/ThemeContext';

jest.mock('react-native-safe-area-context', () =>
  jest.requireActual('react-native-safe-area-context/jest/mock').default
);

jest.mock('@/navigation/MainNavigator', () => {
  const { Text } = jest.requireActual('react-native');
  return () => <Text>Home feed</Text>;
});

jest.mock('@/config/supabase', () => ({
  supabase: {
    auth: {
      getSession: jest.fn(),
      getUser: jest.fn(),
      signUp: jest.fn(),
      signInWithPassword: jest.fn(),
      signOut: jest.fn(),
      verifyOtp: jest.fn(),
      resend: jest.fn(),
      resetPasswordForEmail: jest.fn(),
    },
    from: jest.fn(),
  },
}));

type Row = Record<string, unknown>;

const user = { id: 'user-1', email: 'ana@example.com', user_metadata: { display_name: 'Ana Lima' } };
const session = { access_token: 'token', user };
const onboardedProfile = { id: user.id, display_name: 'Ana Lima', onboarding_completed: true };

const auth = supabase.auth as unknown as Record<string, jest.Mock>;
const from = supabase.from as unknown as jest.Mock;

/** What the fake database holds, and what was written to it. */
let db: { profile: Row | null; profileError: Row | null; writes: { table: string; values: Row }[] };

const table = (name: string) => {
  const result = () =>
    name === 'profiles' && db.profileError
      ? { data: null, error: db.profileError }
      : { data: name === 'profiles' ? db.profile : null, error: null };
  const chain = {
    select: () => chain,
    eq: () => chain,
    setHeader: () => chain,
    insert: (values: Row) => {
      db.writes.push({ table: name, values });
      if (name === 'profiles' && !db.profileError) db.profile = { ...values };
      return chain;
    },
    update: (values: Row) => {
      db.writes.push({ table: name, values });
      if (name === 'profiles' && !db.profileError) db.profile = { ...db.profile, ...values };
      return chain;
    },
    maybeSingle: () => Promise.resolve(result()),
    single: () => Promise.resolve(result()),
    then: (resolve: (value: unknown) => unknown) => Promise.resolve(result()).then(resolve),
  };
  return chain;
};

const Providers: React.FC<{ children: ReactNode }> = ({ children }) => (
  <ThemeProvider>
    <ToastProvider>{children}</ToastProvider>
  </ThemeProvider>
);

const renderApp = () => render(<RootNavigator />, { wrapper: Providers });
const press = (name: string) => fireEvent.press(screen.getByRole('button', { name }));
const type = (label: string, value: string) => fireEvent.changeText(screen.getByLabelText(label), value);

const fillSignUp = async () => {
  press('Get started');
  await screen.findByText('Create your account');
  type('Name', 'Ana Lima');
  type('Email', 'ana@example.com');
  type('Password', 'correct horse');
  press('Create account');
};

const finishOnboarding = async () => {
  await screen.findByText('How Amen works');
  press('Continue');
  await screen.findByText('Set up your profile');
  expect(screen.getByLabelText('Name').props.value).toBe('Ana Lima');
  press('Continue');
  await screen.findByText('See prayers near you');
  press('Not now');
  await screen.findByText('Know when someone prays for you');
  press('Not now');
};

// The clock the app sees. It keeps running, and the tests can move it forward.
const realNow = Date.now.bind(Date);
let clockOffset = 0;
const advanceClock = (seconds: number) => {
  clockOffset += seconds * 1000;
};
beforeAll(() => {
  jest.spyOn(Date, 'now').mockImplementation(() => realNow() + clockOffset);
});
afterAll(() => {
  jest.restoreAllMocks();
});

const rateLimited = () =>
  Object.assign(new Error('For security purposes, you can only request this after 60 seconds.'), {
    code: 'over_email_send_rate_limit',
  });
const networkError = () => new Error('Network request failed');

beforeEach(() => {
  // Long enough for every wait a previous test started to be over
  advanceClock(3600);
  db = { profile: null, profileError: null, writes: [] };
  Object.values(auth).forEach((mock) => mock.mockReset());
  from.mockReset();
  from.mockImplementation(table);
  auth.getSession.mockResolvedValue({ data: { session: null }, error: null });
  auth.getUser.mockResolvedValue({ data: { user }, error: null });
  auth.signOut.mockResolvedValue({ error: null });
  auth.resend.mockResolvedValue({ data: {}, error: null });
  useAuthStore.setState({
    user: null,
    session: null,
    profile: null,
    profileLoadFailed: false,
    isAuthenticated: false,
    isOnboardingComplete: false,
    isLoading: false,
    signOutIncomplete: false,
    error: null,
  });
});

describe('Welcome', () => {
  it('names the app Amen and shows the idea in three steps', async () => {
    renderApp();

    expect(await screen.findByText('Amen')).toBeTruthy();
    expect(screen.getByText('Shared')).toBeTruthy();
    expect(screen.getByText('Prayed for')).toBeTruthy();
    expect(screen.getByText('Answered')).toBeTruthy();
    expect(screen.queryByText(/Amenity/)).toBeNull();
  });
});

describe('Sign-up', () => {
  it('asks for the emailed code, then onboards the new user to Home', async () => {
    auth.signUp.mockResolvedValue({ data: { user, session: null }, error: null });
    auth.verifyOtp.mockResolvedValue({ data: { user, session }, error: null });
    renderApp();
    await screen.findByText('Amen');

    await fillSignUp();

    expect(await screen.findByText('Check your email')).toBeTruthy();
    expect(screen.getByText(/ana@example\.com/)).toBeTruthy();
    expect(auth.signUp).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ana@example.com', password: 'correct horse' })
    );

    type('6-digit code', '123 456');
    press('Confirm email');
    await finishOnboarding();

    expect(await screen.findByText('Home feed')).toBeTruthy();
    expect(auth.verifyOtp).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ana@example.com', token: '123456' })
    );
    expect(db.profile).toMatchObject({ display_name: 'Ana Lima', onboarding_completed: true });
  });

  it('skips the code when sign-up returns a session', async () => {
    auth.signUp.mockResolvedValue({ data: { user, session }, error: null });
    renderApp();
    await screen.findByText('Amen');

    await fillSignUp();
    await finishOnboarding();

    expect(await screen.findByText('Home feed')).toBeTruthy();
    expect(screen.queryByText('Check your email')).toBeNull();
    expect(auth.verifyOtp).not.toHaveBeenCalled();
  });

  // Whether an address has an account here says something about a person's
  // faith, so a taken address must look exactly like a new one.
  describe('with an email that already has an account', () => {
    const NEUTRAL = /If ana@example\.com can be used for a new account, we sent it a 6-digit code/;

    it('shows the neutral message for a new address', async () => {
      auth.signUp.mockResolvedValue({ data: { user, session: null }, error: null });
      renderApp();
      await screen.findByText('Amen');

      await fillSignUp();

      expect(await screen.findByText('Check your email')).toBeTruthy();
      expect(screen.getByText(NEUTRAL)).toBeTruthy();
    });

    it.each([
      [
        'the made-up user Supabase answers with',
        { data: { user: { ...user, id: 'made-up', identities: [] }, session: null }, error: null },
      ],
      [
        'an "already registered" error',
        {
          data: { user: null, session: null },
          error: Object.assign(new Error('User already registered'), { code: 'user_already_exists' }),
        },
      ],
      [
        'an "email exists" error',
        {
          data: { user: null, session: null },
          error: Object.assign(new Error('Email already in use'), { code: 'email_exists' }),
        },
      ],
      [
        'an email rate limit, which only a known address can hit',
        { data: { user: null, session: null }, error: rateLimited() },
      ],
    ])('goes to the code screen with the same message for %s', async (_name, answer) => {
      auth.signUp.mockResolvedValue(answer);
      renderApp();
      await screen.findByText('Amen');

      await fillSignUp();

      expect(await screen.findByText('Check your email')).toBeTruthy();
      expect(screen.getByText(NEUTRAL)).toBeTruthy();
      expect(screen.queryByText(/already|exists|registered|sign in instead|too many/i)).toBeNull();
      expect(useAuthStore.getState().user).toBeNull();
      expect(useAuthStore.getState().error).toBeNull();
    });
  });

  it('keeps the form, the typed values and an inline error when sign-up fails', async () => {
    auth.signUp.mockResolvedValue({
      data: { user: null, session: null },
      error: Object.assign(new Error('Password is too weak'), { code: 'weak_password' }),
    });
    renderApp();
    await screen.findByText('Amen');

    await fillSignUp();

    expect(await screen.findByText(/Choose a stronger password/)).toBeTruthy();
    expect(screen.getByText('Create your account')).toBeTruthy();
    expect(screen.getByLabelText('Name').props.value).toBe('Ana Lima');
    expect(screen.getByLabelText('Email').props.value).toBe('ana@example.com');
    expect(screen.getByLabelText('Password').props.value).toBe('correct horse');
  });

  it('says which fields to fix, next to them, without sending anything', async () => {
    renderApp();
    await screen.findByText('Amen');
    press('Get started');
    await screen.findByText('Create your account');
    type('Email', 'not-an-email');
    type('Password', 'short');

    press('Create account');

    expect(await screen.findByText('Enter your name.')).toBeTruthy();
    expect(screen.getByText(/Enter an email address like/)).toBeTruthy();
    expect(screen.getByText(/at least 8 characters/i)).toBeTruthy();
    expect(screen.getByLabelText('Password').props.value).toBe('short');
    expect(auth.signUp).not.toHaveBeenCalled();
  });

  it('lets password managers fill and paste into the password field', async () => {
    renderApp();
    await screen.findByText('Amen');
    press('Get started');
    await screen.findByText('Create your account');

    const password = screen.getByLabelText('Password');

    expect(password.props.autoComplete).toBe('new-password');
    expect(password.props.textContentType).toBe('newPassword');
    expect(password.props.contextMenuHidden).toBeFalsy();
    expect(screen.getByLabelText('Email').props.autoComplete).toBe('email');
  });
});

describe('Email confirmation', () => {
  it('keeps the code and shows an inline error when it is wrong', async () => {
    auth.signUp.mockResolvedValue({ data: { user, session: null }, error: null });
    auth.verifyOtp.mockResolvedValue({
      data: { user: null, session: null },
      error: Object.assign(new Error('Token has expired or is invalid'), { code: 'otp_expired' }),
    });
    renderApp();
    await screen.findByText('Amen');
    await fillSignUp();
    await screen.findByText('Check your email');

    type('6-digit code', '000000');
    press('Confirm email');

    expect(await screen.findByText(/wrong or has expired/)).toBeTruthy();
    expect(screen.getByLabelText('6-digit code').props.value).toBe('000000');
  });

  it('sends a new code on request', async () => {
    auth.signUp.mockResolvedValue({ data: { user, session: null }, error: null });
    renderApp();
    await screen.findByText('Amen');
    await fillSignUp();
    await screen.findByText('Check your email');

    // A code was sent a moment ago, so the wait has already started
    expect(screen.getByRole('button', { name: /Send a new code in \d+ s/ })).toBeDisabled();
    expect(screen.queryByRole('button', { name: 'Send a new code' })).toBeNull();

    advanceClock(61);
    fireEvent.press(await screen.findByRole('button', { name: 'Send a new code' }, { timeout: 3000 }));

    await waitFor(() =>
      expect(auth.resend).toHaveBeenCalledWith({ type: 'signup', email: 'ana@example.com' })
    );
    expect(await screen.findByText(/If ana@example\.com can be used, a new code is on its way/)).toBeTruthy();
    expect(screen.getByRole('button', { name: /Send a new code in \d+ s/ })).toBeDisabled();
  });

  it('keeps the wait for a new code when the screen is opened again', async () => {
    auth.signUp.mockResolvedValue({ data: { user, session: null }, error: null });
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: Object.assign(new Error('Email not confirmed'), { code: 'email_not_confirmed' }),
    });
    const first = renderApp();
    await screen.findByText('Amen');
    await fillSignUp();
    await screen.findByText('Check your email');
    first.unmount();

    renderApp();
    await screen.findByText('Amen');
    press('I already have an account');
    await screen.findByText('Welcome back');
    type('Email', 'ana@example.com');
    type('Password', 'correct horse');
    press('Sign in');
    fireEvent.press(await screen.findByRole('button', { name: 'Enter confirmation code' }));
    await screen.findByText('Check your email');

    expect(screen.getByRole('button', { name: /Send a new code in \d+ s/ })).toBeDisabled();
    expect(auth.resend).not.toHaveBeenCalled();
  });

  it('does not make a user wait who was sent no code', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: Object.assign(new Error('Email not confirmed'), { code: 'email_not_confirmed' }),
    });
    renderApp();
    await screen.findByText('Amen');
    press('I already have an account');
    await screen.findByText('Welcome back');
    type('Email', 'ana@example.com');
    type('Password', 'correct horse');
    press('Sign in');
    fireEvent.press(await screen.findByRole('button', { name: 'Enter confirmation code' }));
    await screen.findByText('Check your email');

    expect(screen.getByRole('button', { name: 'Send a new code' })).not.toBeDisabled();
  });

  it('answers a rate-limited resend like any other', async () => {
    auth.resend.mockResolvedValue({ data: {}, error: rateLimited() });

    await expect(authService.resendVerification('ana@example.com')).resolves.toBeUndefined();
  });
});

describe('Password reset', () => {
  it('answers a rate-limited request like any other', async () => {
    auth.resetPasswordForEmail.mockResolvedValue({ data: {}, error: rateLimited() });
    renderApp();
    await screen.findByText('Amen');
    press('I already have an account');
    await screen.findByText('Welcome back');
    press('Forgot password?');
    await screen.findByText('Reset your password');
    // The sign-in screen below also has an Email field; the top one comes last
    const emails = screen.getAllByLabelText('Email');
    fireEvent.changeText(emails[emails.length - 1], 'ana@example.com');

    press('Send reset link');

    expect(await screen.findByText(/If an account exists for/)).toBeTruthy();
    expect(screen.queryByText(/too many/i)).toBeNull();
  });
});

describe('Sign-in', () => {
  const fillSignIn = async () => {
    press('I already have an account');
    await screen.findByText('Welcome back');
    type('Email', 'ana@example.com');
    type('Password', 'wrong horse');
    press('Sign in');
  };

  it('keeps the form, the typed values and an inline error when it fails', async () => {
    auth.signInWithPassword.mockResolvedValue({
      data: { user: null, session: null },
      error: Object.assign(new Error('Invalid login credentials'), { code: 'invalid_credentials' }),
    });
    renderApp();
    await screen.findByText('Amen');

    await fillSignIn();

    expect(await screen.findByText(/do not match/)).toBeTruthy();
    expect(screen.getByText('Welcome back')).toBeTruthy();
    expect(screen.getByLabelText('Email').props.value).toBe('ana@example.com');
    expect(screen.getByLabelText('Password').props.value).toBe('wrong horse');
    expect(screen.getByLabelText('Password').props.autoComplete).toBe('current-password');
  });

  it('takes a returning user straight to Home', async () => {
    db.profile = onboardedProfile;
    auth.signInWithPassword.mockResolvedValue({ data: { user, session }, error: null });
    renderApp();
    await screen.findByText('Amen');

    await fillSignIn();

    expect(await screen.findByText('Home feed')).toBeTruthy();
    expect(screen.queryByText('How Amen works')).toBeNull();
  });

  it('does not onboard a returning user whose profile failed to load', async () => {
    db.profile = onboardedProfile;
    db.profileError = { code: '500', message: 'upstream timeout' };
    auth.signInWithPassword.mockResolvedValue({ data: { user, session }, error: null });
    renderApp();
    await screen.findByText('Amen');

    await fillSignIn();

    expect(await screen.findByText(/could not load your profile/)).toBeTruthy();
    expect(screen.queryByText('How Amen works')).toBeNull();
    expect(screen.getByLabelText('Email').props.value).toBe('ana@example.com');
  });
});

describe('Launch', () => {
  it('offers Retry, not onboarding, when a stored session cannot load its profile', async () => {
    db.profile = onboardedProfile;
    db.profileError = { code: '500', message: 'upstream timeout' };
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    renderApp();

    const retry = await screen.findByLabelText('Retry');
    expect(screen.queryByText('How Amen works')).toBeNull();

    db.profileError = null;
    fireEvent.press(retry);

    expect(await screen.findByText('Home feed')).toBeTruthy();
    expect(screen.queryByText('How Amen works')).toBeNull();
  });

  it('does not read a missing profile as an unfinished onboarding', async () => {
    db.profile = onboardedProfile;
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    renderApp();
    await screen.findByText('Home feed');

    act(() => useAuthStore.setState({ profile: null, isOnboardingComplete: false }));

    expect(screen.getByText('Home feed')).toBeTruthy();
    expect(screen.queryByText('How Amen works')).toBeNull();
  });

  it('resumes onboarding for a signed-in user who has not finished it', async () => {
    db.profile = { ...onboardedProfile, onboarding_completed: false };
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    renderApp();

    expect(await screen.findByText('How Amen works')).toBeTruthy();
    expect(screen.queryByText('Home feed')).toBeNull();
  });

  it('lets someone on the wrong account sign out from the first onboarding step', async () => {
    db.profile = { ...onboardedProfile, onboarding_completed: false };
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    renderApp();
    await screen.findByText('How Amen works');

    expect(screen.getByText(/Signed in as ana@example\.com/)).toBeTruthy();
    const signOut = screen.getByRole('button', { name: 'Sign out' });
    expect(StyleSheet.flatten(signOut.props.style).minHeight).toBeGreaterThanOrEqual(44);
    fireEvent.press(signOut);

    expect(await screen.findByRole('button', { name: 'Get started' })).toBeTruthy();
    expect(screen.queryByText('How Amen works')).toBeNull();
    expect(auth.signOut).toHaveBeenCalled();
  });

  it('offers Retry, not Welcome, when the stored session cannot be read', async () => {
    auth.getSession.mockResolvedValueOnce({
      data: { session: null },
      error: new Error('Network request failed'),
    });
    renderApp();

    const retry = await screen.findByLabelText('Retry');
    expect(screen.queryByText('Amen')).toBeNull();

    fireEvent.press(retry);

    expect(await screen.findByText('Amen')).toBeTruthy();
  });
});

describe('Auth store', () => {
  it('finishes onboarding without resending the rest of the profile', async () => {
    db.profile = { ...onboardedProfile, onboarding_completed: false, push_token: null };
    useAuthStore.setState({ profile: db.profile as never, isAuthenticated: true });

    await useAuthStore.getState().completeOnboarding();

    // Writing push_token, even as null, makes the database clear the stored token
    expect(db.writes).toHaveLength(1);
    expect(db.writes[0].values).not.toHaveProperty('push_token');
    expect(db.writes[0].values).toMatchObject({ onboarding_completed: true });
  });

  it('ignores a launch check that settles after the user signed in', async () => {
    db.profile = onboardedProfile;
    let settleCheck: (value: unknown) => void = () => {};
    auth.getSession.mockReturnValueOnce(new Promise((resolve) => (settleCheck = resolve)));
    auth.signInWithPassword.mockResolvedValue({ data: { user, session }, error: null });

    const check = useAuthStore.getState().checkAuthStatus();
    await useAuthStore.getState().signIn('ana@example.com', 'correct horse');
    settleCheck({ data: { session: null }, error: null });
    await check;

    expect(useAuthStore.getState().isAuthenticated).toBe(true);
  });

  it('ignores a launch check that settles after the user signed out', async () => {
    db.profile = onboardedProfile;
    let settleCheck: (value: unknown) => void = () => {};
    auth.getSession
      .mockReturnValueOnce(new Promise((resolve) => (settleCheck = resolve)))
      .mockResolvedValue({ data: { session }, error: null });
    useAuthStore.setState({ isAuthenticated: true, user: user as never, session: session as never });

    const check = useAuthStore.getState().checkAuthStatus();
    await useAuthStore.getState().signOut();
    settleCheck({ data: { session }, error: null });
    await check;

    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});

describe('Sign-out', () => {
  it('ends the session on this device first, then clears its push token from the private profile', async () => {
    const order: string[] = [];
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    auth.signOut.mockImplementation(async () => {
      order.push('signOut');
      return { error: null };
    });
    from.mockImplementation((name: string) => {
      order.push(name);
      return table(name);
    });

    await authService.signOut();

    expect(db.writes).toEqual([
      { table: 'profile_private', values: { push_token: null, push_token_updated_at: null } },
    ]);
    // Nothing may be waited for while this device still holds the session
    expect(order).toEqual(['signOut', 'profile_private']);
  });

  it('still signs out when the token cannot be cleared', async () => {
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    from.mockImplementation(() => {
      throw new Error('Network request failed');
    });

    await authService.signOut();

    expect(auth.signOut).toHaveBeenCalledTimes(1);
  });

  it('ends the session on this device when the server cannot be reached', async () => {
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    auth.signOut.mockResolvedValue({ error: networkError() });

    await authService.signOut();

    // One call: `local` removes the session before it asks the server, so no
    // second attempt is needed. The token is still cleared, as the old user.
    expect(auth.signOut.mock.calls).toEqual([[{ scope: 'local' }]]);
    expect(db.writes.map((write) => write.table)).toEqual(['profile_private']);
  });

  it('says on the first screen when the session could not be removed from this device', async () => {
    db.profile = { ...onboardedProfile, onboarding_completed: false };
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    auth.signOut.mockRejectedValue(new Error('Storage is not available'));
    renderApp();
    await screen.findByText('How Amen works');

    press('Sign out');

    expect(await screen.findByText(/could not be signed out completely/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Get started' })).toBeTruthy();
  });

  it('clears the signed-in state even when nothing could be reached or removed', async () => {
    auth.getSession.mockResolvedValue({ data: { session }, error: null });
    from.mockImplementation(() => {
      throw networkError();
    });
    auth.signOut.mockResolvedValue({ error: networkError() });
    useAuthStore.setState({
      isAuthenticated: true,
      isOnboardingComplete: true,
      user: user as never,
      session: session as never,
      profile: onboardedProfile as never,
    });

    await expect(useAuthStore.getState().signOut()).resolves.toBeUndefined();

    expect(useAuthStore.getState()).toMatchObject({
      isAuthenticated: false,
      isOnboardingComplete: false,
      isLoading: false,
      user: null,
      session: null,
      profile: null,
    });
  });

  it('offers no Google or Apple sign-in', () => {
    expect(useAuthStore.getState()).not.toHaveProperty('signInWithGoogle');
    expect(useAuthStore.getState()).not.toHaveProperty('signInWithApple');
    expect(authService).not.toHaveProperty('signInWithGoogle');
    expect(authService).not.toHaveProperty('signInWithApple');
  });
});
