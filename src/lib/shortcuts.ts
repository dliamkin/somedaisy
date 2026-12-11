// The row of shortcuts at the top of a group's page: one chip for each other way of looking at the
// group, each an icon and a word. This row is the one place a person learns what a group can do,
// so every way in looks the same and they are always in the same order.
//
// This file is the rules, with nothing in it that needs a phone: which chips a group has, in what
// order, and what each says. Drawing them is src/components/shortcuts.tsx.

/** The shortcuts there can be, in the order they are shown. */
export const SHORTCUT_KEYS = ['garden', 'calendar', 'polls', 'map', 'done'] as const;

export type ShortcutKey = (typeof SHORTCUT_KEYS)[number];

export type Shortcut = {
  key: ShortcutKey;
  /** The word on the chip. */
  label: string;
  /** What a screen reader says. It holds the word on the chip where it can. "Done" is short for the row, and is read out in full. */
  says: string;
  /**
   * How many things behind the chip are waiting on the person looking, shown as a small number
   * on it. Left out when nothing is, which is the usual case: a number that was always there
   * would stop meaning anything.
   */
  count?: number;
};

const WORDS: Record<ShortcutKey, { label: string; says: string }> = {
  garden: { label: 'Garden', says: 'Garden view' },
  calendar: { label: 'Calendar', says: 'Calendar' },
  polls: { label: 'Polls', says: 'Polls' },
  map: { label: 'Map', says: 'Map' },
  done: { label: 'Done', says: 'Things we did' },
};

/**
 * The shortcuts a group's page shows, in order.
 *
 * - **Garden**, once the group has an idea: something that could grow in it.
 * - **Calendar**, always. It also shows what the group has done.
 * - **Polls**, once the database has polls. It opens the Polls page, where a group's first poll
 *   starts, so it does not wait for there to be one. It is the one chip with a count: how many
 *   open polls the person looking has not voted in.
 * - **Map**, once an idea has a place: something to put on it.
 * - **Done**, always. It opens "Things we did".
 */
export function shortcutsFor(group: {
  /** Whether the group has any idea. */
  ideas: boolean;
  /** Whether any of its ideas has a place. */
  places: boolean;
  /** Whether polls are set up in the database. */
  polls: boolean;
  /** How many open polls the person looking has not voted in. */
  toVote?: number;
}): Shortcut[] {
  const shown: Record<ShortcutKey, boolean> = { garden: group.ideas, calendar: true, polls: group.polls, map: group.places, done: true };
  const toVote = Math.max(0, Math.floor(group.toVote ?? 0));
  return SHORTCUT_KEYS.filter((key) => shown[key]).map((key) => (key === 'polls' && toVote > 0 ? { key, ...WORDS[key], says: waitingSays(toVote), count: toVote } : { key, ...WORDS[key] }));
}

/** What a screen reader says for the Polls chip when polls are waiting: "Polls. 1 waiting for your vote." */
function waitingSays(toVote: number): string {
  return `${WORDS.polls.says}. ${toVote} waiting for your vote.`;
}
