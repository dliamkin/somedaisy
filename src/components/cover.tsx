import { Image } from 'expo-image';
import { useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, Easing, Platform, Pressable, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { fadeFor, GIVE_UP, GLOW, GLOW_MS, photoMark, WAITING_COLOR, type LoadedFrom } from '@/lib/cover-loading';
import { FADE_COLOR, NAME_FADE, NAME_LIGHT, nameColor, nameSize, patternStrength, photoDown, shapeStrength, type Cover as CoverData } from '@/lib/covers';
import { SPIN_MS, type DaisyPlace } from '@/lib/daisy-dive';

import { useReducedMotion } from './celebrate';
import { RankDaisy } from './daisy';
import { CoverFlowers } from './flower-outlines';
import { T } from './ui';

// A group's cover, drawn in the app: its colours, two round shapes, the flower pattern, the daisy
// that grows with the group's rank, and the group's name. One component for the three places a
// cover shows, so a group looks the same everywhere. The rules (which colour the name is, how big
// it is) are in src/lib/covers.ts. See docs/REDESIGN-HOME-AND-GROUP-2.md, section 1.

/** Where a cover is shown: on a group's card on Home, as the preview in the cover picker, or across the top of the group's own page. */
export type CoverPlace = 'card' | 'picker' | 'page';

type Shape = { size: number; top?: number; bottom?: number; left?: number; right?: number };

type Layout = {
  height: number;
  /** The size of a short name. A longer one is drawn smaller (see `nameSize`). */
  name: number;
  daisy: number;
  daisyRight: number;
  /** How far the daisy is from the top. Left out, it sits half way down. */
  daisyTop?: number;
  /** The name's distance from the left and bottom edges, where it is pinned to them. */
  left: number;
  bottom: number;
  /** The room kept clear at the right of the name, so it never runs under the daisy. */
  clear: number;
  shape1: Shape;
  shape2: Shape;
};

// The round shapes grow with the cover: about 95% and 90% of its height, hanging off the top right
// and the bottom left. The group's page has its own, set by hand, since its cover is much taller
// and a panel overlaps its bottom edge.
const grown = (height: number): Pick<Layout, 'shape1' | 'shape2'> => ({
  shape1: { size: Math.round(height * 0.947), right: -34, top: -Math.round(height * 0.25) },
  shape2: { size: Math.round(height * 0.9), left: -41, bottom: -Math.round(height * 0.45) },
});

/** The sizes of a cover in each place, as the design gives them. */
export const COVER: Record<CoverPlace, Layout> = {
  card: { height: 96, name: 26, daisy: 64, daisyRight: 14, left: 16, bottom: 12, clear: 92, ...grown(96) },
  picker: { height: 132, name: 30, daisy: 72, daisyRight: 16, left: 18, bottom: 16, clear: 92, ...grown(132) },
  page: {
    height: 222,
    name: 32,
    daisy: 84,
    daisyRight: 14,
    daisyTop: 92,
    left: 24,
    bottom: 0,
    clear: 106,
    shape1: { size: 190, right: -40, top: -30 },
    shape2: { size: 180, left: -50, bottom: -70 },
  },
};

// The fade over a photo: a little at the top, so the photo still shows, and deep behind the name.
// A flat dark layer would hide the photo.
type Fade = { at: number; strength: number }[];

// On a card and in the picker the name is at the bottom.
const FADE: Fade = [
  { at: 0, strength: 0.1 },
  { at: 0.45, strength: 0.25 },
  { at: 1, strength: 0.78 },
];

// Where the name starts on the group's page, measured down from the buttons' top edge: the
// buttons, then the gap under them. The fade deepens over the 40 dots before it.
const PAGE_NAME_TOP = 84;

/**
 * The fade on the group's page, where the name is not at the bottom but under the buttons, from
 * about half way down. A photo with a pale patch there left the name hard to read under the fade
 * the card has, which is nearly clear at that height. So here it is deep from the name's top edge
 * down, and the top of the photo, behind the buttons, is left nearly as it is.
 */
function pageFade(height: number, inset: number): Fade {
  const nameTop = inset + PAGE_NAME_TOP;
  return [
    { at: 0, strength: 0.15 },
    { at: (nameTop - 40) / height, strength: 0.26 },
    { at: nameTop / height, strength: NAME_FADE },
    { at: 1, strength: 0.66 },
  ];
}

/**
 * A soft dark edge round words on a photo. The fade is the same whatever the photo, so this is
 * for the photo with a white patch right behind a letter. Words drawn on a cover by whoever uses
 * it (the line under the name) are handed this to wear too.
 */
const ON_PHOTO: TextStyle = { textShadowColor: `${FADE_COLOR}99`, textShadowOffset: { width: 0, height: 1 }, textShadowRadius: 6 };

/**
 * A group's cover.
 *
 * `photo` is where a photo cover's photo loads from, and what to keep it under on the device:
 * the caller works that out, since an uploaded photo needs an address asked for from storage (see
 * `useCoverPhotos`). The key stays the same when only the address changes, so the photo is kept
 * and not fetched again.
 *
 * A cover with a photo is drawn dark with a white name from the start, so nothing but the picture
 * changes when the photo arrives. Until then the dark is a plain colour that slowly glows, and
 * the photo fades in over it (see src/lib/cover-loading.ts). If the photo will not load, the cover
 * shows its colour and pattern instead, with the name in a colour that can be read on them.
 *
 * `hold` keeps a photo that has loaded back for now, for a screen that shows several covers'
 * photos together. `onPhoto` is told when the photo has loaded or failed, held back or not.
 *
 * `children` go under the name: the members and how many there are. Given as a function, they
 * are told the colour the name is in, so words beside it can match, and the shadow the name has
 * when it is on a photo (null when it has none), for those words to wear. On the group's page, `above`
 * is the row of round buttons over the cover, and `inset` is the room the clock and battery take
 * at the top of the screen, which the cover runs under.
 *
 * `onDaisy`, on the group's page, makes the daisy lead somewhere: it is called once the daisy has
 * been tapped and has turned, with where the daisy is on the screen, for whatever is drawn next
 * to start from. It is called at once, with null, for people who have asked for less motion.
 */
export function Cover({
  cover,
  place,
  name,
  earned,
  photo: source,
  hold = false,
  onPhoto,
  onDaisy,
  above,
  inset = 0,
  children,
  style,
}: {
  cover: CoverData;
  place: CoverPlace;
  name: string;
  /** How many of the daisy's eight petals are filled in: one for each rank the group has reached. */
  earned: number;
  photo?: { uri: string; key?: string } | null;
  hold?: boolean;
  onPhoto?: () => void;
  onDaisy?: (from: DaisyPlace | null) => void;
  above?: ReactNode;
  inset?: number;
  children?: ReactNode | ((ink: string, shade: TextStyle | null) => ReactNode);
  style?: StyleProp<ViewStyle>;
}) {
  const layout = COVER[place];
  // The photo that has loaded and where from, and the one that would not load, so a different
  // photo gets its own chance.
  const [loaded, setLoaded] = useState<{ mark: string; from: LoadedFrom | undefined } | null>(null);
  const [broken, setBroken] = useState<string | null>(null);
  // The photo that has been let onto the screen, and how long its fade is. Once on, it stays on.
  const [shown, setShown] = useState<{ mark: string; fade: number } | null>(null);
  // The photo whose address never came.
  const [gaveUp, setGaveUp] = useState<string | null>(null);
  // Told apart by the key, so a new address for the same photo does not start it loading again.
  const mark = source ? (source.key ?? source.uri) : null;
  const photo = cover.kind === 'photo' && source && broken !== mark ? source : null;
  if (photo !== null && mark !== null && loaded?.mark === mark && !hold && shown?.mark !== mark) setShown({ mark, fade: fadeFor(loaded.from) });
  const showing = photo !== null && shown?.mark === mark;
  // What the photo is known by before its address is in hand. An uploaded photo's takes a moment to come.
  const awaited = photoMark(cover);
  const addressComing = cover.kind === 'photo' && !source && gaveUp !== awaited;
  const waiting = !showing && (photo !== null || addressComing);
  // Drawn as it will be with its photo: dark, with a white name.
  const asPhoto = showing || waiting;
  const ink = asPhoto ? NAME_LIGHT : nameColor(cover, false);
  const size = nameSize(name, layout.name);
  const height = layout.height + inset;
  const shade = asPhoto ? ON_PHOTO : null;

  useEffect(() => {
    if (!addressComing || awaited === null) return;
    const timer = setTimeout(() => setGaveUp(awaited), GIVE_UP);
    return () => clearTimeout(timer);
  }, [addressComing, awaited]);
  const below = typeof children === 'function' ? children(ink, shade) : children;
  const fade = place === 'page' ? pageFade(height, inset) : FADE;

  const title = (
    <T size={size} weight="black" color={ink} lines={2} style={[{ lineHeight: Math.round(size * 1.08), letterSpacing: -0.6 }, shade]}>
      {name}
    </T>
  );

  return (
    <View style={[{ height, backgroundColor: asPhoto ? WAITING_COLOR : cover.background, overflow: 'hidden' }, style]}>
      {cover.kind === 'look' ? (
        <>
          <Circle shape={layout.shape1} color={cover.shape1} />
          <Circle shape={layout.shape2} color={cover.shape2} opacity={shapeStrength(cover)} />
        </>
      ) : null}
      {cover.pattern && !asPhoto ? <CoverFlowers opacity={patternStrength(cover)} /> : null}
      {waiting ? <Glowing /> : null}
      {photo && mark !== null ? (
        // A new photo gets a new one of these, so its fade starts from nothing.
        <FadesIn key={mark} on={showing} over={shown?.fade ?? 0}>
          <Image
            source={{ uri: photo.uri, cacheKey: photo.key }}
            style={FILL}
            contentFit="cover"
            // Where the cover is less tall than the photo, the strip of it that was chosen. Otherwise its middle.
            contentPosition={{ left: '50%', top: `${photoDown(cover) * 100}%` }}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
            onLoad={(event) => {
              setLoaded({ mark, from: event.cacheType });
              onPhoto?.();
            }}
            onError={() => {
              setBroken(mark);
              onPhoto?.();
            }}
          />
        </FadesIn>
      ) : null}
      {/* The darkening is there while the photo is on its way too, so the name looks the same before and after. */}
      {asPhoto ? (
        <Svg pointerEvents="none" width="100%" height="100%" preserveAspectRatio="none" viewBox="0 0 1 1" style={{ position: 'absolute', top: 0, left: 0 }}>
          <Defs>
            {/* Named by its place: on the web a page left open underneath shares the names on this one. */}
            <LinearGradient id={`cover-fade-${place}`} x1="0" y1="0" x2="0" y2="1">
              {fade.map((stop) => (
                <Stop key={stop.at} offset={stop.at} stopColor={FADE_COLOR} stopOpacity={stop.strength} />
              ))}
            </LinearGradient>
          </Defs>
          <Rect width={1} height={1} fill={`url(#cover-fade-${place})`} />
        </Svg>
      ) : null}
      <View
        // On the group's page the daisy can be tapped: it turns, and leads to the garden when the
        // page says so. Anywhere else the cover is a button itself, or a preview, and the daisy is
        // only a picture.
        pointerEvents={place === 'page' ? 'box-none' : 'none'}
        aria-hidden
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={{
          position: 'absolute',
          right: layout.daisyRight,
          top: layout.daisyTop === undefined ? (height - layout.daisy) / 2 : layout.daisyTop + inset,
        }}>
        {place === 'page' ? <TurningDaisy earned={earned} size={layout.daisy} leads={onDaisy} /> : <RankDaisy earned={earned} size={layout.daisy} />}
      </View>
      {place === 'page' ? (
        // On the group's page the cover is the top of the screen: the buttons, then the name under them.
        // This box lies over the daisy, so taps on the empty parts of it are let through.
        <View pointerEvents="box-none" style={{ paddingTop: inset + 20, paddingHorizontal: layout.left }}>
          {above}
          <View style={{ marginTop: 20, marginRight: layout.clear - layout.left, gap: 8 }}>
            {title}
            {below}
          </View>
        </View>
      ) : (
        <View style={{ position: 'absolute', left: layout.left, right: layout.clear, bottom: layout.bottom, gap: 8 }}>
          {title}
          {below}
        </View>
      )}
    </View>
  );
}

// One turn of the daisy: how long it takes, and how it slows to a stop. Starting values from the
// design (`design_handoff_group_header_1d`), to be tuned by feel.
const TURN_MS = 700;
const TURN_EASE = Easing.bezier(0.2, 0.8, 0.2, 1);
// Turning can run off the main thread on phones. The web has no such thing.
const NATIVE = Platform.OS !== 'web';

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

/**
 * What a photo sits in while it loads and once it is on show. It cannot be seen until `on`, then
 * fades in over `over` milliseconds. The photo inside loads all the while.
 */
function FadesIn({ on, over, children }: { on: boolean; over: number; children: ReactNode }) {
  const [seen] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (!on) return;
    const run = Animated.timing(seen, { toValue: 1, duration: over, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    run.start();
    return () => run.stop();
  }, [on, over, seen]);
  return (
    <Animated.View testID="cover-photo" pointerEvents="none" style={[FILL, { opacity: seen }]}>
      {children}
    </Animated.View>
  );
}

/**
 * The slow glow over a cover whose photo is on its way: a pale layer that comes and goes. Covers
 * that start waiting together glow together. People who have asked their device for less motion
 * get the plain colour, which is still not the cover's own, so it still reads as not there yet.
 */
function Glowing() {
  const reduced = useReducedMotion();
  const [glow] = useState(() => new Animated.Value(0));
  useEffect(() => {
    if (reduced !== false) return;
    const half = (toValue: number) => Animated.timing(glow, { toValue, duration: GLOW_MS, easing: Easing.inOut(Easing.quad), useNativeDriver: NATIVE });
    const run = Animated.loop(Animated.sequence([half(1), half(0)]));
    run.start();
    return () => run.stop();
  }, [reduced, glow]);
  return <Animated.View testID="cover-waiting" pointerEvents="none" style={[FILL, { backgroundColor: NAME_LIGHT, opacity: glow.interpolate({ inputRange: [0, 1], outputRange: [GLOW.from, GLOW.to] }) }]} />;
}

/**
 * The daisy on the group's page, which spins once when tapped.
 *
 * With `leads` it then leads somewhere: once the turn is over, `leads` is told where the daisy
 * is on the screen, and the page takes it from there (see src/lib/daisy-dive.ts). Taps during
 * that turn are not counted twice. People who have asked their device for less motion get no
 * turn: `leads` is called at once, with null.
 *
 * Without `leads` it leads nowhere. A tap while it is still turning adds another turn to the one
 * under way, and does not start it again, and it stands still for people who want less motion.
 *
 * It is left out of what a keyboard and a screen reader step through: where it leads, a button
 * with a name leads too. Every tap is counted, turning or not, for a surprise that may be hung on
 * the count later. Nothing reads the count yet.
 */
function TurningDaisy({ earned, size, leads }: { earned: number; size: number; leads?: (from: DaisyPlace | null) => void }) {
  const reduced = useReducedMotion();
  const [turns] = useState(() => new Animated.Value(0));
  const box = useRef<ComponentRef<typeof Pressable>>(null);
  // The turns asked for since the daisy last stood still, and every tap since the page opened.
  const asked = useRef(0);
  const taps = useRef(0);
  // True from the tap that leads somewhere until the page has been told.
  const leading = useRef(false);

  const lead = (to: (from: DaisyPlace | null) => void) => {
    if (leading.current) return;
    if (reduced !== false) return to(null);
    leading.current = true;
    const tell = (from: DaisyPlace | null) => {
      leading.current = false;
      to(from);
    };
    asked.current = 0;
    turns.stopAnimation(() => {
      turns.setValue(0);
      Animated.timing(turns, { toValue: 1, duration: SPIN_MS, easing: TURN_EASE, useNativeDriver: NATIVE }).start(({ finished }) => {
        if (!finished) {
          leading.current = false;
          return;
        }
        turns.setValue(0);
        if (!box.current) return tell(null);
        // Where it is now: the page may have been slid since the tap.
        box.current.measureInWindow((x, y, width) => tell(width > 0 ? { x, y, size: width } : null));
      });
    });
  };

  const tapped = () => {
    taps.current += 1;
    if (leads) return lead(leads);
    // Still until the device has said it is not asking for less motion.
    if (reduced !== false) return;
    asked.current += 1;
    turns.stopAnimation((now) => {
      const goal = asked.current;
      Animated.timing(turns, { toValue: goal, duration: TURN_MS * Math.max(0.5, goal - now), easing: TURN_EASE, useNativeDriver: NATIVE }).start(({ finished }) => {
        // A whole number of turns looks the same as none, so the count starts again from there.
        if (!finished || asked.current !== goal) return;
        asked.current = 0;
        turns.setValue(0);
      });
    });
  };

  return (
    <Pressable ref={box} testID="cover-daisy" accessible={false} focusable={false} tabIndex={-1} onPress={tapped} style={Platform.OS === 'web' ? ({ cursor: leads ? 'pointer' : 'default' } as object) : null}>
      <Animated.View style={{ transform: [{ rotate: turns.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
        <RankDaisy earned={earned} size={size} />
      </Animated.View>
    </Pressable>
  );
}

function Circle({ shape, color, opacity = 1 }: { shape: Shape; color: string; opacity?: number }) {
  return (
    <View
      pointerEvents="none"
      style={{
        position: 'absolute',
        width: shape.size,
        height: shape.size,
        borderRadius: shape.size / 2,
        backgroundColor: color,
        opacity,
        top: shape.top,
        bottom: shape.bottom,
        left: shape.left,
        right: shape.right,
      }}
    />
  );
}
