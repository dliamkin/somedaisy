// The daisy on a group's cover leads to the group's garden. Tapped, it turns once, and then the
// screen dives into its yellow middle: the daisy grows until the middle is all there is to see.
// The garden opens behind that, and the yellow lifts off it as the garden's own camera comes down.
//
// This file is the rules, with nothing in it that needs a phone: how long each part takes, how
// far the daisy has to grow, and where a dive has got to. Drawing it is
// src/components/daisy-dive.tsx. The daisy itself is in src/components/cover.tsx.

import { useSyncExternalStore } from 'react';

/** How long the daisy's one turn takes before the dive, in milliseconds. */
export const SPIN_MS = 520;
/** How long the dive into the daisy's middle takes. */
export const DIVE_MS = 540;
/** How long the yellow takes to lift off the garden. */
export const LIFT_MS = 450;
/** The longest the yellow waits for the garden to be drawn. After this it lifts anyway. */
export const WAIT_MOST = 4000;
/** How long the yellow is plain before a small turning daisy says the garden is still on its way. */
export const WAIT_SHOWS = 500;

/** How big the yellow middle of the cover's daisy is: its radius as a share of the daisy's width. */
export const HEART = 0.13;

/** Where the daisy is on the screen: its top left corner and how wide it is, in dots. */
export type DaisyPlace = { x: number; y: number; size: number };

/**
 * How far the dive has to go on a screen of this size. `reach` is how far the yellow has to
 * spread from the daisy's middle to cover the farthest corner, with a little over. `grows` is how
 * many times bigger the daisy gets, which is what takes its middle that far.
 */
export function diveSize(from: DaisyPlace, width: number, height: number): { reach: number; grows: number } {
  const cx = from.x + from.size / 2;
  const cy = from.y + from.size / 2;
  const farthest = Math.hypot(Math.max(cx, width - cx), Math.max(cy, height - cy));
  const reach = Math.ceil(farthest * 1.04);
  return { reach, grows: Math.max(1, reach / (Math.max(1, from.size) * HEART)) };
}

/**
 * How big the daisy is at each moment of the dive, from 1 to `grows` times its size. It doubles
 * again and again, as a camera moving in at a steady speed would show it, and starts gently. The
 * moments are parts of the whole dive, from 0 to 1, evenly spaced.
 */
export function zoomStops(grows: number, steps = 14): { at: number[]; scale: number[] } {
  const at = Array.from({ length: steps + 1 }, (_, i) => i / steps);
  return { at, scale: at.map((t) => Math.pow(Math.max(1, grows), Math.pow(t, 1.5))) };
}

/**
 * Where a dive has got to. "in" is the daisy growing. "covered" is the screen all yellow, with
 * the garden opening behind it. "out" is the yellow lifting off the garden.
 */
export type Dive =
  | { stage: 'none' }
  | {
      stage: 'in' | 'covered' | 'out';
      from: DaisyPlace;
      /** How many of the daisy's petals are filled in. */
      earned: number;
      /** The page the dive leads to. */
      to: string;
      /** Goes up with every dive, so each is drawn afresh. */
      turn: number;
    };

export const NO_DIVE: Dive = { stage: 'none' };

export type DiveEvent = { is: 'start'; from: DaisyPlace; earned: number; to: string; turn: number } | { is: 'covered' } | { is: 'arrived' } | { is: 'over' };

/**
 * The dive after something has happened. Anything that does not belong to where the dive has got
 * to changes nothing, and the very same dive is handed back: a second tap cannot start another
 * while one is under way, and a garden that says it has arrived when nobody dived is not heard.
 */
export function diveAfter(now: Dive, event: DiveEvent): Dive {
  switch (event.is) {
    case 'start':
      return now.stage === 'none' ? { stage: 'in', from: event.from, earned: event.earned, to: event.to, turn: event.turn } : now;
    case 'covered':
      return now.stage === 'in' ? { ...now, stage: 'covered' } : now;
    case 'arrived':
      return now.stage === 'covered' ? { ...now, stage: 'out' } : now;
    case 'over':
      return now.stage === 'out' ? NO_DIVE : now;
  }
}

// The one dive there can be, kept here and not in a screen, because it starts on one screen (the
// group's page) and ends on another (the garden).
let dive: Dive = NO_DIVE;
let turns = 0;
const watching = new Set<() => void>();

function tell(event: DiveEvent): void {
  const next = diveAfter(dive, event);
  if (next === dive) return;
  dive = next;
  for (const heard of [...watching]) heard();
}

function watch(heard: () => void): () => void {
  watching.add(heard);
  return () => {
    watching.delete(heard);
  };
}

/** Start a dive from the daisy at this place, to this page. Does nothing while one is under way. */
export function startDive(from: DaisyPlace, earned: number, to: string): void {
  turns += 1;
  tell({ is: 'start', from, earned, to, turn: turns });
}

/** The screen is all yellow. */
export function diveCovered(): void {
  tell({ is: 'covered' });
}

/** The page the dive led to has something to show. Safe to call when nobody dived. */
export function diveArrived(): void {
  tell({ is: 'arrived' });
}

/** The yellow has lifted. */
export function diveOver(): void {
  tell({ is: 'over' });
}

/** The dive as it now stands, for the one thing that draws it. */
export function useDive(): Dive {
  return useSyncExternalStore(
    watch,
    () => dive,
    () => dive,
  );
}
