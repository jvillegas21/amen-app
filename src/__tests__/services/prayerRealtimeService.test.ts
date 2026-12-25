/**
 * Live prayer updates carry what people wrote. None of it may be logged.
 */
import { supabase } from '@/config/supabase';
import { prayerRealtimeService } from '@/services/realtime/prayerRealtimeService';

jest.mock('@/config/supabase', () => ({ supabase: { channel: jest.fn() } }));

type Handler = (payload: unknown) => Promise<void>;

/** Subscribes through `subscribe` and returns the handlers it registered. */
const handlersOf = (subscribe: () => void): Handler[] => {
  const handlers: Handler[] = [];
  const channel = {
    on(_type: string, _filter: unknown, handler: Handler): unknown {
      handlers.push(handler);
      return channel;
    },
    subscribe: (): unknown => channel,
  };
  (supabase.channel as jest.Mock).mockReturnValue(channel);
  subscribe();
  return handlers;
};

const payload = {
  new: { id: 'prayer-1', prayer_id: 'prayer-1', text: 'Please pray for my mother.' },
  old: {},
};

describe('prayerRealtimeService', () => {
  beforeEach(() => {
    (console.log as jest.Mock).mockClear();
  });

  it.each([
    ['a feed', () => prayerRealtimeService.subscribeToPrayerFeed('following')],
    ['the interactions of a prayer', () => prayerRealtimeService.subscribeToPrayerInteractions('prayer-1')],
    ['the comments of a prayer', () => prayerRealtimeService.subscribeToPrayerComments('prayer-1')],
    ['the prayers of a user', () => prayerRealtimeService.subscribeToUserPrayers('user-ana')],
    ['the prayers of a group', () => prayerRealtimeService.subscribeToGroupPrayers('group-1')],
  ])('does not log what arrives on %s', async (_name, subscribe) => {
    const handlers = handlersOf(subscribe);
    expect(handlers.length).toBeGreaterThan(0);

    for (const handler of handlers) await handler(payload);

    expect(console.log).not.toHaveBeenCalled();
  });
});
