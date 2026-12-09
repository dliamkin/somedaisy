// Blocking a person, for yourself only (supabase/updates/041-blocks.sql).
//
// A report asks the people who run SomeDaisy to step in. Blocking is what a person can do for
// themselves, at once: stop hearing from someone in a group they share. For them alone, that
// person's comments are folded away behind "Show", the words that person adds to a daily
// challenge are hidden, and nothing that person does sends them a notification. The ideas that
// person added stay, since ideas belong to the group and anyone in it can change or remove one.
//
// Whoever is blocked is not told, and nothing changes for anybody else. A block is about the
// person, not the group: it holds in every group the two share, now or later.
//
// The rules and the words are here, with nothing in them that needs a phone, so "blocked" means
// the same thing on every screen. The sheet that asks is src/components/block-sheet.tsx.

import type { Reporting } from './reports';
import { db } from './supabase';

/**
 * The people this person has blocked, ready to ask about. `saved` is what the group was loaded
 * with: null when blocking is not set up in the database yet, which counts as nobody blocked.
 */
export function blockedIds(saved: readonly string[] | null | undefined): ReadonlySet<string> {
  return new Set(saved ?? []);
}

/**
 * Whether this person is offered "Block" for someone. Not for themselves, which the database
 * refuses too, not when signed out, and not while blocking is not set up (`saved` is null).
 * `them` is the other person's id, or nothing when they have left.
 */
export function canBlock(them: string | null | undefined, me: string | null | undefined, saved: readonly string[] | null | undefined): boolean {
  return Boolean(me) && Boolean(them) && them !== me && saved != null;
}

/** Who is blocked once someone is blocked, or unblocked. For showing the change before it is saved. */
export function withBlock(saved: readonly string[], userId: string, on: boolean): string[] {
  const rest = saved.filter((id) => id !== userId);
  return on ? [...rest, userId] : rest;
}

/** The rows that are not by someone this person has blocked. Each keeps its place. */
export function fromOthers<R extends { user_id: string }>(rows: readonly R[], blocked: ReadonlySet<string>): R[] {
  if (blocked.size === 0) return [...rows];
  return rows.filter((row) => !blocked.has(row.user_id));
}

/** Someone who can be blocked or unblocked: who they are, and what to call them. */
export type Person = { id: string; name: string };

/**
 * Who "Block" is offered for once a report is in: the person reported, or whoever wrote the
 * comment or added the idea. Nobody when that person has left, is already blocked, is the
 * reporter, or blocking is not set up.
 */
export function blockAfterReport(what: Reporting, me: string | null | undefined, saved: readonly string[] | null | undefined): Person | null {
  const id = what.kind === 'person' ? what.id : what.by;
  const name = (what.kind === 'person' ? what.words : what.name)?.trim();
  if (!id || !name || !canBlock(id, me, saved) || blockedIds(saved).has(id)) return null;
  return { id, name };
}

/** Said on the thanks after a report, over the button, when there is someone to block. */
export function blockOffer(name: string | null | undefined): string {
  return `You can also block ${name?.trim() || 'this person'}, so that you stop hearing from them.`;
}

/** What the button says: "Block Sam", or "Unblock Sam" for someone already blocked. */
export function blockLabel(name: string | null | undefined, blocked: boolean): string {
  return `${blocked ? 'Unblock' : 'Block'} ${name?.trim() || 'this person'}`;
}

/** What the sheet that asks is headed with: "Block Sam?". */
export function blockTitle(name: string | null | undefined): string {
  return `Block ${name?.trim() || 'this person'}?`;
}

/** What blocking does, said before it is done. */
export const BLOCK_ABOUT =
  'You get no notifications about what they do. Their comments are folded away, and the words they add to a daily challenge are hidden. Their ideas stay, since ideas belong to the group.';

/** What it does not do, said under that. */
export const BLOCK_QUIET = 'They are not told, and nothing changes for anyone else. It applies in every group you share. You can unblock them at any time.';

/** Said once it is done: "Sam is blocked." or "Sam is unblocked." */
export function blockedNote(name: string | null | undefined, blocked: boolean): string {
  return `${name?.trim() || 'That person'} is ${blocked ? 'blocked' : 'unblocked'}.`;
}

/** Said in place of a comment from someone blocked, beside "Show". */
export function foldedLine(name: string | null | undefined): string {
  return `You blocked ${name?.trim() || 'this person'}. Their comment is hidden.`;
}

