// Big cards or small rows: the two ways a group's page can show its ideas
// (docs/LAYOUT-GROUP-PAGE.md, section 7).
//
// A big card is the idea's whole card, as the page always showed it. A small row is one line
// about 72 tall: the idea's picture or its list's square, its name, its list and who added it,
// how many comments it has, and one thing to tap at the right. About seven fit on a screen where
// one card did. A tap anywhere else on a row brings up the idea's whole card on a sheet, so
// everything a card can do is one tap away.
//
// Nothing here asks the database or the device. These are the rules and the words, so the row,
// the switch and the tests agree. Keeping the choice on the device is in idea-view-state.ts.

/** How the ideas are shown. */
export type IdeaView = 'cards' | 'rows';

/** Both, in the order the switch has them. */
export const IDEA_VIEWS: readonly IdeaView[] = ['cards', 'rows'];

/** What each half of the switch is called, for a screen reader and for the words over a mouse. */
export const IDEA_VIEW_SAYS: Record<IdeaView, string> = { cards: 'Big cards', rows: 'Small rows' };

/** What the switch as a whole is called. */
export const IDEA_VIEW_LABEL = 'How ideas are shown';

/** What was saved on the device, made safe. Anything that is not "rows" is big cards, which is how the page starts. */
export function toIdeaView(saved: unknown): IdeaView {
  return saved === 'rows' ? 'rows' : 'cards';
}

/**
 * The one thing to tap at the right of a small row:
 *
 * - `in`: "I'm in" with its count, on a list that gives dates.
 * - `thumbs`: thumbs up and down, on a list that only keeps things.
 * - `tick`: "Mark as done" on a checklist, and "Undo" on anything that is marked.
 */
export type RowControl = 'in' | 'thumbs' | 'tick';

/**
 * Which of those a row gets. It follows the idea's whole card: an idea that is marked as done can
 * always be unmarked, whatever its list has become, and a checklist's idea that has a date is
 * finished with "We did it!" on its card, so it is not offered a tick here.
 */
export function rowControl({ toDo, checkable, done, planned }: { toDo: boolean; checkable: boolean; done: boolean; planned: boolean }): RowControl {
  if (done) return 'tick';
  if (checkable && !planned) return 'tick';
  return toDo ? 'in' : 'thumbs';
}

/** What is known about a row's idea, for its words. `addedBy` and `doneBy` are names as a card says them: "you" for the person looking. */
export type RowIdea = {
  title: string;
  /** The list it is on, when that is known. */
  listName: string | null;
  addedBy: string;
  /** Marked as done on its list. */
  done: boolean;
  /** Who marked it, or null when that is not known. */
  doneBy: string | null;
  comments: number;
};

/** The line under a row's name: "Barcelona · stef", or "Camping kit · Done by Maya" once it is marked. */
export function rowLine({ listName, addedBy, done, doneBy }: Pick<RowIdea, 'listName' | 'addedBy' | 'done' | 'doneBy'>): string {
  const who = done ? (doneBy ? `Done by ${doneBy}` : 'Done') : addedBy;
  return listName ? `${listName} · ${who}` : who;
}

/** What a screen reader hears for the row: "Flamenco in Triana. Seville, added by Syrnik. 5 comments. Opens the idea." */
export function rowSays({ title, listName, addedBy, done, doneBy, comments }: RowIdea): string {
  const who = done ? (doneBy ? `done by ${doneBy}` : 'done') : `added by ${addedBy}`;
  const about = listName ? `${listName}, ${who}.` : `${who.charAt(0).toUpperCase()}${who.slice(1)}.`;
  const said = comments === 0 ? '' : comments === 1 ? ' 1 comment.' : ` ${comments} comments.`;
  return `${title}. ${about}${said} Opens the idea.`;
}

/** The words on a row's "I'm in": with how many are in, once anyone is. The same as on a card. */
export function inWords(ups: number): string {
  return ups > 0 ? `I'm in · ${ups}` : "I'm in";
}

/** What a screen reader hears for a row's "I'm in". Every row has one, so it says which idea. */
export function inSays(title: string, ups: number): string {
  return `I'm in for ${title}, ${ups}`;
}

/** What a screen reader hears for a row's thumb: "Thumbs up for Moon Unit, 2 people". */
export function thumbSays(way: 'up' | 'down', title: string, count: number): string {
  const thumb = `Thumbs ${way} for ${title}`;
  return count === 0 ? thumb : count === 1 ? `${thumb}, 1 person` : `${thumb}, ${count} people`;
}

/** What a screen reader hears for a row's tick. The same words as the button on a card. */
export function tickSays(title: string, done: boolean): string {
  return done ? `Undo: ${title} is not done` : `Mark ${title} as done`;
}
