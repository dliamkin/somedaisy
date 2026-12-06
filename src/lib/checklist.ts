// A checklist: a list whose ideas can be marked as done where they are, such as what to pack or
// what to buy. A marked idea stays on its list, under the ones still to do, and anyone in the
// group can take the mark off again. It is only a mark: no points, no stamp, and nothing moves to
// "Things we did". That is what "We did it!" on an idea with a date is for.
//
// Which lists are checklists is in src/lib/list-options.ts (`isChecklist`). The mark is kept on
// the idea (supabase/updates/033-checklists.sql), where the database writes when and who.
// Nothing here stores anything.

import { timeAgo } from './comments';
import type { Idea } from './data';

/** Whether an idea has been marked as done on its list. */
export function isChecked(idea: Pick<Idea, 'checked_at'>): boolean {
  return Boolean(idea.checked_at);
}

const at = (time: string | null | undefined) => (time ? new Date(time).getTime() : 0);

/**
 * Ideas in the order a list shows them: what is still to do first, and what is done after it,
 * since there is no reason to read past the finished things to reach the rest.
 *
 * What is still to do stays in the order it was given, which is newest first. With `oldestFirst`,
 * which is how a checklist shows itself, it is the other way round: whatever has waited longest
 * is at the top. What is done always has the most recently marked first, so the one just marked
 * is the first of them, where its "Undo" is easy to find.
 */
export function doneLast<T extends Pick<Idea, 'id' | 'created_at' | 'checked_at'>>(ideas: readonly T[], oldestFirst: boolean): T[] {
  const open = ideas.filter((idea) => !isChecked(idea));
  const done = ideas.filter(isChecked);
  if (oldestFirst) open.sort((a, b) => at(a.created_at) - at(b.created_at) || a.id.localeCompare(b.id));
  done.sort((a, b) => at(b.checked_at) - at(a.checked_at) || a.id.localeCompare(b.id));
  return [...open, ...done];
}

/**
 * The words on a done idea in place of who added it: "Done by Sam · 5 min ago". `who` is the
 * person's name as the card says it ("you" for the person looking), or null when it is not known,
 * which is the case once that person has deleted their account.
 */
export function doneWords(checkedAt: string, who: string | null, now: Date): string {
  return `${who ? `Done by ${who}` : 'Done'} · ${timeAgo(checkedAt, now)}`;
}

/** How much of a checklist is done: "3 of 7 done", or "All done". Null for a list with nothing on it. */
export function progressLine(ideas: readonly Pick<Idea, 'checked_at'>[]): string | null {
  if (ideas.length === 0) return null;
  const done = ideas.filter(isChecked).length;
  return done === ideas.length ? 'All done' : `${done} of ${ideas.length} done`;
}

/**
 * An idea as it will be once its mark is saved, so its card can answer the tap at once. The
 * database writes its own time over this one.
 */
export function withCheck<T extends Pick<Idea, 'checked_at' | 'checked_by'>>(idea: T, done: boolean, userId: string, now: Date): T {
  return { ...idea, checked_at: done ? now.toISOString() : null, checked_by: done ? userId : null };
}
