// Muting a list, for yourself only (supabase/updates/038-list-mutes.sql).
//
// A group can keep a list that only some of its people care about: a trip has a list for each
// city, and not everyone is going to every city. Whoever is not going mutes that list. For them
// alone its ideas stay out of "Newest", "Coming up" and "Pick for us", and it sends them no
// notifications. The list keeps its tab, after the lists they follow, so it can still be opened
// and unmuted. Nobody else can see who has muted what.
//
// Nothing here asks the database. These are the rules the screens share, so "muted" means the
// same thing on every one of them.

/**
 * The lists this person has muted, ready to ask about. `saved` is what the group was loaded
 * with: null when muting is not set up in the database yet, which counts as nothing muted.
 */
export function mutedIds(saved: readonly string[] | null | undefined): ReadonlySet<string> {
  return new Set(saved ?? []);
}

/** The lists with the muted ones after the rest. Each half keeps the order it came in. */
export function mutedLast<L extends { id: string }>(lists: readonly L[], muted: ReadonlySet<string>): L[] {
  return [...lists.filter((l) => !muted.has(l.id)), ...lists.filter((l) => muted.has(l.id))];
}

/**
 * The ideas this person follows: everything but what is on a list they muted. `open` is the
 * list being looked at, if one is. Its ideas are never left out, since opening a muted list is
 * asking to see it.
 */
export function followed<I extends { list_id: string }>(ideas: readonly I[], muted: ReadonlySet<string>, open: string | null = null): I[] {
  if (muted.size === 0) return [...ideas];
  return ideas.filter((idea) => idea.list_id === open || !muted.has(idea.list_id));
}

/** What is muted once a list is muted, or unmuted. For showing the change before it is saved. */
export function withMute(saved: readonly string[], listId: string, on: boolean): string[] {
  const rest = saved.filter((id) => id !== listId);
  return on ? [...rest, listId] : rest;
}

/**
 * What "Newest" says at its foot about what it is leaving out: "4 ideas in Barcelona are not
 * shown here. You muted that list." Null when nothing is left out, which is also the case for a
 * muted list with nothing on it.
 */
export function mutedLine(lists: readonly { id: string; name: string }[], ideas: readonly { list_id: string }[], muted: ReadonlySet<string>): string | null {
  const held = lists.filter((l) => muted.has(l.id)).map((l) => ({ name: l.name, count: ideas.filter((i) => i.list_id === l.id).length }));
  const hiding = held.filter((l) => l.count > 0);
  const total = hiding.reduce((sum, l) => sum + l.count, 0);
  if (total === 0) return null;
  const count = total === 1 ? '1 idea' : `${total} ideas`;
  const verb = total === 1 ? 'is' : 'are';
  if (hiding.length === 1) return `${count} in ${hiding[0].name} ${verb} not shown here. You muted that list.`;
  return `${count} in ${hiding.length} lists ${verb} not shown here. You muted those lists.`;
}

/** What muting does, in one line, wherever it is offered. */
export const MUTE_ABOUT = 'Its ideas stay out of your Newest and Coming up, and it sends you no notifications. Nobody else is affected.';
