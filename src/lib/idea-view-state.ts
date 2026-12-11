// Big cards or small rows (see idea-view.ts): the person's choice, kept on the device.
//
// It is kept on the device and not on the account, like light and dark mode: someone may want
// small rows on a phone and big cards on a laptop, and a guest has no account to keep it on. It
// is one choice for every group.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { toIdeaView, type IdeaView } from './idea-view';

/** Where the choice is kept on the device. */
const KEY = 'somedaisy.ideas.view';

// The choice, once it is known. Every screen that shows it reads this one copy, so a change made
// on one is seen by any other that is still open underneath.
let known: IdeaView | null = null;
let asked = false;
const watchers = new Set<() => void>();

function tell(): void {
  for (const watcher of watchers) watcher();
}

function watch(watcher: () => void): () => void {
  watchers.add(watcher);
  return () => {
    watchers.delete(watcher);
  };
}

/** The website can read the saved choice at once. A phone has to ask for it (see `ask`). */
function savedOnWeb(): IdeaView {
  try {
    return toIdeaView(globalThis.localStorage?.getItem(KEY));
  } catch {
    // Storage can be switched off in a browser. Then the choice is simply not kept.
    return 'cards';
  }
}

function now(): IdeaView | null {
  if (known === null && Platform.OS === 'web') known = savedOnWeb();
  return known;
}

/** On a phone: ask the device for the saved choice, once. */
function ask(): void {
  if (Platform.OS === 'web' || known !== null || asked) return;
  asked = true;
  const settle = (saved: unknown) => {
    // A choice made while the device was still being asked is the newer one, and stays.
    if (known === null) known = toIdeaView(saved);
    tell();
  };
  AsyncStorage.getItem(KEY).then(settle, () => settle(null));
}

function save(choice: IdeaView): void {
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(KEY, choice);
    } catch {
      // As above.
    }
    return;
  }
  AsyncStorage.setItem(KEY, choice).catch(() => {});
}

/** Change it. Takes effect at once and is remembered on this device. */
function choose(choice: IdeaView): void {
  known = choice;
  tell();
  save(choice);
}

/**
 * How the person wants ideas shown, and the way to change it. `ready` is false for a moment on a
 * phone, until the saved choice has been read. A page waits for it, so it does not draw big cards
 * and then turn them into rows.
 */
export function useIdeaView(): { view: IdeaView; ready: boolean; choose: (choice: IdeaView) => void } {
  const view = useSyncExternalStore(watch, now, now);
  useEffect(ask, []);
  return { view: view ?? 'cards', ready: view !== null, choose };
}
