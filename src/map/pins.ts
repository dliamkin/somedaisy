// The pins on the map, as pieces of web page. A pin is the app's own drawing, not one of the map
// style's icons. Sizes are the mocks' (docs/mocks-maps).
//
// An idea is a daisy on a white disc with a small point under it, its petals in the colour of
// the idea's list:
//
//   * One idea: a disc of 32.
//   * A planned idea: a ring round the disc in the button colour, and a tag over it with its day.
//   * The idea that is open: a disc of 48 with a wider ring.
//   * Several ideas too close together to tell apart: a disc of 40 with how many on a badge.
//   * A quiet pin, for the ideas round the one a small map is about: a disc of 22.
//   * A marked pin, for a someday idea offered for free time: a ring, and no tag.
//
// With one day on show (docs/MAPS.md, section 6) there are two more:
//
//   * A stop of the day: a disc of 36 in the button colour with its number on it, and its time
//     beside it. One whose time has gone by is fainter.
//   * Any idea that is not part of the day: a small faded dot in its list's colour.
//
// And on the map of where a group has been (section 7):
//
//   * Something the group did: a green disc of 36 with a tick. Several close together are one
//     disc with how many on a badge, and the one that is open is a disc of 48 with a ring.
//
// The colours that are not a list's come from the theme, handed in as `PinLook`, so the pins
// follow light and dark mode like everything else drawn over the map.

import type { Spot } from '@/lib/map-pins';

/** The theme's colours a pin is drawn with, and the app's fonts by the names expo-font gives them. */
export type PinLook = {
  /** The disc under every daisy, and the middle of the daisy. The same in both modes. */
  disc: string;
  centre: string;
  /** The ring round a planned or chosen pin, the tag over a planned one, and the words on that tag. A day's stops are this colour too. */
  ring: string;
  onRing: string;
  /** The badge with a count on it, its number, and the edge that lifts it off the disc. */
  badge: string;
  onBadge: string;
  badgeEdge: string;
  /** The small label beside a stop with its time on it, and its words: the app's card and text colours. */
  card: string;
  ink: string;
  /** The faint stretch of a day's line, where free time comes between two stops. */
  faint: string;
  /** The pin of something the group did, and the tick on it: the colours a thing marked as done has everywhere else. */
  done: string;
  onDone: string;
  /** The shadow under a pin. */
  shadow: string;
  /** The app's heaviest font, for the tag and the count. */
  font: string;
};

const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

/** The daisy, the same shape as the one on a group's cover, at a size and in a colour. Both colours are checked values. */
function daisy(size: number, petal: string, centre: string): string {
  const petals = ANGLES.map((a) => `<ellipse cx="50" cy="24" rx="11" ry="19" fill="${petal}" transform="rotate(${a} 50 50)"></ellipse>`).join('');
  return `<svg width="${size}" height="${size}" viewBox="0 0 100 100" aria-hidden="true" style="display:block">${petals}<circle cx="50" cy="50" r="14" fill="${centre}"></circle></svg>`;
}

/** Only a plain colour value is ever written into the page. Anything else becomes the fallback. */
function safeColor(value: string, fallback: string): string {
  return /^#[0-9a-fA-F]{3,8}$|^rgba?\([\d\s.,%]+\)$/.test(value) ? value : fallback;
}

/** How a spot is drawn: which of the sizes above it takes. */
export type PinState = { chosen: boolean; quiet: boolean; tappable: boolean };

/** Everything about a spot that changes how it looks, as one line: a pin is only redrawn when this changes. */
export function pinMark(spot: Spot, state: PinState): string {
  const only = spot.pins.length === 1 ? spot.pins[0] : null;
  return [
    spot.key,
    spot.color,
    spot.pins.length,
    only?.tag ?? '',
    only?.planned ? 'p' : '',
    // Several together are drawn by what the first of them is: ideas as a daisy, things done as a tick.
    spot.pins[0]?.kind ?? '',
    only?.number ?? '',
    only?.time ?? '',
    only?.faded ? 'f' : '',
    only?.marked ? 'm' : '',
    state.chosen ? 'c' : '',
    state.quiet ? 'q' : '',
    state.tappable ? 't' : '',
  ].join('|');
}

