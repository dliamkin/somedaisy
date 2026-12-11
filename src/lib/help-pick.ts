// "Help us pick": the left button at the foot of a group's page, and the sheet it opens. A group
// that cannot decide has three ways out, and they used to be in three places. Here they are side
// by side: let the daisy choose ("Surprise us", which is "Pick for us"), ask everyone (a poll),
// or find a day everyone is free for one idea.
//
// A way is only listed when it can be used. With "Surprise us" alone there is nothing to choose
// between, so the button keeps its old name and opens "Pick for us" itself.
//
// This file is the rules, with nothing in it that needs a phone. Drawing it is
// src/components/help-pick.tsx.

import type { Idea, List } from './data';
import { optionsOf } from './list-options';

/** The ways to decide, in the order the sheet lists them. */
export const HELP_WAYS = ['surprise', 'poll', 'day'] as const;

export type HelpWay = (typeof HELP_WAYS)[number];

/** The button and the sheet's title, once there is more than one way. */
export const HELP_TITLE = 'Help us pick';
/** The button while "Surprise us" is the only way. It opens the page of the same name. */
export const PICK_FOR_US = 'Pick for us';
/** The sheet's title while it lists the ideas a day can be found for. */
export const WHICH_IDEA = 'Which idea?';
/** The button under that list, which brings the ways back. */
export const OTHER_WAYS = 'Back';

/** What each way is called, and the one line under its name. */
export const HELP_SAYS: Record<HelpWay, { title: string; about: string }> = {
  surprise: { title: 'Surprise us', about: 'One idea, picked by chance from the ones everyone is in on.' },
  poll: { title: 'Ask everyone', about: 'Start a poll. Everyone votes on a few options.' },
  day: { title: 'Find a day', about: 'See when everyone is free for an idea.' },
};

/**
 * The ways this group can use, in order. "Surprise us" is always there. "Ask everyone" needs a
 * database with polls in it (`polls`). "Find a day" needs a database that keeps the days people
 * are free (`days`), somebody to ask (`people` is how many are in the group) and an idea a day
 * could be found for (`toDate` is how many there are, see `ideasForADay`).
 */
export function helpWays(group: { polls: boolean; days: boolean; people: number; toDate: number }): HelpWay[] {
  return HELP_WAYS.filter((way) => (way === 'poll' ? group.polls : way === 'day' ? group.days && group.people > 1 && group.toDate > 0 : true));
}

/** Whether the button opens the sheet. With one way it opens that way. */
export function opensSheet(ways: HelpWay[]): boolean {
  return ways.length > 1;
}

/** What the button says. */
export function helpButton(ways: HelpWay[]): string {
  return opensSheet(ways) ? HELP_TITLE : PICK_FOR_US;
}

/**
 * The ideas a day can be found for: the ones with no date, on a list whose ideas can be given
 * one. The ones the group is already finding a day for come first (`asked` is their ids), since
 * those are the ones somebody is waiting on. Then the rest. Each part keeps the order it was
 * given in, which on a group's page is newest first.
 */
export function ideasForADay(ideas: Idea[], lists: List[], asked: ReadonlySet<string>): Idea[] {
  const dates = new Set(lists.filter((list) => optionsOf(list).dates).map((list) => list.id));
  const open = ideas.filter((idea) => !idea.planned_for && dates.has(idea.list_id));
  return [...open.filter((idea) => asked.has(idea.id)), ...open.filter((idea) => !asked.has(idea.id))];
}

/**
 * The line under an idea on that list. `finding` is how far finding a day for it has got, in the
 * words its card under "Up next" uses (`findingLine` in src/lib/up-next.ts), and null while
 * nobody is asking. Then the line is the list the idea is on.
 */
export function dayIdeaLine(listName: string | null | undefined, finding: string | null): string | null {
  return finding ?? (listName || null);
}
