// Live updates: helpers for reacting to "something changed" signals.
//
// A signal says only that a group changed, never what changed. The screen answers by loading
// the group again. Signals can arrive in a burst: one save can be announced more than once, and
// a person tapping quickly makes several changes in a second. Loading once for the burst is enough.
//
// Who may listen. With update 045 the database sends its signals on members-only channels:
// Supabase's Realtime lets a person in only where the database says they are in that group, and
// nobody but the database can send. Before that update the channels are open ones, and the phone
// that made a change sends a signal of its own as well. The app asks the database which it is.

import type { SupabaseClient } from '@supabase/supabase-js';

type Channel = ReturnType<SupabaseClient['channel']>;
type Listener = { heard: () => void };
type Line = {
  /** Send a signal from this app, where the database leaves that to the app. */
  send: () => void;
  close: () => void;
};

// One channel for each name, however many screens are listening to it. The group's page stays
// open underneath its garden, and Supabase hands out the same channel to both: if each closed
// "its own" on the way out, the first to go would cut the other off.
const open = new Map<string, { line: Line; listeners: Set<Listener> }>();

// Channels on their way out, by name. Supabase hands back the same channel for a name until it
// has fully closed, and one that is closing cannot be opened again, so a new one waits its turn.
const closing = new Map<string, Promise<unknown>>();

// The databases known to send to members only. An update is not taken back, so a yes is kept for
// as long as the app runs. A "not yet" is asked again, so the app notices once the update is run.
const membersOnly = new WeakSet<SupabaseClient>();

/**
 * Whether the database sends its signals on members-only channels (update 045). It is asked
 * through `may_hear`, which that update adds. Only the database saying it has no such thing
 * counts as a no: with no answer at all the app listens the members-only way, which is the one
 * that lasts, and the screen's own regular reload covers the rest.
 */
async function sendsToMembersOnly(client: SupabaseClient, topic: string): Promise<boolean> {
  if (membersOnly.has(client)) return true;
  try {
    const { error } = await client.rpc('may_hear', { p_topic: topic });
    // PGRST202 is the database saying it has no such function: update 045 has not been run.
    if (error?.code === 'PGRST202') return false;
    if (!error) membersOnly.add(client);
  } catch {
    // No answer, most likely no connection.
  }
  return true;
}

/** Opens the channel with that name, once the app knows which kind it is, and passes on each signal. */
function openLine(client: SupabaseClient, topic: string, heard: () => void): Line {
  let channel: Channel | null = null;
  let toMembersOnly = false;
  let closed = false;
  const start = async () => {
    const [isPrivate] = await Promise.all([sendsToMembersOnly(client, topic), closing.get(topic)]);
    // Realtime goes by the sign-in it was last handed, so it is handed the current one first.
    if (isPrivate) await client.realtime.setAuth().catch(() => undefined);
    if (closed) return;
    toMembersOnly = isPrivate;
    channel = client.channel(topic, { config: { broadcast: { self: false }, private: isPrivate } });
    channel.on('broadcast', { event: 'changed' }, heard);
    channel.subscribe();
  };
  // With no channel there are no live updates, and the screen's own regular reload carries on.
  void start().catch(() => undefined);
  return {
    send: () => {
      // On a members-only channel only the database may send, and it tells everyone as part of the save.
      if (!channel || toMembersOnly) return;
      void channel.send({ type: 'broadcast', event: 'changed', payload: {} });
    },
    close: () => {
      closed = true;
      if (!channel) return;
      const leaving: Promise<unknown> = client.removeChannel(channel).catch(() => undefined);
      channel = null;
      closing.set(topic, leaving);
      void leaving.then(() => {
        if (closing.get(topic) === leaving) closing.delete(topic);
      });
    },
  };
}

export type Listening = {
  /**
   * Say that something changed. Any other screen here that is listening is told directly. The
   * other members hear it from the database, and before update 045 from this app as well.
   */
  tell: () => void;
  /** Stop listening. The channel is closed once nobody is. */
  stop: () => void;
};

function listenTo(client: SupabaseClient, topic: string, heard: () => void): Listening {
  let entry = open.get(topic);
  if (!entry) {
    const listeners = new Set<Listener>();
    const line = openLine(client, topic, () => {
      for (const listener of [...listeners]) listener.heard();
    });
    entry = { line, listeners };
    open.set(topic, entry);
  }
  const { line, listeners } = entry;
  const me: Listener = { heard };
  listeners.add(me);
  return {
    tell: () => {
      if (!listeners.has(me)) return;
      line.send();
      // A signal this app sends is not played back to it, so other screens here are told directly.
      for (const listener of [...listeners]) if (listener !== me) listener.heard();
    },
    stop: () => {
      if (!listeners.delete(me) || listeners.size > 0) return;
      if (open.get(topic)?.line === line) open.delete(topic);
      line.close();
    },
  };
}

/**
 * Listen for "something changed" on a group's channel. `heard` runs for a change the database
 * announces (update 016), whoever made it, and for another screen in this app that called `tell`.
 */
export function listenToGroup(client: SupabaseClient, groupId: string, heard: () => void): Listening {
  return listenTo(client, `group:${groupId}`, heard);
}

/**
 * Listen for "something changed" among an idea's comments: a comment, or a reaction to one
 * (updates 016 and 026).
 */
export function listenToIdea(client: SupabaseClient, ideaId: string, heard: () => void): Listening {
  return listenTo(client, `idea:${ideaId}`, heard);
}

/** How long to wait for more signals before loading. Short enough to feel instant. */
export const GATHER_MS = 250;

export type Gathered = {
  /** Ask for the work to be done soon. Asking again before it runs does not add a second run. */
  ask: () => void;
  /** Drop a run that is waiting, for when the screen goes away. */
  cancel: () => void;
};

/** Runs `work` once, shortly after it is first asked for, however many times it is asked in between. */
export function gather(work: () => void, wait: number = GATHER_MS): Gathered {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return {
    ask: () => {
      if (timer !== null) return;
      timer = setTimeout(() => {
        timer = null;
        work();
      }, wait);
    },
    cancel: () => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
    },
  };
}