/** Where on its piece of page a spot's place on the ground is: the tip of its point, or its middle for a dot. */
export function pinAnchor(spot: Spot, state: PinState): 'bottom' | 'center' {
  const only = spot.pins.length === 1 ? spot.pins[0] : null;
  return state.quiet || only?.kind === 'dot' ? 'center' : 'bottom';
}

const tapStyle = (tappable: boolean) => `cursor:${tappable ? 'pointer' : 'default'};pointer-events:${tappable ? 'auto' : 'none'}`;

/** A small faded dot in a list's colour: an idea that is not part of the day on show. It is bigger to the touch than to the eye. */
function dotElement(color: string, state: PinState, look: PinLook): HTMLDivElement {
  const pin = document.createElement('div');
  pin.setAttribute('aria-hidden', 'true');
  // Where the pin sits is the map's to say, so nothing here says how it is positioned.
  pin.style.cssText = `width:26px;height:26px;display:flex;align-items:center;justify-content:center;${tapStyle(state.tappable)}`;
  const dot = document.createElement('div');
  dot.style.cssText = `width:14px;height:14px;border-radius:7px;box-sizing:border-box;background:${color};border:2px solid ${look.disc};opacity:0.55`;
  pin.appendChild(dot);
  return pin;
}

/** A stop of the day: its number on a disc in the button colour, with its time beside it. */
function stopElement(number: number, time: string | null, faded: boolean, state: PinState, look: PinLook): HTMLDivElement {
  const disc = state.chosen ? 44 : 36;
  const pin = document.createElement('div');
  pin.setAttribute('aria-hidden', 'true');
  pin.style.cssText = `width:${disc}px;${tapStyle(state.tappable)};opacity:${faded && !state.chosen ? 0.6 : 1}`;

  const face = document.createElement('div');
  face.style.cssText = `width:${disc}px;height:${disc}px;border-radius:50%;background:${look.ring};color:${look.onRing};display:flex;align-items:center;justify-content:center;position:relative;font:${state.chosen ? 19 : 16}px/1 ${look.font};box-shadow:${state.chosen ? `0 0 0 3px ${look.onRing}, 0 6px 14px ${look.shadow}` : `0 4px 10px ${look.shadow}`}`;
  face.textContent = String(number);
  pin.appendChild(face);

  const point = document.createElement('div');
  point.style.cssText = `width:0;height:0;margin:-2px auto 0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:9px solid ${look.ring}`;
  pin.appendChild(point);

  if (time) {
    const label = document.createElement('div');
    label.style.cssText = `position:absolute;left:100%;top:${Math.round(disc / 2) - 10}px;margin-left:6px;padding:3px 8px;border-radius:10px;background:${look.card};color:${look.ink};font:11px/1.2 ${look.font};white-space:nowrap;box-shadow:0 2px 6px ${look.shadow}`;
    label.textContent = time;
    face.appendChild(label);
  }
  return pin;
}

/** The badge with how many are drawn as one, at the top right of a disc. */
function countBadge(count: number, look: PinLook): HTMLDivElement {
  const badge = document.createElement('div');
  badge.style.cssText = `position:absolute;right:-8px;top:-8px;min-width:22px;height:22px;padding:0 5px;box-sizing:border-box;border-radius:11px;background:${look.badge};color:${look.onBadge};border:2px solid ${look.badgeEdge};font:12px/1 ${look.font};display:flex;align-items:center;justify-content:center`;
  badge.textContent = String(count);
  return badge;
}

