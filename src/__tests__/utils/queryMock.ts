/**
 * A stand-in for a Supabase query builder: every method chains, and awaiting it
 * yields `result` (or rejects with it when it is an Error).
 */
export const queryMock = (result: unknown = { data: null, error: null }) => ({
  select: jest.fn().mockReturnThis(),
  insert: jest.fn().mockReturnThis(),
  update: jest.fn().mockReturnThis(),
  delete: jest.fn().mockReturnThis(),
  eq: jest.fn().mockReturnThis(),
  in: jest.fn().mockReturnThis(),
  order: jest.fn().mockReturnThis(),
  range: jest.fn().mockReturnThis(),
  textSearch: jest.fn().mockReturnThis(),
  contains: jest.fn().mockReturnThis(),
  ilike: jest.fn().mockReturnThis(),
  single: jest.fn().mockReturnThis(),
  maybeSingle: jest.fn().mockReturnThis(),
  setHeader: jest.fn().mockReturnThis(),
  then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
    (result instanceof Error ? Promise.reject(result) : Promise.resolve(result)).then(resolve, reject),
});
