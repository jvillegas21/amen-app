/** An auth failure raised by the app itself, with a code like the ones Supabase uses. */
export class AuthFlowError extends Error {
  constructor(
    public readonly code: string,
    message: string
  ) {
    super(message);
    this.name = 'AuthFlowError';
  }
}

const MESSAGES: Record<string, string> = {
  invalid_credentials: 'That email and password do not match. Check them and try again.',
  email_not_confirmed: 'Confirm your email before you sign in. Enter the code we sent you.',
  weak_password: 'Choose a stronger password with at least 8 characters.',
  otp_expired: 'That code is wrong or has expired. Check it, or send a new code.',
  over_request_rate_limit: 'Too many attempts. Wait a minute, then try again.',
  profile_load_failed:
    'You are signed in, but we could not load your profile. Check your connection and try again.',
};

const UNREACHABLE = 'We could not reach the server. Check your connection and try again.';

export const authErrorCode = (error: unknown): string | undefined =>
  typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
    ? error.code
    : undefined;

// Answers to "send this address an email" that only an address with an account
// can get. Having an account here says something about a person's faith, so
// these are never shown: the request is answered as if the email went out.
const REVEALS_ACCOUNT = ['user_already_exists', 'email_exists', 'over_email_send_rate_limit'];

export const revealsAccount = (error: unknown): boolean =>
  REVEALS_ACCOUNT.includes(authErrorCode(error) ?? '');

/** What to show the user for a failed auth request: the cause and what to do next. */
export const authErrorMessage = (error: unknown, fallback: string): string => {
  const known = MESSAGES[authErrorCode(error) ?? ''];
  if (known) return known;

  if (error instanceof Error && /network|fetch|timed? ?out|abort/i.test(`${error.name} ${error.message}`)) {
    return UNREACHABLE;
  }
  return fallback;
};
