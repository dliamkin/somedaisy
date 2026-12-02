// How a cover's photo comes onto the screen.
//
// A photo takes a moment to arrive, and each one takes its own time. Left alone, a row of covers
// on Home jumped one by one from their colour to their photo. So three things are done about it:
//
//   * A cover that has a photo is drawn the way it will look with it from the start: dark, with
//     the name in white. While the photo is on its way that dark is a plain colour that slowly
//     glows, to say something is coming. Nothing else on the cover moves when the photo arrives.
//   * The photo fades in. It does not jump.
//   * Home keeps the photos that are ready back until all of them are, and shows them together.
//     It does not wait for ever: after a short while it shows the ones it has, and a late one
//     fades in by itself.
//
// This file is the rules, with nothing in it that needs a phone. Drawing is src/components/cover.tsx.

import { useCallback, useEffect, useState } from 'react';

import { photoKey } from './cover-photos';
import type { Cover } from './covers';

/** The colour a photo cover is while its photo is on its way. Dark enough for the white name to be read on it. */
export const WAITING_COLOR = '#4A3D63';

/** How faint and how strong the glow over that colour gets, as it slowly goes from one to the other and back. */
export const GLOW = { from: 0.03, to: 0.16 };

/** How long the glow takes to go one way, in milliseconds. */
export const GLOW_MS = 850;

/** How long Home keeps ready photos back for the ones still loading, in milliseconds, counted from when the groups arrive. */
export const WAIT_TOGETHER = 1500;

/**
 * How long a cover waits for a photo it has no address for, in milliseconds. After that it stops
 * glowing and shows its colour, as it does for a photo that will not load.
 */
export const GIVE_UP = 10_000;

/** Where a photo was loaded from, as the picture component reports it. */
export type LoadedFrom = 'none' | 'disk' | 'memory';

/**
 * How long a photo takes to fade in, in milliseconds. One fetched just now gets the whole fade.
 * One kept on the device was nearly instant, so its fade is short, and one already in memory (the
 * cover seen a moment ago on another screen) is simply there.
 */
export function fadeFor(from: LoadedFrom | undefined): number {
  return from === 'memory' ? 0 : from === 'disk' ? 140 : 260;
}

/**
 * What a cover's photo is known by, whether or not its address is in hand yet: the same thing its
 * address is kept under (see `useCoverPhotos`). Null for a cover with no photo.
 */
export function photoMark(cover: Cover): string | null {
  if (cover.kind !== 'photo') return null;
  return cover.photo.source === 'search' ? cover.photo.url : photoKey(cover.photo);
}

/**
 * Whether ready photos are still kept back: while any of the wanted ones has not finished, and
 * the wait is not over. `finished` holds the ones that have loaded or failed.
 */
export function keptBack(wanted: readonly string[], finished: ReadonlySet<string>, waitOver: boolean): boolean {
  return !waitOver && wanted.some((id) => !finished.has(id));
}

/**
 * For a screen with several covers: shows their photos together. `wanted` names the covers that
 * have a photo (by anything that tells them apart, such as the group's id). `hold` is handed to
 * each of those covers, and `finished` is called with a cover's name when its photo has loaded or
 * failed.
 */
export function usePhotosTogether(wanted: readonly string[]): { hold: boolean; finished: (id: string) => void } {
  const [done, setDone] = useState<ReadonlySet<string>>(() => new Set());
  // Once the wait is over it stays over: a photo that turns up later is not kept back for anything.
  const [waitOver, setWaitOver] = useState(false);
  const any = wanted.length > 0;

  useEffect(() => {
    if (!any) return;
    const timer = setTimeout(() => setWaitOver(true), WAIT_TOGETHER);
    return () => clearTimeout(timer);
  }, [any]);

  const finished = useCallback((id: string) => setDone((had) => (had.has(id) ? had : new Set(had).add(id))), []);

  return { hold: keptBack(wanted, done, waitOver), finished };
}
