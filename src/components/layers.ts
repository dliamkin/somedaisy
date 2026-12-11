import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef } from 'react';

// A sheet or a dialog that is drawn right now, and whether the screen it is on is the one in view.
type Layer = { inView: boolean };

// All of them, in the order they opened. The last one is drawn over the others.
const layers: Layer[] = [];
// The key press that has been answered, so that it shuts one thing and not two (see below).
let answered: object | null = null;

/**
 * For a sheet or a dialog, which the phone's back button and the Escape key shut. It gives back a
 * question to ask when one of those is pressed: is this the one to shut?
 *
 * Two can be open at once, one over the other: a plan's card on a sheet, and over it the menu
 * behind the card's "..." button. Each listens for the back button and the Escape key by itself,
 * so without this one press would shut both. Only the one on top answers.
 *
 * A sheet can also stay open on a screen while another screen is opened over that one: "Change
 * date" on a plan's sheet opens the page for the date, and coming back finds the sheet as it was
 * left. Until then the sheet is out of view, and it answers nothing: the back button belongs to
 * the page in view.
 *
 * `press` is the key press, on the website. There, shutting the one on top can make the one under
 * it the top one before that one has heard the same press, so a press that has been answered is
 * not answered again.
 */
export function useTopLayer(): (press?: object) => boolean {
  const mine = useRef<Layer>({ inView: false });

  useEffect(() => {
    const layer = mine.current;
    layers.push(layer);
    return () => {
      const at = layers.indexOf(layer);
      if (at !== -1) layers.splice(at, 1);
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      const layer = mine.current;
      layer.inView = true;
      return () => {
        layer.inView = false;
      };
    }, []),
  );

  return useCallback((press?: object) => {
    if (press && press === answered) return false;
    const top = [...layers].reverse().find((layer) => layer.inView);
    if (top !== mine.current) return false;
    answered = press ?? null;
    return true;
  }, []);
}
