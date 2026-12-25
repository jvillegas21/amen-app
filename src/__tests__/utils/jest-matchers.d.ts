export {};

// Extend Jest matchers (implemented in customMatchers.ts)
declare global {
  namespace jest {
    interface Matchers<R> {
      toBeValidPrayer(): R;
      toBeValidUser(): R;
      toBeValidInteraction(): R;
      toHaveValidDatabaseError(): R;
      toBeValidPaginationResult(): R;
      toHaveValidTimestamp(): R;
      toBeValidUUID(): R;
      toHaveValidLocation(): R;
      toHaveValidPrivacyLevel(): R;
      toHaveValidInteractionType(): R;
    }
  }
}
