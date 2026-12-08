import { useCallback, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode, type RefObject } from 'react';
import { Animated, BackHandler, Easing, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { HOVER_MS, LEAVE_MS, nameInList, peopleLine, placeCard, type Box } from '@/lib/people-card';
import { useTheme } from '@/lib/theme';

import { useReducedMotion } from './celebrate';
import { Avatar, Button, T } from './ui';

// Fading can run off the main thread on phones. The web has no such thing.
const NATIVE = Platform.OS !== 'web';
const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;
// How big the small pointer on the card's top edge is: a square turned on its corner.
const POINTER = 14;

/**
 * Where the card is, and how it was opened. Opened by a tap or a click it stays until it is shut.
 * Opened by a mouse resting on the circles it goes when the mouse does.
 */
type Open = { anchor: Box; room: { width: number; height: number }; stays: boolean };

/** A box on the screen that can be asked where it is. */
type Measured = RefObject<ComponentRef<typeof View> | null>;

/** What the circles and the card share: see `usePeopleCard`. */
export type People = {
  open: Open | null;
  press: () => void;
  hoverIn: () => void;
  hoverOut: () => void;
  /** The mouse is on the card itself: it is not shut. */
  stay: () => void;
  close: () => void;
};

/**
 * Who is in a group, a tap away from the circles on its cover. This holds what the circles
 * (`PeopleButton`) and the card (`PeopleCard`) share, since the two are drawn far apart: the
 * circles are on the cover, which cuts off whatever hangs outside it, so the card is drawn over
 * the whole page instead and placed under the circles by measuring where they are.
 *
 * A tap or a click opens the card, and it stays until something shuts it. A mouse resting on the
 * circles for half a second opens it too, and then it shuts a moment after the mouse has left
 * both the circles and the card. A finger never counts as a mouse resting.
 *
 * `page` is for the page's outermost box, which the card is drawn in and placed against, and
 * `circles` for the button the circles are in.
 */
export function usePeopleCard(): { people: People; page: Measured; circles: Measured } {
  const [open, setOpen] = useState<Open | null>(null);
  const page: Measured = useRef(null);
  const button: Measured = useRef(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const forget = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  }, []);
  useEffect(() => forget, [forget]);

  const show = useCallback((stays: boolean) => {
    const circles = button.current;
    const within = page.current;
    if (!circles || !within) return;
    // Both are measured from the window's corner, and the card is placed from the page's.
    within.measureInWindow((pageX, pageY, width, height) => {
      circles.measureInWindow((x, y, wide, tall) => {
        if (wide <= 0 || width <= 0) return;
        const next = { anchor: { x: x - pageX, y: y - pageY, width: wide, height: tall }, room: { width, height } };
        // A card that is already open is not moved, and one that stays is not made to leave with the mouse.
        setOpen((was) => (stays ? { ...next, stays: true } : (was ?? { ...next, stays: false })));
      });
    });
  }, []);

  const people = useMemo(
    () => ({
      open,
      press: () => {
        forget();
        show(true);
      },
      hoverIn: () => {
        forget();
        timer.current = setTimeout(() => show(false), HOVER_MS);
      },
      hoverOut: () => {
        // This also drops a card that was about to open, when the mouse only passed over.
        forget();
        timer.current = setTimeout(() => setOpen((was) => (was?.stays ? was : null)), LEAVE_MS);
      },
      stay: forget,
      close: () => {
        forget();
        setOpen(null);
      },
    }),
    [open, forget, show],
  );
  return { people, page, circles: button };
}

/**
 * The circles on a group's cover, and the count beside them, as one button that opens the list of
 * who is in the group. It is only as wide as what is in it, so a mouse on the empty cover beside
 * it opens nothing.
 */
export function PeopleButton({ people, at, count, children }: { people: People; /** `circles` from `usePeopleCard`. */ at: Measured; count: number; children: ReactNode }) {
  return (
    <Pressable
      ref={at}
      accessibilityRole="button"
      accessibilityLabel={`${count === 1 ? '1 person' : `${count} people`}. See who is in the group`}
      aria-expanded={people.open !== null}
      onPress={people.press}
      onHoverIn={people.hoverIn}
      onHoverOut={people.hoverOut}
      // The row is 30 tall: a finger gets the full height of a button.
      hitSlop={{ top: 7, bottom: 7, left: 4, right: 4 }}
      style={({ pressed }) => ({ alignSelf: 'flex-start', flexDirection: 'row', alignItems: 'center', gap: 8, opacity: pressed ? 0.75 : 1 })}>
      {children}
    </Pressable>
  );
}

/**
 * The list of who is in the group, on a small card under the circles, with a button after the
 * names that leads to the invite link. Like a sheet, it is drawn inside the page, so it has to be
 * placed in the page's outermost box (the one given `page` from `usePeopleCard`), after everything it should cover.
 *
 * Opened by a tap or a click, tapping anywhere else, the phone's back button or the Escape key
 * shuts it, and the page behind it cannot be used or slid until then. Opened by a resting mouse it
 * covers nothing but its own patch of the page, and goes if the page is slid, since it would no
 * longer be under the circles. A long list of names scrolls inside the card, so the button after
 * them is always within reach.
 */
