/** Seconds before another confirmation email can be requested for an address. */
export const RESEND_WAIT = 60;

// When a code was last requested for each address. Kept outside the screen so
// leaving the confirmation screen and coming back does not restart the wait.
const sentAt = new Map<string, number>();

export const markCodeSent = (email: string): void => {
  sentAt.set(email.toLowerCase(), Date.now());
};

/** Whole seconds left before a new code may be requested, 0 when it may. */
export const resendWaitLeft = (email: string): number => {
  const sent = sentAt.get(email.toLowerCase());
  if (sent === undefined) return 0;
  return Math.max(0, Math.ceil(RESEND_WAIT - (Date.now() - sent) / 1000));
};
