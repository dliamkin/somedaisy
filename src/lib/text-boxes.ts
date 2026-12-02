// What each kind of text box asks the phone's keyboard for. The rules, with nothing in them that
// needs a phone. The box itself is `Field` in src/components/ui.tsx.

/**
 * The kinds of box that are not plain words: an email address, an emailed code, or something
 * typed exactly as it is, without capitals or corrections (a web address, a colour code).
 */
export type BoxKind = 'email' | 'code' | 'link';

/** The keyboards a box can ask for, by React Native's names for them. */
export type Keyboard = 'default' | 'email-address' | 'number-pad' | 'url';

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
  return 'default';
}
