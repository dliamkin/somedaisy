// The small card that lists who is in a group, opened from the circles on the group's cover: its
// rules, with nothing in them that needs a phone. The card itself is src/components/people-card.tsx.

/** How long a mouse rests on the circles before the card opens, in milliseconds. */
export const HOVER_MS = 500;

/** How long after the mouse leaves before the card shuts: long enough to cross the gap onto the card. */
export const LEAVE_MS = 250;

/** A box on the page: where its top left corner is, and its size. */
export type Box = { x: number; y: number; width: number; height: number };

/**
 * The card's measures: the widest it is, the gap between it and the circles, the room kept
 * between it and the edges of the page, the least height it is given before its names scroll, and
 * how far its pointer keeps from its rounded corners.
 */
export const CARD = { width: 280, gap: 10, margin: 12, least: 180, corner: 22 };

/**
 * Where the card goes: under the circles (`anchor`), starting at their left edge, and moved left
 * only as far as it takes to stay on the page (`room` is the page's size). `maxHeight` is the room
 * left under it, past which its names scroll. `pointer` is how far along the card's top edge the
 * small pointer sits, so it points at the first circles wherever the card had to move to.
 */
export function placeCard(anchor: Box, room: { width: number; height: number }): { left: number; top: number; width: number; maxHeight: number; pointer: number } {
  const width = Math.max(0, Math.min(CARD.width, room.width - CARD.margin * 2));
  const left = Math.max(CARD.margin, Math.min(anchor.x, room.width - CARD.margin - width));
  const top = anchor.y + anchor.height + CARD.gap;
  const maxHeight = Math.max(CARD.least, room.height - top - CARD.margin);
  const at = anchor.x + Math.min(anchor.width / 2, 24) - left;
  const pointer = Math.max(CARD.corner, Math.min(at, width - CARD.corner));
  return { left, top, width, maxHeight, pointer };
}

/** A member's name as a list of people shows it: with "you" on your own, and "owner" on the owner's. */
export function nameInList(member: { user_id: string; name: string }, me: string | null | undefined, owner: string | null | undefined): string {
  const tags = [member.user_id === me ? 'you' : null, member.user_id === owner ? 'owner' : null].filter(Boolean).join(', ');
  return tags ? `${member.name} (${tags})` : member.name;
}

/** The card's heading: how many people are in the group. */
export function peopleLine(count: number): string {
  return count === 1 ? 'Just you so far' : `${count} people in this group`;
}
