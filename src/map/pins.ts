// The pins on the map, as pieces of web page. A pin is the app's own drawing, not one of the map
// style's icons: a daisy on a white disc with a small point under it, its petals in the colour of
// the idea's list. Sizes are the mocks' (docs/mocks-maps).
//
//   * One idea: a disc of 32.
//   * A planned idea: a ring round the disc in the button colour, and a tag over it with its day.
//   * The idea that is open: a disc of 48 with a wider ring.
//   * Several ideas too close together to tell apart: a disc of 40 with how many on a badge.
//   * A quiet pin, for the ideas round the one a small map is about: a disc of 22.
//
// The colours that are not a list's come from the theme, handed in as `PinLook`, so the pins
// follow light and dark mode like everything else drawn over the map.

import type { Spot } from '@/lib/map-pins';

/** The theme's colours a pin is drawn with, and the app's fonts by the names expo-font gives them. */
export type PinLook = {
  /** The disc under every daisy, and the middle of the daisy. The same in both modes. */
  disc: string;
  centre: string;
  /** The ring round a planned or chosen pin, the tag over a planned one, and the words on that tag. */
  ring: string;
  onRing: string;
  /** The badge with a count on it, its number, and the edge that lifts it off the disc. */
  badge: string;
  onBadge: string;
  badgeEdge: string;
  /** The shadow under a pin. */
  shadow: string;
  /** The app's heaviest font, for the tag and the count. */
  font: string;
};

const ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];

/** The daisy, the same shape as the one on a group's cover, at a size and in a colour. Both colours are checked hex values. */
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
  return [spot.key, spot.color, spot.pins.length, only?.tag ?? '', only?.planned ? 'p' : '', state.chosen ? 'c' : '', state.quiet ? 'q' : '', state.tappable ? 't' : ''].join('|');
}

/**
 * The piece of page for one spot. It is as wide as its disc, and its point ends at the bottom
 * middle, which is where the map pins it to the ground.
 */
export function pinElement(spot: Spot, state: PinState, look: PinLook): HTMLDivElement {
  const many = spot.pins.length > 1;
  const only = many ? null : spot.pins[0];
  const planned = Boolean(only?.planned) && !state.quiet;
  const disc = state.chosen ? 48 : many ? 40 : state.quiet ? 22 : planned ? 34 : 32;
  const flower = Math.round(disc * 0.76);
  const ring = state.chosen ? 4 : planned ? 3 : 0;
  const petal = safeColor(spot.color, look.ring);
  const drop = state.chosen ? `0 6px 14px ${look.shadow}` : `0 4px 10px ${look.shadow}`;

  const pin = document.createElement('div');
  pin.setAttribute('aria-hidden', 'true');
  // Where the pin sits is the map's to say: it places each one itself, from the top left corner of
  // the map, so nothing here may say how the pin is positioned.
  pin.style.cssText = `width:${disc}px;cursor:${state.tappable ? 'pointer' : 'default'};pointer-events:${state.tappable ? 'auto' : 'none'};opacity:${state.quiet ? 0.92 : 1}`;

  const face = document.createElement('div');
  face.style.cssText = `width:${disc}px;height:${disc}px;border-radius:50%;background:${look.disc};display:flex;align-items:center;justify-content:center;position:relative;box-shadow:${ring ? `0 0 0 ${ring}px ${look.ring}, ` : ''}${drop}`;
  face.innerHTML = daisy(flower, petal, look.centre);
  pin.appendChild(face);

  if (many) {
    const count = document.createElement('div');
    count.style.cssText = `position:absolute;right:-8px;top:-8px;min-width:22px;height:22px;padding:0 5px;box-sizing:border-box;border-radius:11px;background:${look.badge};color:${look.onBadge};border:2px solid ${look.badgeEdge};font:12px/1 ${look.font};display:flex;align-items:center;justify-content:center`;
    count.textContent = String(spot.pins.length);
    face.appendChild(count);
  }

  // A quiet pin has no point: it is a dot beside the pin the map is about.
  if (!state.quiet) {
    const point = document.createElement('div');
    point.style.cssText = `width:0;height:0;margin:-2px auto 0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:9px solid ${look.disc}`;
    pin.appendChild(point);
  }

  if (planned && only?.tag) {
    const tag = document.createElement('div');
    tag.style.cssText = `position:absolute;left:50%;bottom:100%;transform:translateX(-50%);margin-bottom:${ring + 4}px;padding:3px 8px;border-radius:10px;background:${look.ring};color:${look.onRing};font:11px/1.2 ${look.font};white-space:nowrap;box-shadow:0 2px 6px ${look.shadow}`;
    tag.textContent = only.tag;
    pin.appendChild(tag);
  }
  return pin;
}
