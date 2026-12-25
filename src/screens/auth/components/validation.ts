/** The message for an email field, or undefined when the value can be sent. */
export const emailError = (value: string): string | undefined => {
  const email = value.trim();
  if (!email) return 'Enter your email address.';
  if (!/^\S+@\S+\.\S+$/.test(email)) return 'Enter an email address like name@example.com.';
  return undefined;
};
