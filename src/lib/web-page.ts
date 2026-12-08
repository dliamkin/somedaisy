import { Platform } from 'react-native';

/**
 * Website only. Two things a phone browser can do to the page that the app's screens cannot fix
 * from inside:
 *
 * 1. Show the page behind the app. The app fills the height the browser reports, and a phone
 *    browser changes its mind about that height as its address bar and the keyboard come and go.
 *    Whatever is left over used to show as a white band along the bottom. The page behind is now
 *    the same colour as the app (see `paintWebPage`), so there is nothing to see.
 * 2. Leave the page nudged upwards. The app scrolls inside itself, never the page, but a browser
 *    still moves the page to bring a text box above the keyboard and does not always move it back.
 *    Once nothing is being typed in, the page is put back at the top.
 * 3. Cover the box being typed in with the keyboard. The page is told to get shorter when the
 *    keyboard comes up, so the buttons pinned to the bottom ride above it, and the box is
 *    scrolled into view whenever it is not (see `steadyWebPage`). A browser that does not
 *    make the page shorter (Safari on an iPhone) has the app made shorter for it.
 */
/**
 * Website only. Colours the page behind the app, and tells the browser which mode it is in so
 * its own parts (scroll bars, the keyboard's suggestions) match.
 */
export function paintWebPage(background: string, dark: boolean): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;
  document.documentElement.style.backgroundColor = background;
  document.body.style.backgroundColor = background;
  document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  // The colour a phone browser tints its own bars with. The built page starts with the light one
  // (see scripts/web-head.js). This keeps it the same as the page in dark mode too.
  let tint = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
  if (!tint) {
    tint = document.createElement('meta');
    tint.name = 'theme-color';
    document.head.appendChild(tint);
  }
  tint.content = background;
}

/**
 * Website only. Asks search engines to leave the page on show out of their results, and gives
 * back what takes the request away again when the page is left. This reaches the search engines
 * that run the app. The ones that do not are told by public/_headers.
 */
export function hideFromSearch(): () => void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return () => {};
  const tag = document.createElement('meta');
  tag.name = 'robots';
  tag.content = 'noindex, nofollow';
  document.head.appendChild(tag);
  return () => tag.remove();
}

/**
 * Whether a box is out of sight, or so near the edge of what can be seen that its label or the
 * line being typed is cut off. `area` is the part of the screen its page shows through.
 */
export function outOfSight(box: { top: number; bottom: number }, area: { top: number; bottom: number }, above = 40, below = 16): boolean {
  return box.top < area.top + above || box.bottom > area.bottom - below;
}

/** The viewport setting with the keyboard told to take its room from the page, not to cover it. */
export function withKeyboardRoom(viewport: string): string {
  return /interactive-widget/i.test(viewport) ? viewport : `${viewport}, interactive-widget=resizes-content`;
}

// A keyboard is taller than this. A browser's own bars change the page by less as they come and go.
const KEYBOARD_AT_LEAST = 120;

/**
 * How tall the app has to be made when a keyboard lies over the bottom of the page and the
 * browser has not made the page shorter for it, or null when there is nothing to make up for.
 * `page` is the height the browser gives the page, `seen` is how much of that can be seen, and
 * `zoom` is how far the page is pinched in (1 is not at all).
 */
export function roomAboveKeyboard(page: number, seen: number, zoom = 1): number | null {
  // Pinched in, less of the page is seen with no keyboard there at all.
  if (Math.abs(zoom - 1) > 0.01) return null;
  if (!(seen > 0) || page - seen < KEYBOARD_AT_LEAST) return null;
  return Math.floor(seen);
}

export function steadyWebPage(): void {
  if (Platform.OS !== 'web' || typeof document === 'undefined') return;

  const typing = () => {
    const el = document.activeElement;
    return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement;
  };
  const settle = () => {
    if (!typing() && (window.scrollX !== 0 || window.scrollY !== 0)) window.scrollTo(0, 0);
  };
  // A moment after a text box is left, so that tapping from one box to the next does not count.
  document.addEventListener('focusout', () => setTimeout(settle, 120));
  window.addEventListener('scroll', settle, { passive: true });

  // Left to itself a phone browser lays the keyboard over the bottom of the page. Asked this way,
  // it makes the page shorter instead, as a phone app's page gets shorter.
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (viewport) viewport.content = withKeyboardRoom(viewport.content);

  // Safari on an iPhone does not do as asked (in December 2026 it has never taken that setting),
  // and nor does an older browser on Android. There the keyboard covers the bottom of the page:
  // the buttons pinned there, a box pinned there such as the one for a comment, and a panel that
  // slides up from there. So the app is made only as tall as what can be seen, and is kept where
  // it can be seen when the browser moves the page under the keyboard. Where the browser has
  // made the page shorter itself, nothing is covered and this does nothing.
  const app = document.documentElement;
  let fitted = false;
  const fit = () => {
    const view = window.visualViewport;
    if (!view) return;
    const room = roomAboveKeyboard(window.innerHeight, view.height, view.scale);
    if (room === null) {
      if (!fitted) return;
      fitted = false;
      app.style.height = '';
      app.style.transform = '';
      settle();
      return;
    }
    fitted = true;
    app.style.height = `${room}px`;
    // How far down the page the part that can be seen begins, however the browser counts it.
    const down = Math.round(view.pageTop);
    app.style.transform = down ? `translateY(${down}px)` : '';
  };
  window.visualViewport?.addEventListener('resize', fit);
  window.visualViewport?.addEventListener('scroll', fit);

  // Bring the box being typed in back into view when it is not: under the keyboard, or pushed
  // off by something that appeared above it. A box that can be seen is left where it is.
  const reveal = () => {
    const box = document.activeElement;
    if (!(box instanceof HTMLInputElement || box instanceof HTMLTextAreaElement)) return;
    const view = window.visualViewport;
    const top = view?.offsetTop ?? 0;
    let area = { top, bottom: top + (view?.height ?? window.innerHeight) };
    // What can be seen of the box is also cut off by the part of the page it scrolls in.
    for (let up = box.parentElement; up; up = up.parentElement) {
      const flow = getComputedStyle(up).overflowY;
      if ((flow === 'auto' || flow === 'scroll') && up.scrollHeight > up.clientHeight) {
        const edge = up.getBoundingClientRect();
        area = { top: Math.max(area.top, edge.top), bottom: Math.min(area.bottom, edge.bottom) };
        break;
      }
    }
    if (!outOfSight(box.getBoundingClientRect(), area)) return;
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    box.scrollIntoView({ block: 'center', behavior: still ? 'auto' : 'smooth' });
  };
  // After the keyboard has had time to come up, and again each time the room for the page changes.
  document.addEventListener('focusin', () => setTimeout(reveal, 350));
  window.visualViewport?.addEventListener('resize', () => setTimeout(reveal, 60));
}