export function PeopleCard({
  people,
  members,
  me,
  owner,
  onAdd,
}: {
  people: People;
  members: { user_id: string; name: string; color: string; photo?: string | null }[];
  /** Who is signed in, and who owns the group, to say so beside their names. */
  me?: string | null;
  owner?: string | null;
  onAdd: () => void;
}) {
  if (!people.open) return null;
  return <OpenCard people={people} open={people.open} members={members} me={me} owner={owner} onAdd={onAdd} />;
}

function OpenCard({
  people,
  open,
  members,
  me,
  owner,
  onAdd,
}: {
  people: People;
  open: Open;
  members: { user_id: string; name: string; color: string; photo?: string | null }[];
  me?: string | null;
  owner?: string | null;
  onAdd: () => void;
}) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const window = useWindowDimensions();
  const [shown] = useState(() => new Animated.Value(0));
  const card: Measured = useRef(null);
  const { close } = people;
  const { stays } = open;

  useEffect(() => {
    // Wait to hear whether the person wants less motion. Those who do get the card in place at once.
    if (reduced === null) return;
    if (reduced) {
      shown.setValue(1);
      return;
    }
    const run = Animated.timing(shown, { toValue: 1, duration: 140, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    run.start();
    return () => run.stop();
  }, [reduced, shown]);

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      close();
      return true;
    });
    if (Platform.OS !== 'web' || typeof document === 'undefined') return () => back.remove();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close();
    };
    // The page sliding under a card that a resting mouse opened. The names sliding inside the card do not count.
    const onSlide = (event: Event) => {
      const inside = card.current as unknown as Node | null;
      if (inside && event.target instanceof Node && inside.contains(event.target)) return;
      close();
    };
    document.addEventListener('keydown', onKey);
    if (!stays) document.addEventListener('scroll', onSlide, true);
    return () => {
      back.remove();
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('scroll', onSlide, true);
    };
  }, [close, stays]);

  // A window that changes size, or a phone turned on its side, moves the circles: the card goes rather than point at nothing.
  const sized = useRef({ width: window.width, height: window.height });
  useEffect(() => {
    if (sized.current.width === window.width && sized.current.height === window.height) return;
    sized.current = { width: window.width, height: window.height };
    close();
  }, [window.width, window.height, close]);

  const place = placeCard(open.anchor, open.room);
  // A finger on the card is not a mouse on it.
  const mouse = (then: () => void) => (event: { nativeEvent: { pointerType?: string } }) => {
    if (event.nativeEvent.pointerType !== 'touch') then();
  };

  return (
    <View accessibilityViewIsModal={stays} pointerEvents="box-none" style={FILL}>
      {stays ? (
        <Pressable
          testID="people-card-shut"
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={close}
          style={[FILL, Platform.OS === 'web' ? ({ cursor: 'default' } as object) : null]}
        />
      ) : null}
      <Animated.View
        style={{
          position: 'absolute',
          left: place.left,
          top: place.top,
          width: place.width,
          opacity: shown,
          transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [-6, 0] }) }],
        }}>
        <View
          ref={card}
          testID="people-card"
          onPointerEnter={mouse(people.stay)}
          onPointerLeave={mouse(people.hoverOut)}
          style={{
            maxHeight: place.maxHeight,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: colors.line,
            backgroundColor: colors.card,
            boxShadow: `0 10px 30px ${colors.shadowStrong}`,
          }}>
          {/* The pointer: a square on its corner, half of it behind the card's top edge. */}
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              top: -POINTER / 2,
              left: place.pointer - POINTER / 2,
              width: POINTER,
              height: POINTER,
              borderTopWidth: 1,
              borderLeftWidth: 1,
              borderColor: colors.line,
              borderTopLeftRadius: 3,
              backgroundColor: colors.card,
              transform: [{ rotate: '45deg' }],
            }}
          />
          <T size={13} weight="extra" color={colors.textMuted} style={{ paddingTop: 14, paddingHorizontal: 16, paddingBottom: 4 }}>
            {peopleLine(members.length)}
          </T>
          {/* Only as tall as its names, until there are more than fit. */}
          <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 16, paddingVertical: 4 }}>
            {members.map((member) => (
              <View key={member.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
                <Avatar name={member.name} color={member.color} photo={member.photo} size={32} />
                <T size={15} weight="extra" lines={1} style={{ flex: 1 }}>
                  {nameInList(member, me, owner)}
                </T>
              </View>
            ))}
          </ScrollView>
          <View style={{ paddingHorizontal: 12, paddingTop: 6, paddingBottom: 12 }}>
            <Button
              label="+ Add people"
              kind="outline"
              small
              onPress={() => {
                close();
                onAdd();
              }}
            />
          </View>
        </View>
      </Animated.View>
    </View>
  );
}
