// What the app asks the database to do to a poll (supabase/updates/042-polls.sql).
//
// The app never writes the poll tables itself. Each thing a person can do to a poll is one
// database function, which takes the person from who is signed in, checks they are in the
// group, and keeps the rules. So each function here is one call, and whatever the database
// refuses comes back as a sentence to show. Reading a group's polls is part of `fetchGroup`
// (src/lib/data.ts), and the rules the screens share are in src/lib/polls.ts.
import type { Each, Marks } from './polls';
import { db } from './supabase';

/**
 * Said when a poll cannot be kept because the database does not have update 042. It names the
 * update on purpose: only whoever looks after the database can put this right.
 */
export const NO_POLLS = 'Polls cannot be kept yet. The database is missing update 042 (polls).';

/** PGRST202 is the database saying it has no such function: update 042 has not been run. */
const noPolls = (error: unknown) => (error as { code?: string } | null)?.code === 'PGRST202';

async function call<T>(name: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await db().rpc(name, args);
  if (noPolls(error)) throw new Error(NO_POLLS);
  if (error) throw new Error(error.message);
  return data as T;
}

/** An option made for a poll, before the poll has it: a name, and what a link gave. */
export type NewOption = { title: string; link?: string | null; note?: string | null; image_url?: string | null };

const sent = (fresh: readonly NewOption[]) =>
  fresh.map((option) => ({ title: option.title, link: option.link || null, note: option.note || null, image_url: option.link ? option.image_url || null : null }));

/**
 * Start a poll, with its new options and the ideas borrowed from lists, in one go: the database
 * makes all of it or none of it. Everyone else in the group is told. Answers with the poll's id.
 */
export async function startPoll(input: { groupId: string; question: string; each: Each; listId: string; fresh: readonly NewOption[]; borrowed: readonly string[] }): Promise<string> {
  return call<string>('start_poll', {
    p_group: input.groupId,
    p_question: input.question,
    p_picks: input.each,
    p_list: input.listId,
    p_new: sent(input.fresh),
    p_borrowed: [...input.borrowed],
  });
}

/** Add options to an open poll. Anyone in the group can. Answers with how many were added. */
export async function addPollOptions(pollId: string, fresh: readonly NewOption[], borrowed: readonly string[] = []): Promise<number> {
  return (await call<number | null>('add_poll_options', { p_poll: pollId, p_new: sent(fresh), p_borrowed: [...borrowed] })) ?? 0;
}

/**
 * Take one option out of an open poll. A borrowed idea goes back to its list, and one made for
 * the poll is deleted. Answers with how many people had picked it.
 */
export async function removePollOption(pollId: string, ideaId: string): Promise<number> {
  return (await call<number | null>('remove_poll_option', { p_poll: pollId, p_idea: ideaId })) ?? 0;
}

/** Change the question of an open poll. */
export async function renamePoll(pollId: string, question: string): Promise<void> {
  await call('rename_poll', { p_poll: pollId, p_question: question });
}

/** Save this person's vote in an open poll, in place of any they saved before. */
export async function savePollPicks(pollId: string, marks: Marks): Promise<void> {
  await call('save_poll_picks', { p_poll: pollId, p_first: marks.first, p_second: marks.second });
}

/** Take this person's vote back. */
export async function clearPollPicks(pollId: string): Promise<void> {
  await call('clear_poll_picks', { p_poll: pollId });
}

/**
 * Close a poll. `winnerId` is the option this person's screen showed as winning: the database
 * works the winner out itself and refuses if the votes have moved on. For a tie, it is the one
 * of the tied options they chose. Leave it out when nobody has voted. Answers with the winner.
 */
export async function closePoll(pollId: string, winnerId: string | null): Promise<string | null> {
  return (await call<string | null>('close_poll', { p_poll: pollId, p_winner: winnerId })) ?? null;
}

/** Undo closing a poll. False when the ten minutes have passed, and then nothing has changed. */
export async function reopenPoll(pollId: string): Promise<boolean> {
  return Boolean(await call<boolean | null>('reopen_poll', { p_poll: pollId }));
}

/**
 * Delete a poll. Borrowed ideas go back to their lists. `keep` decides what happens to the
 * options made for the poll that it still holds: true puts them on the poll's list as ordinary
 * ideas, false deletes them for everyone.
 */
export async function deletePoll(pollId: string, keep: boolean): Promise<void> {
  await call('delete_poll', { p_poll: pollId, p_keep: keep });
}

/** Put an option that a closed poll still holds on a list. It is an ordinary idea from then on. */
export async function releasePollOption(ideaId: string, listId: string): Promise<void> {
  await call('release_poll_option', { p_idea: ideaId, p_list: listId });
}

/**
 * Nudge the members who have not voted in a poll, with a push to their phones. Answers with the
 * ids of the people nudged: empty when everyone has voted, or was already nudged about this poll
 * in the last 24 hours.
 */
export async function nudgePoll(pollId: string): Promise<string[]> {
  return (await call<string[] | null>('nudge_poll', { p_poll: pollId })) ?? [];
}
