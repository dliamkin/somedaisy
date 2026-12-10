// The practice rounds together: which there are, which one is on show, and how one leads to
// another.
//
// There are three. The basics (src/lib/tour.ts) open by themselves for someone new, and are what
// the app is for: add an idea, say you are in, pick a day, do it. The other two are shorter and
// are never opened for anyone: a practice poll (src/lib/tour-poll.ts) and a practice map
// (src/lib/tour-map.ts). They are offered on the last page of a round, under "More to try", so a
// newcomer who has had enough goes straight on to making a group. "Redo the tutorial" opens a
// page that offers all three, so someone who has used the app for a while can try only what is
// new to them.
//
// A sitting is one time the tutorial is open, from when it opens until it is closed. This file
// keeps what a sitting is at: the page on show, each round's own place, and the pages that led
// here, which is where the back arrow and "Skip" lead out of a round that was opened from
// another page. Nothing here needs a phone. Drawing it is src/components/tour.tsx.

import { PRACTICE_RECAP, PRACTICE_START, practiceAfter, practiceFriends, practiceSays, STEP_COUNT, stepLine, stepsDone, type Move, type Practice } from './tour';
import { MAP_RECAP, MAP_START, MAP_STEP_COUNT, mapAfter, mapSays, mapStepLine, mapStepsDone, type MapMove, type MapPractice } from './tour-map';
import { POLL_RECAP, POLL_START, POLL_STEP_COUNT, pollAfter, pollSays, pollStepLine, pollStepsDone, type PollMove, type PollPractice } from './tour-poll';

export type RoundName = 'basics' | 'poll' | 'map';

/** The rounds, in the order they are offered. */
export const ROUNDS: readonly RoundName[] = ['basics', 'poll', 'map'];

/** A page of the tutorial: the one that offers the rounds, or one of the rounds. */
export type Page = 'menu' | RoundName;

export type Sitting = {
  /** What is on show. */
  on: Page;
  /** The pages that led here, oldest first. Empty for the page the tutorial opened on. */
  trail: Page[];
  basics: Practice;
  poll: PollPractice;
  map: MapPractice;
};

/**
 * How a sitting starts. For a newcomer it is the basics, at once. For someone who asked for the
 * tutorial, from the account screen or a group's settings, it is the page that offers the rounds.
 */
export function sittingStart(asked: boolean): Sitting {
  return { on: asked ? 'menu' : 'basics', trail: [], basics: PRACTICE_START, poll: POLL_START, map: MAP_START };
}

/**
 * One thing done in a sitting. "open" starts a round from a page that offers it. "back" is the
 * arrow at the top and the phone's back button. "leave" is "Skip". The rest are a tap inside the
 * round of that name.
 */
export type SittingMove = { do: 'open'; round: RoundName } | { do: 'back' } | { do: 'leave' } | { do: 'basics'; tap: Move } | { do: 'poll'; tap: PollMove } | { do: 'map'; tap: MapMove };

/** Whether the round on show is at its last page. */
export function atEnd(now: Sitting): boolean {
  return now.on !== 'menu' && now[now.on].at === 'end';
}

/**
 * The rounds the page on show offers. The page that offers the rounds has all three. The last
 * page of a round has the others that have not been finished in this sitting. Every other page
 * offers none.
 */
export function offered(now: Sitting): RoundName[] {
  if (now.on === 'menu') return [...ROUNDS];
  if (!atEnd(now)) return [];
  return ROUNDS.filter((round) => round !== now.on && now[round].at !== 'end');
}

/** Back to the page that led here. The very same sitting when there is none. */
function stepOut(now: Sitting): Sitting {
  if (now.trail.length === 0) return now;
  return { ...now, on: now.trail[now.trail.length - 1], trail: now.trail.slice(0, -1) };
}

/**
 * The sitting after something is done. Whatever does not belong to the page on show changes
 * nothing, and the very same sitting is handed back, which is how a caller knows.
 *
 * A round that is opened always starts from its first step, even one that was left partway.
 * "back" undoes a step of the round on show, and from its first step goes back to the page it
 * was opened from. "leave" goes back to that page from any step. Neither changes anything where
 * there is no such page: then the tutorial itself is what is left, and closing it is the
 * caller's to do.
 */