/** Said in place of the words someone blocked added to a daily challenge. */
export function hiddenNoteLine(name: string | null | undefined): string {
  return `You blocked ${name?.trim() || 'this person'}, so the words they added are hidden.`;
}

/** The name of the page that lists them, and of the button on the account page that opens it. */
export const BLOCKED_TITLE = 'Blocked people';

/** Where a block can be undone, said once someone is blocked. */
export const UNBLOCK_WHERE = `To unblock them, open "${BLOCKED_TITLE}" on your account page.`;

/** What that page says over the list: what being on it means. */
export const BLOCKED_ABOUT = 'You get no notifications about what these people do, and their comments are folded away. They are not told.';

/** What it says when the list is empty, and where blocking is done. */
export const NOBODY_BLOCKED = 'You have not blocked anyone.';
export const BLOCK_WHERE = 'To block someone, open Group settings and tap the three dots beside their name.';

/** What it says when blocking is not set up in the database yet (update 041). */
export const NO_BLOCKING = 'Blocking is not available yet. Try again later.';

/** Why a block could not be saved, in words for the person, from what the database answered. */
export function refusal(error: { code?: string; message?: string } | null | undefined): string {
  // PGRST202 is the database saying it has no such function: update 041 has not been run.
  if (error?.code === 'PGRST202') return NO_BLOCKING;
  const said = error?.message ?? '';
  if (/not in one of your groups/i.test(said)) return 'That person is no longer in one of your groups.';
  if (/block yourself/i.test(said)) return 'You cannot block yourself.';
  return 'Could not save that. Try again.';
}

/**
 * Block someone, or unblock them. Only someone in one of this person's groups can be blocked.
 * Anyone blocked can be unblocked. Throws, with words for the person, when it was not saved.
 */
export async function setBlocked(userId: string, blocked: boolean): Promise<void> {
  let answer: { error: { code?: string; message?: string } | null };
  try {
    answer = await db().rpc('set_blocked', { p_user: userId, p_blocked: blocked });
  } catch {
    throw new Error(refusal(null));
  }
  if (answer.error) throw new Error(refusal(answer.error));
}

/** A block as the database keeps it: who, what they were called then, and when. */
export type BlockRow = { blocked_id: string; name: string; created_at?: string | null };
/** What can be read of someone who is still in one of this person's groups. */
export type ProfileRow = { id: string; name?: string | null; color?: string | null; photo_url?: string | null };
/** Someone in the list of people this person has blocked. `color` and `photo` are known only while the two share a group. */
export type BlockedPerson = { id: string; name: string; color: string | null; photo: string | null };

/**
 * The list of people this person has blocked, in the order the blocks came in. Someone still in
 * one of their groups is shown as they are now. Someone who is not is shown by the name they
 * had when they were blocked, which is all that is kept of them.
 */
export function blockedPeople(blocks: readonly BlockRow[], profiles: readonly ProfileRow[]): BlockedPerson[] {
  const known = new Map(profiles.map((profile) => [profile.id, profile]));
  return blocks.map((block) => {
    const now = known.get(block.blocked_id);
    return { id: block.blocked_id, name: now?.name?.trim() || block.name, color: now?.color ?? null, photo: now?.photo_url ?? null };
  });
}

// 42P01 is Postgres saying it has no such table, and PGRST205 is the same from in front of it:
// update 041 has not been run.
const noBlocks = (error: { code?: string } | null | undefined) => error?.code === '42P01' || error?.code === 'PGRST205';

/**
 * Everyone this person has blocked, newest first, for the page that lists them. Null when
 * blocking is not set up in the database yet. The database only ever gives a person their own.
 */
export async function fetchBlockedPeople(): Promise<BlockedPerson[] | null> {
  const client = db();
  const { data, error } = await client.from('blocks').select('blocked_id, name, created_at').order('created_at', { ascending: false }).order('blocked_id');
  if (noBlocks(error)) return null;
  if (error) throw new Error('Could not load the people you have blocked.');
  const blocks = (data ?? []) as BlockRow[];
  if (blocks.length === 0) return [];
  // A person can read the profile of anyone they share a group with, and of nobody else. So
  // this gives back whoever is still around, and failing altogether only loses the pictures.
  const seen = await client.from('profiles').select('id, name, color, photo_url').in('id', blocks.map((block) => block.blocked_id));
  return blockedPeople(blocks, seen.error ? [] : ((seen.data ?? []) as ProfileRow[]));
}
