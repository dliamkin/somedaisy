import { createContext, useContext, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Easing, Platform, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { useReducedMotion } from './celebrate';
import { T } from './ui';

// Small pieces every practice round draws with (src/components/tour.tsx, tour-poll.tsx and
// tour-map.tsx): the ring round the button to tap, the line that names it, and the sizes that
// keep one ring clear of whatever is beside it.

// Fading can run off the main thread on phones. The web has no such thing.
export const NATIVE = Platform.OS !== 'web';

// The ring round the button to tap: how thick it is, how far it stands off the button, and how
// far its echo spreads before it has faded.
export const RING = 3;
export const RING_OFF = 4;
export const RING_SPREAD = 10;
/** The space between two buttons that can both wear the ring, so one's ring never touches the other. */
export const RING_ROOM = (RING_OFF + RING) * 2;
/** The room a marked button keeps from a plain one beside it, so its ring touches nothing. */
export const RING_GAP = RING_OFF + RING + 1;
/**
 * A screen shorter than this gets smaller words and tighter cards, so the button to tap is on it
 * without scrolling. That is a small phone, and most phones' browsers with their bars showing.
 */
export const SHORT = 700;

/** A box on the screen that can be asked where it is. */
export type Spot = ComponentRef<typeof View>;

/**
 * How a button that glows asks the step it is on to bring it into view (see `show` in the round).
 * Outside a step that scrolls, such as under the garden or at the foot of the round, it asks nobody.
 */
export const ShowContext = createContext<(button: Spot | null) => void>(() => {});

/** Someone in the pretend group: the newcomer, or one of the two pretend friends. */
export type Person = { user_id: string; name: string; color: string; photo: string | null };

/** A tap on a part of the screen the round does not use: a menu, the comments, an emoji. */
export const nothing = () => {};

/**
 * A box of a form as it looks with something typed in it: its label, and the words. The round
 * shows a form already filled in, so this one cannot be typed in and brings up no keyboard.
 */
export function TypedBox({ label, value }: { label: string; value: string }) {
  const { colors } = useTheme();
  return (
    <View accessible accessibilityLabel={`${label}: ${value}`} style={{ gap: 6 }}>
      <T size={14} weight="extra">
        {label}
      </T>
      <View style={{ minHeight: 52, justifyContent: 'center', borderRadius: 18, borderWidth: 2, borderColor: colors.line, backgroundColor: colors.card, paddingHorizontal: 16, paddingVertical: 6 }}>
        <T size={16} lines={2}>
          {value}
        </T>
      </View>
    </View>
  );
}

/** The one thing to do at this step, on a line of its own, behind a small ring like the one the button wears. */
export function TapLine({ words }: { words: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 }}>
      <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: RING, borderColor: colors.accent }} />
      <T size={17} weight="black" style={{ flex: 1, minWidth: 0 }}>
        {words}
      </T>
    </View>
  );
}

/**
 * Marks the button to tap: a pink ring round it, and an echo of the ring that spreads and fades
 * over and over. It wraps the button and takes its shape, so the ring is always where the button
 * is, on any screen. For someone who wants less motion the ring keeps still. With `on` false the
 * button is left as it is.
 *
 * A button's ends are half circles, and so are the ring's. `round` is for marking something that
 * is not a button, such as a row on a sheet: how round its own corners are.
 */
export function Glow({ children, on = true, round: corners }: { children: ReactNode; on?: boolean; round?: number }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [echo] = useState(() => new Animated.Value(0));
  const box = useRef<Spot>(null);
  const show = useContext(ShowContext);

  useEffect(() => {
    if (!on || reduced !== false) return;
    echo.setValue(0);
    const spread = Animated.loop(Animated.timing(echo, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }));
    spread.start();
    return () => spread.stop();
  }, [on, reduced, echo]);

  const wide = size ? size.width + RING_OFF * 2 : 0;
  const tall = size ? size.height + RING_OFF * 2 : 0;
  const round = { position: 'absolute' as const, left: -RING_OFF, top: -RING_OFF, width: wide, height: tall, borderRadius: corners === undefined ? tall / 2 : corners + RING_OFF, borderWidth: RING, borderColor: colors.accent };
  return (
    <View
      ref={box}
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (size?.width !== width || size?.height !== height) setSize({ width, height });
        // Each time it is placed, the button to tap makes sure it can be seen.
        if (on) show(box.current);
      }}>
      {children}
      {on && size ? (
        // Decoration only: a tap goes through to the button, and nothing here is read out.
        <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {reduced === false ? (
            <Animated.View
              style={[
                round,
                {
                  opacity: echo.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0] }),
                  // A long button and a round one both spread by the same distance all the way round.
                  transform: [{ scaleX: echo.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + (RING_SPREAD * 2) / wide] }) }, { scaleY: echo.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + (RING_SPREAD * 2) / tall] }) }],
                },
              ]}
            />
          ) : null}
          <View style={round} />
        </View>
      ) : null}
    </View>
  );
}
