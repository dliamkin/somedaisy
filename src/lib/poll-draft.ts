// A poll while it is being made, before "Start the poll" (src/app/group/[id]/new-poll.tsx).
//
// Nothing is saved until the poll is started. The question, the options and the choices are held
// on the device, and one database call then makes the poll and its new ideas together, so a poll
// can never be half made. These are the rules for what is held: which options there are, how
// many more fit, whether the poll can start, what a pasted block of links holds, and which of
// the group's ideas can be borrowed. Nothing here asks the database.

import { tidyLink } from './links';
import type { NewOption } from './poll-data';
import { OPTIONS_MAX, OPTIONS_MIN, QUESTION_MAX, type Each } from './polls';
import { nameFromTitle } from './preview';

/**
 * One option of a poll that has not started. `new` is one made for the poll, which becomes an
 * idea when the poll starts. `idea` is one of the group's ideas, borrowed from its list.
 */
export type DraftOption =
  | { key: string; kind: 'new'; title: string; link: string | null; note: string | null; picture: string | null }
  | { key: string; kind: 'idea'; ideaId: string };

export type PollDraft = {
  question: string;
  /** The list the winner goes on. */
  listId: string | null;
  each: Each;
  options: DraftOption[];
  /** How many options have ever been made for this poll, so each gets a name of its own even after some are removed. */
  made: number;
};

export function emptyDraft(listId: string | null): PollDraft {
  return { question: '', listId, each: 1, options: [], made: 0 };
}

/**
 * How the New poll page starts: empty, or with a question filled in when the page was opened
 * from one ("Where do we stay?" on the Polls page). The question comes in the page's address, so
 * it is tidied and cut to the length a question may have, like anything typed.
 */
export function draftFrom(listId: string | null, question?: string | null): PollDraft {
  return { ...emptyDraft(listId), question: tidyQuestion(typeof question === 'string' ? question : '').slice(0, QUESTION_MAX).trimEnd() };
}

/** How many more options the poll can take. */
export function roomIn(draft: Pick<PollDraft, 'options'>): number {
  return Math.max(0, OPTIONS_MAX - draft.options.length);
}

/**
 * The poll with new options added, as many as fit. `left` is how many did not, because the poll
 * was full. An option with no name is not added.
 */
export function withNew(draft: PollDraft, fresh: readonly NewOption[]): { draft: PollDraft; added: number; left: number } {
  const named = fresh.map((option) => ({ ...option, title: option.title.replace(/\s+/g, ' ').trim() })).filter((option) => option.title);
  const fits = named.slice(0, roomIn(draft));
  const options: DraftOption[] = fits.map((option, at) => ({
    key: `new:${draft.made + at}`,
    kind: 'new',
    title: option.title,
    link: option.link || null,
    note: option.note?.trim() || null,
    // A picture belongs to a link.
    picture: option.link ? option.image_url || null : null,
  }));
  return { draft: { ...draft, options: [...draft.options, ...options], made: draft.made + fits.length }, added: fits.length, left: named.length - fits.length };
}

/** The ids of the ideas borrowed into the poll so far. */
export function borrowedIn(draft: Pick<PollDraft, 'options'>): string[] {
  return draft.options.flatMap((option) => (option.kind === 'idea' ? [option.ideaId] : []));
}

/** The poll with some of the group's ideas borrowed into it, each once, as many as fit. */
export function withIdeas(draft: PollDraft, ideaIds: readonly string[]): PollDraft {
  const have = new Set(borrowedIn(draft));
  const fresh = [...new Set(ideaIds)].filter((id) => !have.has(id)).slice(0, roomIn(draft));
  return { ...draft, options: [...draft.options, ...fresh.map((ideaId): DraftOption => ({ key: `idea:${ideaId}`, kind: 'idea', ideaId }))] };
}

/** The poll without one of its options. */
export function without(draft: PollDraft, key: string): PollDraft {
  return { ...draft, options: draft.options.filter((option) => option.key !== key) };
}

/** The poll without any borrowed idea that is no longer among those given: one that was deleted, or given a date, while the poll was being made. */
export function keepKnown(draft: PollDraft, canBorrow: ReadonlySet<string>): PollDraft {
  const options = draft.options.filter((option) => option.kind === 'new' || canBorrow.has(option.ideaId));
  return options.length === draft.options.length ? draft : { ...draft, options };
}

/** The question as it will be saved: one line, with no spaces at either end. */
export function tidyQuestion(question: string): string {
  return question.replace(/\s+/g, ' ').trim();
}

/** Whether the poll can start: it has a question, a list for the winner, and two options at least. */
export function canStart(draft: PollDraft): boolean {
  const question = tidyQuestion(draft.question);
  return question.length > 0 && question.length <= QUESTION_MAX && Boolean(draft.listId) && draft.options.length >= OPTIONS_MIN && draft.options.length <= OPTIONS_MAX;
}

/** What the poll still needs before it can start, said under the button. Null when it is ready. */
export function startNeeds(draft: PollDraft): string | null {
  const question = tidyQuestion(draft.question).length > 0;
  const options = draft.options.length >= OPTIONS_MIN;
  if (question && options) return null;
  if (!question && !options) return 'It needs a question and at least two options.';
  return question ? 'It needs at least two options.' : 'It needs a question.';
}

/** Whether leaving the page would lose something worth asking about: the poll has options on it. */
export function worthKeeping(draft: Pick<PollDraft, 'options'>): boolean {
  return draft.options.length > 0;
}

/** "3 so far", beside the heading over the options. */
export function soFar(count: number): string {
  return count === 0 ? 'None yet' : `${count} so far`;
}

