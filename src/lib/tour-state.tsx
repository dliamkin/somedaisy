// What a device remembers about the practice round, and whether it has been asked for.
//
// Like the choice of light or dark mode, this is kept on the device and not on the account: the
// round is for a person meeting the app, and a guest has no account to keep it on. Someone who
// signs in to an account they already have, on a new phone, is not new, and is not shown it.
// The rules are in tour.ts, and so is `useTour()`, which is how a screen reaches what is kept here.
// This file only keeps the mark and hands it on.

import AsyncStorage from '@react-native-async-storage/async-storage';
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { Platform } from 'react-native';

import { markForNewcomer, toTourMark, TourContext, type TourMark } from './tour';

/** Where the mark is kept on the device. */
const KEY = 'somedaisy.tour';

/** The website can read the saved mark at once. A phone has to ask for it (see the provider). */
function savedOnWeb(): TourMark {
  try {
    return toTourMark(globalThis.localStorage?.getItem(KEY));
  } catch {
    // Storage can be switched off in a browser. Then nothing is remembered about the round.
    return null;
  }
}

function save(mark: TourMark): void {
  if (!mark) return;
  if (Platform.OS === 'web') {
    try {
      globalThis.localStorage?.setItem(KEY, mark);
    } catch {
      // As above.
    }
    return;
  }
  AsyncStorage.setItem(KEY, mark).catch(() => {});
}

/** Wraps the whole app, outside the session, which tells it when someone new has picked their name. */
export function TourProvider({ children }: { children: ReactNode }) {
  const [mark, setMark] = useState<TourMark>(() => (Platform.OS === 'web' ? savedOnWeb() : null));
  const [ready, setReady] = useState(Platform.OS === 'web');
  const [asked, setAsked] = useState(false);

  // A phone's storage cannot be read in one go, so the saved mark arrives a moment after the app starts.
  useEffect(() => {
    if (Platform.OS === 'web') return;
    let alive = true;
    AsyncStorage.getItem(KEY).then(
      (saved) => {
        if (!alive) return;
        // Whatever happened while this was being read still counts: "seen" is never undone.
        setMark((now) => (now === 'seen' ? now : (toTourMark(saved) ?? now)));
        setReady(true);
      },
      () => alive && setReady(true),
    );
    return () => {
      alive = false;
    };
  }, []);

  const open = useCallback(() => setAsked(true), []);

  const newcomer = useCallback(() => {
    const next = markForNewcomer(mark);
    if (next === mark) return;
    setMark(next);
    save(next);
  }, [mark]);

  const close = useCallback(() => {
    setAsked(false);
    setMark('seen');
    save('seen');
  }, []);

  const value = useMemo(() => ({ mark, ready, asked, open, newcomer, close }), [mark, ready, asked, open, newcomer, close]);
  return <TourContext.Provider value={value}>{children}</TourContext.Provider>;
}