/** Something the group did, or several of them close together: a tick on a green disc, with a point under it. */
function doneElement(count: number, state: PinState, look: PinLook): HTMLDivElement {
  const disc = state.chosen ? 48 : 36;
  const tick = Math.round(disc * 0.53);
  const pin = document.createElement('div');
  pin.setAttribute('aria-hidden', 'true');
  pin.style.cssText = `width:${disc}px;${tapStyle(state.tappable)}`;

  const face = document.createElement('div');
  face.style.cssText = `width:${disc}px;height:${disc}px;border-radius:50%;background:${look.done};display:flex;align-items:center;justify-content:center;position:relative;box-shadow:${state.chosen ? `0 0 0 4px ${look.ring}, 0 6px 14px ${look.shadow}` : `0 4px 10px ${look.shadow}`}`;
  face.innerHTML = `<svg width="${tick}" height="${tick}" viewBox="0 0 24 24" aria-hidden="true" style="display:block"><path d="M5 12.5l4.5 4.5L19 7" fill="none" stroke="${look.onDone}" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"></path></svg>`;
  if (count > 1) face.appendChild(countBadge(count, look));
  pin.appendChild(face);

  const point = document.createElement('div');
  point.style.cssText = `width:0;height:0;margin:-2px auto 0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:9px solid ${look.done}`;
  pin.appendChild(point);
  return pin;
}

/**
 * The piece of page for one spot. It is as wide as its disc, and its point ends at the bottom
 * middle, which is where the map pins it to the ground.
 */
export function pinElement(spot: Spot, state: PinState, look: PinLook): HTMLDivElement {
  const many = spot.pins.length > 1;
  const only = many ? null : spot.pins[0];
  const petal = safeColor(spot.color, look.ring);
  if (spot.pins[0]?.kind === 'done') return doneElement(spot.pins.length, state, look);
  if (only?.kind === 'dot') return dotElement(petal, state, look);
  if (only?.kind === 'stop' && only.number !== undefined) return stopElement(only.number, only.time ?? null, Boolean(only.faded), state, look);

  const ringed = (Boolean(only?.planned) || Boolean(only?.marked)) && !state.quiet;
  const disc = state.chosen ? 48 : many ? 40 : state.quiet ? 22 : ringed ? 34 : 32;
  const flower = Math.round(disc * 0.76);
  const ring = state.chosen ? 4 : ringed ? 3 : 0;
  const drop = state.chosen ? `0 6px 14px ${look.shadow}` : `0 4px 10px ${look.shadow}`;

  const pin = document.createElement('div');
  pin.setAttribute('aria-hidden', 'true');
  // Where the pin sits is the map's to say: it places each one itself, from the top left corner of
  // the map, so nothing here may say how the pin is positioned.
  pin.style.cssText = `width:${disc}px;${tapStyle(state.tappable)};opacity:${state.quiet ? 0.92 : 1}`;

  const face = document.createElement('div');
  face.style.cssText = `width:${disc}px;height:${disc}px;border-radius:50%;background:${look.disc};display:flex;align-items:center;justify-content:center;position:relative;box-shadow:${ring ? `0 0 0 ${ring}px ${look.ring}, ` : ''}${drop}`;
  face.innerHTML = daisy(flower, petal, look.centre);
  pin.appendChild(face);

  if (many) face.appendChild(countBadge(spot.pins.length, look));

  // A quiet pin has no point: it is a dot beside the pin the map is about.
  if (!state.quiet) {
    const point = document.createElement('div');
    point.style.cssText = `width:0;height:0;margin:-2px auto 0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:9px solid ${look.disc}`;
    pin.appendChild(point);
  }

  if (only?.planned && only.tag && !state.quiet) {
    const tag = document.createElement('div');
    tag.style.cssText = `position:absolute;left:50%;bottom:100%;transform:translateX(-50%);margin-bottom:${ring + 4}px;padding:3px 8px;border-radius:10px;background:${look.ring};color:${look.onRing};font:11px/1.2 ${look.font};white-space:nowrap;box-shadow:0 2px 6px ${look.shadow}`;
    tag.textContent = only.tag;
    pin.appendChild(tag);
  }
  return pin;
}