/** What is sent to start the poll: the options made for it, and the ideas borrowed, each in the order they were added. */
export function toStart(draft: Pick<PollDraft, 'options'>): { fresh: NewOption[]; borrowed: string[] } {
  const fresh: NewOption[] = [];
  for (const option of draft.options) {
    if (option.kind === 'new') fresh.push({ title: option.title, link: option.link, note: option.note, image_url: option.picture });
  }
  return { fresh, borrowed: borrowedIn(draft) };
}

// ---------- Several links at once ----------

/**
 * The web addresses in what was pasted into the link box. Links are told apart by the lines or
 * spaces between them. A browser drops the line breaks from what is pasted into a one-line box,
 * so two addresses run together are split where the second one starts. Each link is kept once.
 * `unread` is whatever else was there that is not a web address.
 */
export function linksIn(text: string): { links: string[]; unread: string[] } {
  const parts = text
    .split(/[\s,]+|(?=https?:\/\/)/i)
    .map((part) => part.trim())
    .filter(Boolean);
  const links: string[] = [];
  const unread: string[] = [];
  for (const part of parts) {
    const tidy = tidyLink(part);
    if (tidy.ok && tidy.link) {
      if (!links.includes(tidy.link)) links.push(tidy.link);
    } else if (!unread.includes(part)) {
      unread.push(part);
    }
  }
  return { links, unread };
}

/** What reading a page gave: its picture and its title, either of which may be missing. */
export type PageRead = { picture: string | null; title: string | null };

/**
 * Read several links and make an option of each one whose page gave a name. `read` asks for one
 * page (`fetchPreview` in `src/lib/preview.ts`). A few are asked for at a time, and `onRead` is
 * told as each one comes back. `unread` are the links whose pages gave no name, in the order
 * they were given, for the person to type in themselves.
 */
export async function readLinks(
  links: readonly string[],
  read: (link: string) => Promise<PageRead>,
  onRead?: (done: number, of: number) => void,
  atOnce = 3,
): Promise<{ options: NewOption[]; unread: string[] }> {
  const found: (NewOption | null)[] = links.map(() => null);
  let next = 0;
  let done = 0;
  const worker = async () => {
    while (next < links.length) {
      const at = next;
      next += 1;
      const link = links[at];
      let page: PageRead = { picture: null, title: null };
      try {
        page = await read(link);
      } catch {
        // A page that cannot be read is one for the person to type in.
      }
      const title = page.title ? nameFromTitle(page.title) : '';
      if (title) found[at] = { title, link, image_url: page.picture };
      done += 1;
      onRead?.(done, links.length);
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(atOnce, links.length)) }, worker));
  return {
    options: found.filter((option): option is NewOption => option !== null),
    unread: links.filter((_, at) => found[at] === null),
  };
}

/** "Added 4 options.", said after several links were read. */
export function addedLine(added: number): string {
  return added === 1 ? 'Added 1 option.' : `Added ${added} options.`;
}

// ---------- Borrowing the group's ideas ----------

/** Why an idea cannot be borrowed into a poll, said on its faded row. Null when it can be. */
export type NoBorrow = 'Has a date already' | 'In another poll' | 'Finding a day';

/** One of the group's ideas on the "Pick from ideas" page. */
export type Borrowable<I> = { idea: I; why: NoBorrow | null };

type BorrowIdea = { id: string; list_id: string; planned_for: string | null; checked_at?: string | null; poll_id?: string | null };

/**
 * The ideas "Pick from ideas" lists, each with why it cannot be picked, if it cannot.
 *
 * `ideas` are the ideas on the group's lists. `lent` are the ideas an open poll has borrowed,
 * which are shown faded so nobody wonders where they went. `asked` are the ideas the group is
 * finding a day for. An idea ticked off on a checklist is done, and is not listed, like the
 * ideas on "Things we did". Ideas that can be picked come before those that cannot.
 */
export function borrowable<I extends BorrowIdea>(ideas: readonly I[], lent: readonly I[], asked: ReadonlySet<string>): Borrowable<I>[] {
  const rows: Borrowable<I>[] = [];
  for (const idea of ideas) {
    if (idea.checked_at) continue;
    rows.push({ idea, why: idea.planned_for ? 'Has a date already' : asked.has(idea.id) ? 'Finding a day' : null });
  }
  for (const idea of lent) rows.push({ idea, why: 'In another poll' });
  return [...rows.filter((row) => !row.why), ...rows.filter((row) => row.why)];
}

/** The button under "Pick from ideas": "Add 2 to the poll". */
export function addToPollLabel(count: number): string {
  return count === 0 ? 'Add to the poll' : `Add ${count} to the poll`;
}

// ---------- Between the two pages ----------

// "Pick from ideas" is a page of its own, opened from the page that makes the poll. The poll
// being made stays on that first page, so the two leave word for each other here, the way the
// pages that pick a list do in `src/lib/data.ts`: what is already in the poll and how many more
// fit on the way there, and the ideas that were picked on the way back.
type Picking = { already: string[]; room: number };
const picking = new Map<string, Picking>();
const picked = new Map<string, string[]>();

export function startPicking(groupId: string, state: Picking): void {
  picking.set(groupId, state);
  picked.delete(groupId);
}
/** What "Pick from ideas" was opened with. Null when the page was opened some other way, such as by reloading it. */
export function pickingFor(groupId: string): Picking | null {
  return picking.get(groupId) ?? null;
}
export function leavePicked(groupId: string, ideaIds: readonly string[]): void {
  picked.set(groupId, [...ideaIds]);
}
/** The ideas picked since the last look, once. */
export function takePicked(groupId: string): string[] {
  const ids = picked.get(groupId) ?? [];
  picked.delete(groupId);
  picking.delete(groupId);
  return ids;
}
