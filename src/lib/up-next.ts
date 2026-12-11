// "Up next" on a group's page: one row of small cards for everything that is under way. A plan,
// an idea the group is finding a day for, an open poll. It took the place of "Coming up", which
// showed each plan as its whole card and pushed the ideas off the first screen.
//
// This file is the rules, with nothing in it that needs a phone: what each card says, whether it
// needs the person looking, and the order the cards go in. Drawing them is
// src/components/up-next.tsx. The words for a date, for how long there is to go, for a board and
// for who has answered are the ones the rest of the app uses.

import { answeredLine } from './free-days';
import { finishable, planPill, restOfSpan, shortSpan } from './plans';
import { votedLine } from './polls';

/** What a card is about: a plan, an idea the group is finding a day for, or a poll. */
export type UpNextKind = 'plan' | 'ask' | 'poll';

/**
 * The one thing a card's button does, on a card that needs the person looking: vote in a poll,
 * say a plan was done, add today's entry to a daily challenge, or say which days they are free.
 * They are in the order such cards go in.
 */
export const UP_NEXT_ACTIONS = ['vote', 'finish', 'board', 'days'] as const;
export type UpNextAction = (typeof UP_NEXT_ACTIONS)[number];

/**
 * The words on each button. They are the words the same button has on an idea's card and a poll's,
 * but for "Add days", which is "Add your days" there: a small card has less room, and a longer
 * button would cut off the line that says how many have answered. A screen reader hears it in full.
 */
export const UP_NEXT_BUTTONS: Record<UpNextAction, string> = { vote: 'Vote', finish: 'We did it!', board: "Add today's", days: 'Add days' };

/** A plan: an idea with a date. */
export type UpNextPlan = {
  id: string;
  title: string;
  planned_for: string;
  planned_until?: string | null;
  /** Its daily board, when it has one, as `boardSummary` gives it: where it stands, and whether the person looking still has today's entry to add. */
  board?: { line: string; todo: boolean } | null;
};

/** An idea with no date that the group is finding a day for, with how far that has got (`askSummary`). */
export type UpNextAsk = { id: string; title: string; answered: number; of: number; mine: boolean };

/** An open poll, with whether the person looking has voted and how many members have. */
export type UpNextPoll = { id: string; question: string; created_at: string; voted: boolean; votedCount: number; of: number };

export type UpNextCard = {
  /** One for each card: its kind and its id. */
  key: string;
  kind: UpNextKind;
  /** The idea's id, or the poll's. */
  id: string;
  /** The idea's name, or the poll's question. */
  title: string;
  /** The line under the name: what kind of thing it is and where it stands. */
  line: string;
  /** The whole card for a screen reader: the name, the line with nothing left out, and what a tap opens. */
  says: string;
  /** What the card's button does. Null on a card that does not need the person looking, which has a caret. */
  action: UpNextAction | null;
  /** The button for a screen reader, which hears it without the card round it. */
  buttonSays: string | null;
  /** The day in the box at the left, for a plan. Null for anything else, which has an icon there. */
  day: Date | null;
};

/** A line as a screen reader should hear it: the dots between its parts are for the eye. */
const spoken = (line: string) => line.replace(/ · /g, ', ');

/** A name as a sentence of its own. One that already ends in a mark, as a poll's question does, keeps it. */
const named = (title: string) => (/[.?!]$/.test(title) ? title : `${title}.`);

/**
 * A plan's card. A plan needs the person looking in two cases: its time has come, so it can be
 * marked as done ("We did it!"), or it has a daily board and they have not added today's entry.
 * When both are true the board comes first, because marking the plan as done closes its board.
 *
 * The line leaves out what the box at the left already shows, the plan's first day: "Plan · 7 PM ·
 * in 9 days", or "Plan · to Thu 10 Dec · Day 3 of 7" for one that lasts several days. A screen
 * reader, which has no box, is told the date in full.
 */
