// What each kind of text box asks the phone's keyboard for, and where a page slides a search box
// to before its keyboard comes. The rules, with nothing in them that needs a phone. The boxes
// themselves are `Field` and `SearchBox` in src/components/ui.tsx.

/**
 * The kinds of box that are not plain words: an email address, an emailed code, or something
 * typed exactly as it is, without capitals or corrections (a web address, a colour code).
 */
export type BoxKind = 'email' | 'code' | 'link' | 'number';

/** The keyboards a box can ask for, by React Native's names for them. */
export type Keyboard = 'default' | 'email-address' | 'number-pad' | 'url' | 'numeric' | 'numbers-and-punctuation';

/**
 * The keyboard a box asks for on this kind of device (`os` is `Platform.OS`).
 *
 * On Android a link gets the ordinary keyboard, not the one for web addresses, and that is on
 * purpose. React Native's Android text box (0.88, `setKeyboardType` in ReactTextInputManager.kt)
 * builds the web-address keyboard out of the wrong pieces: it takes away the mark that says the
 * box holds text and leaves one bit set, 0x10, which on a box of numbers means "this is a
 * password". React Native's own check for a password box then answers yes for it. A phone's
 * password manager reading the same bit takes a pasted link for a password and offers to save it
 * when the screen closes. With the ordinary keyboard the box is marked as plain text, like every
 * other box that is never offered for saving. Nothing is lost by it: without the text mark, the
 * keyboard was not told the box held a web address anyway.
 */
export function keyboardFor(kind: BoxKind | undefined, os: string): Keyboard {
  if (kind === 'email') return 'email-address';
  if (kind === 'code') return 'number-pad';
  if (kind === 'link') return os === 'android' ? 'default' : 'url';
  // A score can have a point in it, or a minus before it. An iPhone's keyboard of numbers alone has neither.
  if (kind === 'number') return os === 'ios' ? 'numbers-and-punctuation' : 'numeric';
  return 'default';
}

// How far under its line at the top a search box comes to rest. Clear of that line, so the page,
// which keeps a box being typed in below it, has nothing left to put right once the keyboard comes.
const REST = 4;
// How near its resting place a box has to be for the page not to bother sliding. No nearer the line than it would rest.
const NEAR = REST;

/**
 * Where a page slides to, to bring a search box to its top before the keyboard comes up, or null
 * when there is nothing to slide: the box is there already, or the page is at its very top and
 * the box cannot go higher. All in the screen's own measure.
 *
 * `boxTop` and `pageTop` are where the box and the part of the page that scrolls begin on the
 * screen, `above` is how far down that part its line for a box is (under a bar lying over it),
 * and `scrolledTo` is how far the page has scrolled already.
 */
export function slideToTop(boxTop: number, pageTop: number, above: number, scrolledTo: number): number | null {
  const by = boxTop - (pageTop + above + REST);
  if (Math.abs(by) < NEAR) return null;
  const to = Math.max(0, scrolledTo + by);
  return to === scrolledTo ? null : to;
}

/**
 * How long after a box is first typed in a drag of the page leaves the keyboard alone, in
 * milliseconds: while the keyboard is still on its way up.
 */
export const SETTLING_MS = 700;

/** Whether a drag of the page puts the keyboard away, for a box typed in since `since`. Null is no box. */
export function dragHidesKeyboard(since: number | null, now: number): boolean {
  return since !== null && now - since > SETTLING_MS;
}
