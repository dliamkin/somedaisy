import type { SupabaseClient } from '@supabase/supabase-js';

import { gather, GATHER_MS, listenToGroup, listenToIdea } from '../live';

describe('gather', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('does the work once for a burst of asks', () => {
    const work = jest.fn();
    const g = gather(work);
    g.ask();
    g.ask();
    g.ask();
    expect(work).not.toHaveBeenCalled();
    jest.advanceTimersByTime(GATHER_MS);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('does not keep putting the work off while asks keep coming', () => {
    const work = jest.fn();
    const g = gather(work, 200);
    g.ask();
    jest.advanceTimersByTime(150);
    g.ask();
    jest.advanceTimersByTime(50);
    expect(work).toHaveBeenCalledTimes(1);
  });

  it('runs again for an ask that comes after the work was done', () => {
    const work = jest.fn();
    const g = gather(work, 200);
    g.ask();
    jest.advanceTimersByTime(200);
    g.ask();
    jest.advanceTimersByTime(200);
    expect(work).toHaveBeenCalledTimes(2);
  });

  it('an ask made while the work runs is not lost', () => {
    const g = gather(() => {
      calls += 1;
      if (calls === 1) g.ask();
    }, 100);
    let calls = 0;
    g.ask();
    jest.advanceTimersByTime(100);
    expect(calls).toBe(1);
    jest.advanceTimersByTime(100);
    expect(calls).toBe(2);
  });

  it('cancel drops a run that is waiting', () => {
    const work = jest.fn();
    const g = gather(work);
    g.ask();
    g.cancel();
    jest.advanceTimersByTime(GATHER_MS * 4);
    expect(work).not.toHaveBeenCalled();
    // And it can be used again afterwards.
    g.ask();
    jest.advanceTimersByTime(GATHER_MS);
    expect(work).toHaveBeenCalledTimes(1);
  });
});

describe('listening for live updates', () => {
  type FakeChannel = { isPrivate: boolean; heard: (() => void) | null; send: jest.Mock; subscribe: jest.Mock; on: jest.Mock };
  type Answer = { data: boolean | null; error: { code: string; message: string } | null } | 'no connection';
  // The database after update 045, and before it.
  const YES: Answer = { data: true, error: null };
  const NOT_RUN: Answer = { data: null, error: { code: 'PGRST202', message: 'Could not find the function public.may_hear(p_topic) in the schema cache' } };

  // A stand-in for Supabase. It hands out one channel for each name, as the real one does, and
  // goes on handing out a channel that is closing until it has fully closed.
  function fakeClient(answer: Answer = YES) {
    const channels = new Map<string, FakeChannel>();
    const steps: string[] = [];
    const state: { answer: Answer; holdClose: boolean; release: () => void } = { answer, holdClose: false, release: () => {} };
    const client = {
      rpc: jest.fn((name: string, args: { p_topic: string }) => {
        steps.push(`ask ${name} ${args.p_topic}`);
        return state.answer === 'no connection' ? Promise.reject(new TypeError('Network request failed')) : Promise.resolve(state.answer);
      }),
      realtime: {
        setAuth: jest.fn(() => {
          steps.push('sign-in');
          return Promise.resolve();
        }),
      },
      channel: jest.fn((name: string, options: { config: { private: boolean } }) => {
        let channel = channels.get(name);
        if (!channel) {
          const made: FakeChannel = {
            isPrivate: options.config.private,
            heard: null,
            send: jest.fn(() => Promise.resolve('ok')),
            subscribe: jest.fn(() => void steps.push(`join ${name}`)),
            on: jest.fn(),
          };
          made.on.mockImplementation((_type: string, _filter: unknown, callback: () => void) => {
            made.heard = callback;
            return made;
          });
          channel = made;
          channels.set(name, made);
        }
        return channel;
      }),
      removeChannel: jest.fn((channel: unknown) => {
        const gone = () => {
          for (const [name, c] of channels) if (c === channel) channels.delete(name);
          return 'ok';
        };
        if (!state.holdClose) return Promise.resolve().then(gone);
        return new Promise((resolve) => {
          state.release = () => resolve(gone());
        });
      }),
    };
    return { client: client as unknown as SupabaseClient, raw: client, channels, steps, state };
  }
  // Lets the asking and the opening finish.
  const settle = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

  it('asks the database, hands Realtime the sign-in, then joins the members-only channel', async () => {
    const { client, raw, channels, steps } = fakeClient();
    const page = listenToGroup(client, 'g1', jest.fn());
    await settle();
    expect(steps).toEqual(['ask may_hear group:g1', 'sign-in', 'join group:g1']);
    expect(raw.channel).toHaveBeenCalledWith('group:g1', { config: { broadcast: { self: false }, private: true } });
    expect(channels.get('group:g1')?.isPrivate).toBe(true);
    page.stop();
    await settle();
  });

  it('joins the open channel when the database has not had update 045', async () => {
    const { client, raw, steps } = fakeClient(NOT_RUN);
    const page = listenToGroup(client, 'g2', jest.fn());
    await settle();
    expect(steps).toEqual(['ask may_hear group:g2', 'join group:g2']);
    expect(raw.channel).toHaveBeenCalledWith('group:g2', { config: { broadcast: { self: false }, private: false } });
    page.stop();
    await settle();
  });

  it('asks once, for as long as the answer is yes', async () => {
    const { client, raw, channels } = fakeClient();
    const a = listenToGroup(client, 'g3', jest.fn());
    await settle();
    const b = listenToGroup(client, 'g4', jest.fn());
    const c = listenToIdea(client, 'i1', jest.fn());
    await settle();
    expect(raw.rpc).toHaveBeenCalledTimes(1);
    expect(channels.get('group:g4')?.isPrivate).toBe(true);
    expect(channels.get('idea:i1')?.isPrivate).toBe(true);
    for (const one of [a, b, c]) one.stop();
    await settle();
  });

  it('asks again while the answer is not yet, and moves over once the update has been run', async () => {
    const { client, raw, channels, state } = fakeClient(NOT_RUN);
    const a = listenToGroup(client, 'g5', jest.fn());
    await settle();
    const b = listenToGroup(client, 'g6', jest.fn());
    await settle();
    expect(raw.rpc).toHaveBeenCalledTimes(2);
    expect(channels.get('group:g6')?.isPrivate).toBe(false);
    state.answer = YES;
    const c = listenToGroup(client, 'g7', jest.fn());
    await settle();
    expect(raw.rpc).toHaveBeenCalledTimes(3);
    expect(channels.get('group:g7')?.isPrivate).toBe(true);
    for (const one of [a, b, c]) one.stop();
    await settle();
  });

  it.each<[string, Answer]>([
    ['no connection', 'no connection'],
    ['another kind of trouble', { data: null, error: { code: '42501', message: 'permission denied for function may_hear' } }],
  ])('with %s it joins the members-only way, and asks again next time', async (_name, trouble) => {
    const { client, raw, channels } = fakeClient(trouble);
    const a = listenToGroup(client, 'g8', jest.fn());
    await settle();
    expect(channels.get('group:g8')?.isPrivate).toBe(true);
    const b = listenToGroup(client, 'g9', jest.fn());
    await settle();
    expect(raw.rpc).toHaveBeenCalledTimes(2);
    a.stop();
    b.stop();
    await settle();
  });

  it('opens one channel for a group, however many screens listen', async () => {
    const { client, raw, channels } = fakeClient();
    const page = listenToGroup(client, 'g10', jest.fn());
    const garden = listenToGroup(client, 'g10', jest.fn());
    await settle();
    expect(raw.rpc).toHaveBeenCalledTimes(1);
    expect(raw.channel).toHaveBeenCalledTimes(1);
    expect(channels.get('group:g10')?.subscribe).toHaveBeenCalledTimes(1);
    page.stop();
    garden.stop();
    await settle();
  });

  it('tells every screen when a signal arrives', async () => {
    const { client, channels } = fakeClient();
    const page = jest.fn();
    const garden = jest.fn();
    const a = listenToGroup(client, 'g11', page);
    const b = listenToGroup(client, 'g11', garden);
    await settle();
    channels.get('group:g11')?.heard?.();
    expect(page).toHaveBeenCalledTimes(1);
    expect(garden).toHaveBeenCalledTimes(1);
    a.stop();
    b.stop();
    await settle();
  });

  it('keeps the channel open for the screen that is left, and closes it after the last', async () => {
    const { client, raw, channels } = fakeClient();
    const page = jest.fn();
    const a = listenToGroup(client, 'g12', page);
    const b = listenToGroup(client, 'g12', jest.fn());
    await settle();
    const channel = channels.get('group:g12');
    b.stop();
    expect(raw.removeChannel).not.toHaveBeenCalled();
    channel?.heard?.();
    expect(page).toHaveBeenCalledTimes(1);
    a.stop();
    expect(raw.removeChannel).toHaveBeenCalledTimes(1);
    expect(raw.removeChannel).toHaveBeenCalledWith(channel);
    await settle();
  });

  it('on the members-only channel it leaves the sending to the database, and tells the other screens here directly', async () => {
    const { client, channels } = fakeClient();
    const page = jest.fn();
    const garden = jest.fn();
    const a = listenToGroup(client, 'g13', page);
    const b = listenToGroup(client, 'g13', garden);
    await settle();
    b.tell();
    expect(channels.get('group:g13')?.send).not.toHaveBeenCalled();
    expect(page).toHaveBeenCalledTimes(1);
    expect(garden).not.toHaveBeenCalled();
    a.stop();
    b.stop();
    await settle();
  });

  it('on the open channel it sends the signal to the other members as well', async () => {
    const { client, channels } = fakeClient(NOT_RUN);
    const page = jest.fn();
    const garden = jest.fn();
    const a = listenToGroup(client, 'g14', page);
    const b = listenToGroup(client, 'g14', garden);
    await settle();
    b.tell();
    expect(channels.get('group:g14')?.send).toHaveBeenCalledWith({ type: 'broadcast', event: 'changed', payload: {} });
    expect(page).toHaveBeenCalledTimes(1);
    expect(garden).not.toHaveBeenCalled();
    a.stop();
    b.stop();
    await settle();
  });

  it('tells the other screens here even before the channel is open', () => {
    const { client } = fakeClient(NOT_RUN);
    const page = jest.fn();
    const a = listenToGroup(client, 'g15', page);
    const b = listenToGroup(client, 'g15', jest.fn());
    b.tell();
    expect(page).toHaveBeenCalledTimes(1);
    a.stop();
    b.stop();
  });

  it('does nothing once it has stopped, even if asked twice', async () => {
    const { client, raw, channels } = fakeClient(NOT_RUN);
    const a = listenToGroup(client, 'g16', jest.fn());
    await settle();
    const channel = channels.get('group:g16');
    a.stop();
    a.stop();
    a.tell();
    expect(raw.removeChannel).toHaveBeenCalledTimes(1);
    expect(channel?.send).not.toHaveBeenCalled();
    await settle();
  });

  it('a screen that goes away before the channel is open never opens one', async () => {
    const { client, raw } = fakeClient();
    listenToGroup(client, 'g17', jest.fn()).stop();
    await settle();
    expect(raw.channel).not.toHaveBeenCalled();
    expect(raw.removeChannel).not.toHaveBeenCalled();
  });

  it('opens a fresh channel for a group that is listened to again later', async () => {
    const { client, raw, channels } = fakeClient();
    const first = listenToGroup(client, 'g18', jest.fn());
    await settle();
    const before = channels.get('group:g18');
    first.stop();
    await settle();
    const again = listenToGroup(client, 'g18', jest.fn());
    await settle();
    expect(raw.channel).toHaveBeenCalledTimes(2);
    expect(channels.get('group:g18')).not.toBe(before);
    expect(channels.get('group:g18')?.subscribe).toHaveBeenCalledTimes(1);
    again.stop();
    await settle();
  });

  it('waits for the old channel to finish closing before it opens the same one again', async () => {
    const { client, raw, channels, state } = fakeClient();
    const first = listenToGroup(client, 'g19', jest.fn());
    await settle();
    const before = channels.get('group:g19');
    state.holdClose = true;
    first.stop();
    const heard = jest.fn();
    const again = listenToGroup(client, 'g19', heard);
    await settle();
    // The old channel is still on its way out: taking it now would leave the screen with a dead one.
    expect(raw.channel).toHaveBeenCalledTimes(1);
    state.release();
    await settle();
    expect(raw.channel).toHaveBeenCalledTimes(2);
    const fresh = channels.get('group:g19');
    expect(fresh).not.toBe(before);
    expect(fresh?.subscribe).toHaveBeenCalledTimes(1);
    fresh?.heard?.();
    expect(heard).toHaveBeenCalledTimes(1);
    state.holdClose = false;
    again.stop();
    await settle();
  });

  it('keeps groups apart', async () => {
    const { client, channels } = fakeClient();
    const one = jest.fn();
    const two = jest.fn();
    const a = listenToGroup(client, 'g20', one);
    const b = listenToGroup(client, 'g21', two);
    await settle();
    channels.get('group:g20')?.heard?.();
    expect(one).toHaveBeenCalledTimes(1);
    expect(two).not.toHaveBeenCalled();
    a.stop();
    b.stop();
    await settle();
  });

  it("listens to an idea's comments on a channel of its own", async () => {
    const { client, raw, channels } = fakeClient();
    const heard = jest.fn();
    const comments = listenToIdea(client, 'i2', heard);
    await settle();
    expect(raw.rpc).toHaveBeenCalledWith('may_hear', { p_topic: 'idea:i2' });
    expect(raw.channel).toHaveBeenCalledWith('idea:i2', { config: { broadcast: { self: false }, private: true } });
    channels.get('idea:i2')?.heard?.();
    expect(heard).toHaveBeenCalledTimes(1);
    comments.stop();
    expect(raw.removeChannel).toHaveBeenCalledWith(channels.get('idea:i2'));
    await settle();
  });
});