function planCard(plan: UpNextPlan, now: Date): UpNextCard {
  const where = planPill(plan.planned_for, plan.planned_until, now).words;
  const board = plan.board?.todo ? plan.board : null;
  const action: UpNextAction | null = board ? 'board' : finishable(plan.planned_for, plan.planned_until, now) ? 'finish' : null;
  const line = board ? board.line : `Plan · ${restOfSpan(plan.planned_for, plan.planned_until, now)} · ${where}`;
  const full = board ? `Daily challenge, ${spoken(board.line)}` : `Plan, ${shortSpan(plan.planned_for, plan.planned_until, now)}, ${where}`;
  return {
    key: `plan:${plan.id}`,
    kind: 'plan',
    id: plan.id,
    title: plan.title,
    line,
    says: `${named(plan.title)} ${full}. Opens the plan.`,
    action,
    buttonSays: action === 'board' ? `Add today's for ${plan.title}` : action === 'finish' ? `We did it! ${plan.title}` : null,
    day: new Date(plan.planned_for),
  };
}

/** The line about an idea the group is finding a day for: how many of them have said when they are free. */
export function findingLine(answered: number, of: number): string {
  return `Finding a day · ${answeredLine(answered, of)}`;
}

/** The card of an idea the group is finding a day for. It needs the person looking until they have said which days they are free. */
function askCard(ask: UpNextAsk): UpNextCard {
  const line = findingLine(ask.answered, ask.of);
  return {
    key: `ask:${ask.id}`,
    kind: 'ask',
    id: ask.id,
    title: ask.title,
    line,
    says: `${named(ask.title)} ${spoken(line)}. Opens the days people are free.`,
    action: ask.mine ? null : 'days',
    buttonSays: ask.mine ? null : `Add your days for ${ask.title}`,
    day: null,
  };
}

/** An open poll's card. It needs the person looking until they have voted. */
function pollCard(poll: UpNextPoll): UpNextCard {
  const line = `Poll · ${votedLine(poll.votedCount, poll.of)}${poll.voted ? ' · you voted' : ''}`;
  return {
    key: `poll:${poll.id}`,
    kind: 'poll',
    id: poll.id,
    title: poll.question,
    line,
    says: `${named(poll.question)} ${spoken(line)}. Opens the poll.`,
    action: poll.voted ? null : 'vote',
    buttonSays: poll.voted ? null : `Vote: ${poll.question}`,
    day: null,
  };
}

/**
 * The cards under "Up next", in order:
 *
 * 1. The cards that need the person looking. A poll they have not voted in, then a plan whose
 *    time has come, then a daily challenge they have not added to today, then an idea the group
 *    is finding a day for that they have not answered.
 * 2. The other plans, soonest first.
 * 3. The ideas the group is finding a day for that they have answered.
 * 4. The polls they have voted in, newest first.
 *
 * Within one kind, plans go soonest first and polls newest first. Ideas the group is finding a
 * day for keep the order they were given in.
 *
 * An idea is one card. A plan with a daily board is the plan's card, and an idea with a date is
 * not also given here as one the group is finding a day for: the page leaves those out.
 */
export function upNext(things: { plans: readonly UpNextPlan[]; asks?: readonly UpNextAsk[]; polls?: readonly UpNextPoll[] }, now: Date): UpNextCard[] {
  const plans = [...things.plans].sort((a, b) => new Date(a.planned_for).getTime() - new Date(b.planned_for).getTime()).map((plan) => planCard(plan, now));
  const asks = (things.asks ?? []).map(askCard);
  const polls = [...(things.polls ?? [])].sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime()).map(pollCard);
  const all = [...polls, ...plans, ...asks];
  return [...UP_NEXT_ACTIONS.flatMap((action) => all.filter((card) => card.action === action)), ...plans.filter((card) => !card.action), ...asks.filter((card) => !card.action), ...polls.filter((card) => !card.action)];
}

/** How many cards there are, for a screen reader, which hears the heading's number without its heading: "3 things". */
export function upNextCount(count: number): string {
  return count === 1 ? '1 thing' : `${count} things`;
}
