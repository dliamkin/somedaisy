// What a list asks for. Every list needs a name for each idea, and nothing else. A list can also
// let its ideas be given a date, and show a link box and a note box on the form for a new idea.
// Movies, Places and Food want all of that. A list such as "Song titles" may want only the name.
// A list with no dates can instead let its ideas be marked as done where they are: a checklist.
//
// The choices are kept on the list (supabase/updates/015-list-options.sql, and 033-checklists.sql
// for the checklist). A list without them, which is every list made before those updates, gives
// dates, shows both boxes, and is not a checklist.
//
// A list can also show a box for where an idea is (supabase/updates/039-idea-places.sql). That
// one is not on or off to begin with: until its people choose, a list follows its kind. Things
// to do are somewhere, so their form shows the box. A checklist and just a list leave it off.

export type ListOptions = {
  /** Its ideas can be given a date, turning them into plans. */
  dates: boolean;
  /** Its ideas can be marked as done on the list itself, and stay there. Only ever true without dates. */
  checks: boolean;
  /** The form for an idea shows the link box. */
  links: boolean;
  /** The form for an idea shows the note box. */
  notes: boolean;
  /**
   * The form for an idea shows the place box. Only there once someone has chosen: left out, the
   * list follows its kind (see `showsPlaces`).
   */
  places?: boolean;
};

/** Whether the form for an idea on a list with these choices shows the place box. */
export function showsPlaces(options: ListOptions): boolean {
  return options.places ?? options.dates;
}

/** What every list was before lists had choices: things to do, with a link and a note. */
export const ALL_ON: ListOptions = { dates: true, checks: false, links: true, notes: true };
export const NAME_ONLY: ListOptions = { dates: false, checks: false, links: false, notes: false };
/** A checklist as it starts out: the name alone, and a way to mark each thing as done. */
export const CHECKLIST: ListOptions = { dates: false, checks: true, links: false, notes: false };

/**
 * The three kinds of list, which is how the choice is put to people. "todo" is things to go and
 * do: its ideas can be given a date. "check" is a checklist, such as what to pack: no dates, and
 * each thing can be marked as done. "keep" is just a list, such as names for a band. The kind is
 * not stored by itself: it is whether the list gives dates and, when it does not, whether its
 * ideas can be marked as done.
 */
export type ListKind = 'todo' | 'check' | 'keep';

/** What each kind is called, wherever a list's kind is said. */
export const KIND_NAMES: Record<ListKind, string> = { todo: 'Things to do', check: 'Checklist', keep: 'Just a list' };

export function kindOf(options: ListOptions): ListKind {
  return options.dates ? 'todo' : options.checks ? 'check' : 'keep';
}

/**
 * The choices after a kind is picked. For a list that is being made (`fresh`), the kind sets
 * everything: things to do ask for a link and a note as well, and a checklist and just a list ask
 * for the name alone. The link and the note can then be changed. For a list that already exists
 * only the kind changes, so its link and note boxes stay as its people left them.
 *
 * The place box goes with the kind either way, unless someone has switched it by hand on a list
 * that already exists: then it stays as they left it, like the link and the note.
 */
export function withKind(options: ListOptions, kind: ListKind, fresh: boolean): ListOptions {
  if (kindOf(options) === kind) return options;
  if (fresh) return kind === 'todo' ? ALL_ON : kind === 'check' ? CHECKLIST : NAME_ONLY;
  return { ...options, dates: kind === 'todo', checks: kind === 'check' };
}

type Stored = { dates?: boolean | null; checks?: boolean | null; links?: boolean | null; notes?: boolean | null; places?: boolean | null };

/**
 * A list's choices. Dates, the link and the note count as turned on when nothing is said, or when
 * the list is not there. Marking as done is the other way round: it is off unless the list says
 * so, and off on any list that gives dates, where "We did it!" is how a thing is finished. The
 * place box is only said when the list says it.
 */
export function optionsOf(list: Stored | null | undefined): ListOptions {
  const dates = list?.dates !== false;
  const options: ListOptions = { dates, checks: !dates && list?.checks === true, links: list?.links !== false, notes: list?.notes !== false };
  return typeof list?.places === 'boolean' ? { ...options, places: list.places } : options;
}

export function sameOptions(a: ListOptions, b: ListOptions): boolean {
  return a.dates === b.dates && a.checks === b.checks && a.links === b.links && a.notes === b.notes && a.places === b.places;
}

/** Whether the ideas on a list can be marked as done there, and stay on it once they are. */
export function isChecklist(list: Stored | null | undefined): boolean {
  return optionsOf(list).checks;
}

/**
 * Whether an idea is something to go and do, or only something kept on a list. It is something to
 * do when its list gives dates, or when it already has a date from before the list stopped giving
 * them. Things to do are answered with "I'm in" and can be planned. Things that are only kept,
 * such as names for a band, get a thumbs up or down and nothing to plan.
 */
export function isToDo(list: Stored | null | undefined, plannedFor?: string | null): boolean {
  return optionsOf(list).dates || Boolean(plannedFor);
}

/**
 * Which boxes the form for an idea shows. A box the list has turned off still shows while it
 * has something in it, so an idea moved from another list can have its link, note or place
 * changed or taken off. The "good for" tags and "Count me in" go with dates: they are about
 * things to go and do.
 */
export function formShows(
  list: Stored | null | undefined,
  has: { link: boolean; note: boolean; place?: boolean },
): { link: boolean; note: boolean; place: boolean; tags: boolean; countMeIn: boolean } {
  const options = optionsOf(list);
  return { link: options.links || has.link, note: options.notes || has.note, place: showsPlaces(options) || Boolean(has.place), tags: options.dates, countMeIn: options.dates };
}

/** A few words for what a list asks for, such as "Name only", "Dates, links" or "Ticks, notes". */
export function optionsLine(options: ListOptions): string {
  const on = [options.dates ? 'dates' : null, options.checks ? 'ticks' : null, options.links ? 'links' : null, options.notes ? 'notes' : null, showsPlaces(options) ? 'places' : null].filter(Boolean) as string[];
  if (on.length === 0) return 'Name only';
  const line = on.join(', ');
  return line[0].toUpperCase() + line.slice(1);
}