export function sittingAfter(now: Sitting, move: SittingMove): Sitting {
  switch (move.do) {
    case 'open': {
      if (!offered(now).includes(move.round)) return now;
      const fresh = { basics: PRACTICE_START, poll: POLL_START, map: MAP_START };
      return { ...now, on: move.round, trail: [...now.trail, now.on], [move.round]: fresh[move.round] };
    }
    case 'back': {
      const within = now.on === 'basics' ? sittingAfter(now, { do: 'basics', tap: { do: 'back' } }) : now.on === 'poll' ? sittingAfter(now, { do: 'poll', tap: { do: 'back' } }) : now.on === 'map' ? sittingAfter(now, { do: 'map', tap: { do: 'back' } }) : now;
      return within === now ? stepOut(now) : within;
    }
    case 'leave':
      return stepOut(now);
    case 'basics': {
      if (now.on !== 'basics') return now;
      const next = practiceAfter(now.basics, move.tap);
      return next === now.basics ? now : { ...now, basics: next };
    }
    case 'poll': {
      if (now.on !== 'poll') return now;
      const next = pollAfter(now.poll, move.tap);
      return next === now.poll ? now : { ...now, poll: next };
    }
    case 'map': {
      if (now.on !== 'map') return now;
      const next = mapAfter(now.map, move.tap);
      return next === now.map ? now : { ...now, map: next };
    }
  }
}

/** Whether the back arrow has anywhere to go: everywhere but the page the tutorial opened on, at its first step. */
export function sittingCanGoBack(now: Sitting): boolean {
  return sittingAfter(now, { do: 'back' }) !== now;
}

/** What a page says and where it stands, whichever round it belongs to. */
export type Face = {
  title: string;
  words: string;
  /** The one thing to tap, on a line of its own. Null on a page that asks for nothing. */
  tap: string | null;
  /** How many of the round's steps are finished, of how many, and that in words. Null on the page that offers the rounds, which has no steps. */
  steps: { done: number; of: number; line: string } | null;
  /** The last page of a round, which lists what `recap` holds. */
  end: boolean;
  recap: { title: string; words: string }[];
  /** A name for the page as it stands, different at every step, so its words are said afresh as it changes. */
  key: string;
};

/** What the page that offers the rounds says. */
export const MENU_SAYS = { title: 'Pick a round', words: 'Each one is a short practice in a pretend group. Nothing in it is saved or sent to anyone.' } as const;

/** What the bar at the top says on the page that offers the rounds, where a round has "Practice round" and "Skip". */
export const MENU_BAR = { pill: 'Tutorial', close: 'Close', closeSays: 'Close the tutorial' } as const;

/** The face of the page on show. */
export function faceOf(now: Sitting, friends: [string, string] = practiceFriends()): Face {
  if (now.on === 'menu') return { ...MENU_SAYS, tap: null, steps: null, end: false, recap: [], key: 'menu' };
  if (now.on === 'poll') {
    const { at } = now.poll;
    return { ...pollSays(now.poll, friends), steps: { done: pollStepsDone(at), of: POLL_STEP_COUNT, line: pollStepLine(at) }, end: at === 'end', recap: POLL_RECAP, key: `poll-${at}` };
  }
  if (now.on === 'map') {
    const { at } = now.map;
    return { ...mapSays(now.map), steps: { done: mapStepsDone(at), of: MAP_STEP_COUNT, line: mapStepLine(at) }, end: at === 'end', recap: MAP_RECAP, key: `map-${at}` };
  }
  const { at } = now.basics;
  // The celebration is over the plan, whose words stay as they are under it.
  return { ...practiceSays(now.basics, friends), steps: { done: stepsDone(at), of: STEP_COUNT, line: stepLine(at) }, end: at === 'end', recap: PRACTICE_RECAP, key: `basics-${at === 'cheer' ? 'done' : at}` };
}

/** What a round is called where it is offered, a line about it, and how many steps it has. */
export const ROUND_CARDS: Record<RoundName, { title: string; words: string; steps: number }> = {
  basics: { title: 'The basics', words: "Add an idea, see who's in, pick a day and do it.", steps: STEP_COUNT },
  poll: { title: 'Polls', words: "For when your group can't decide.", steps: POLL_STEP_COUNT },
  map: { title: 'The map', words: 'See where your ideas are.', steps: MAP_STEP_COUNT },
};

/** "4 steps", on a round's card. */
export function stepsCount(count: number): string {
  return count === 1 ? '1 step' : `${count} steps`;
}

/** The heading over the rounds a last page offers. */
export const MORE_TO_TRY = 'More to try';

/** What a round's card is called for a screen reader: "Try Polls. For when your group can't decide. 4 steps." */
export function roundSays(round: RoundName): string {
  const card = ROUND_CARDS[round];
  return `Try ${card.title}. ${card.words} ${stepsCount(card.steps)}.`;
}
