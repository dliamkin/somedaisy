// A row that slides sideways, such as the list tabs on a group's page: the rules for showing that
// there is more of it past an edge, with nothing in them that needs a phone.

/** How close to an end, in dots, still counts as being at it. Sliding rarely stops on the exact dot. */
export const AT_END = 4;

/**
 * Whether there is more of the row out of view each way. `offset` is how far the row has been
 * slid, `view` how wide the part in view is, and `content` how wide the whole row is. Before the
 * row has been measured there is nothing either way.
 */
export function moreEachWay(offset: number, view: number, content: number): { before: boolean; after: boolean } {
  if (view <= 0 || content <= view + AT_END) return { before: false, after: false };
  return { before: offset > AT_END, after: offset + view < content - AT_END };
}

/** How much of the part in view an arrow moves the row by: most of it, so the last thing seen is still there after. */
export const ARROW_STEP = 0.7;

/**
 * Where the row is slid to when an arrow at one edge is pressed: on by most of a view (`way` 1)
 * or back by as much (`way` -1), and never past either end.
 */
export function arrowTo(offset: number, view: number, content: number, way: 1 | -1): number {
  const end = Math.max(0, content - view);
  return Math.max(0, Math.min(end, Math.round(offset + way * view * ARROW_STEP)));
}
