import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, View, type LayoutChangeEvent, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { arrowTo, FINGER_QUERY, moreEachWay } from '@/lib/sideways';
import { useTheme } from '@/lib/theme';

import { ForwardIcon } from './daisy';

// What every row that slides sideways and has no scrollbar shares: the list tabs on a group's
// page (src/components/list-strip.tsx) and the shortcuts over them (src/components/shortcuts.tsx).
// The rules, with nothing in them that needs a phone, are in src/lib/sideways.ts.

// How wide the fade at each edge is, unless a row asks for another width.
const EDGE = 40;
// Fading can run off the main thread on phones. The web has no such thing.
const NATIVE = Platform.OS !== 'web';

/** Where something sits along a row: how far in it starts, and how wide it is. */
export type Span = { x: number; width: number };
export type Scroller = ComponentRef<typeof ScrollView>;

/**
 * Whether the row is being used with a finger: always on a phone app, and on the website on a
 * phone or a tablet (`FINGER_QUERY`). A finger slides the row. A mouse clicks the arrows at
 * its edges, or turns its wheel.
 */
export function useFinger(): boolean {
  const [finger, setFinger] = useState(() => Platform.OS !== 'web');
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;
    const query = window.matchMedia(FINGER_QUERY);
    const tell = () => setFinger(query.matches);
    tell();
    query.addEventListener?.('change', tell);
    return () => query.removeEventListener?.('change', tell);
  }, []);
  return finger;
}

/**
 * A row that slides sideways and says so. Wherever there is more of it out of view, at the left,
 * the right or both, what is in the row fades into the page there and a small arrow points that
 * way (`SidewaysEdge`). At an end of the row that side has neither. This is the usual way a row
 * of tabs says it slides. With a finger the arrows only point. With a mouse they can be clicked
 * to move the row along, and the wheel slides it. There is no scrollbar under the row.
 *
 * `scroll` is spread on the row's `ScrollView`. `more` says which edges to draw, `along` is what
 * an arrow does, and `scroller` and `view` are for a row that also moves by itself, as the list
 * tabs do to show the list that is picked.
 */
export function useSidewaysRow() {
  const scroller = useRef<Scroller>(null);
  // The part of the row that is in view, and how wide the whole row is.
  const view = useRef<Span>({ x: 0, width: 0 });
  const whole = useRef(0);
  // Whether there is more out of view at the left and at the right.
  const [more, setMore] = useState({ before: false, after: false });

  const look = () => {
    const now = moreEachWay(view.current.x, view.current.width, whole.current);
    setMore((had) => (had.before === now.before && had.after === now.after ? had : now));
  };
  const along = (way: 1 | -1) => scroller.current?.scrollTo({ x: arrowTo(view.current.x, view.current.width, whole.current, way), animated: true });

  // On the website the mouse wheel slides the row.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const held = scroller.current as unknown as { getScrollableNode?: () => unknown } | null;
    const node = (held?.getScrollableNode?.() ?? held) as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    // A mouse wheel turns up and down, which a sideways row ignores, leaving what is past the
    // edge out of reach. Over this row the wheel slides it instead. At either end the wheel goes
    // back to moving the page.
    const onWheel = (event: WheelEvent) => {
      // Already sideways: a trackpad, or the wheel with Shift held.
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const room = node.scrollWidth - node.clientWidth;
      if (room <= 0) return;
      // Some browsers count the wheel in lines, not dots.
      const step = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const to = Math.max(0, Math.min(room, node.scrollLeft + step));
      if (to === node.scrollLeft) return;
      node.scrollLeft = to;
      event.preventDefault();
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const scroll = {
    ref: scroller,
    horizontal: true,
    showsHorizontalScrollIndicator: false,
    scrollEventThrottle: 32,
    onScroll: (event: NativeSyntheticEvent<NativeScrollEvent>) => {
      view.current.x = event.nativeEvent.contentOffset.x;
      look();
    },
    onLayout: (event: LayoutChangeEvent) => {
      view.current.width = event.nativeEvent.layout.width;
      look();
    },
    onContentSizeChange: (width: number) => {
      whole.current = width;
      look();
    },
  };
  return { scroll, scroller, view, more, along };
}

/**
 * One edge of a row while there is more of it out of view past that edge: what is in the row
 * fades into the page, and a small arrow points the way. It comes and goes softly. With a finger
 * it takes no taps, so what is under it can still be tapped. With a mouse (`onPress`) clicking it
 * moves the row along.
 *
 * `name` tells one row's edges from another's, since a website shares names across the page.
 * `top` and `height` place it over the row, for a row that keeps room above what is in it.
 */
export function SidewaysEdge({
  name,
  side,
  on,
  height,
  top = 0,
  width = EDGE,
  onPress,
}: {
  name: string;
  side: 'left' | 'right';
  on: boolean;
  height: number;
  top?: number;
  /** How wide the fade is, for a row whose own needs something near its edge left clear. */
  width?: number;
  onPress?: () => void;
}) {
  const { colors, dark } = useTheme();
  const [seen] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const run = Animated.timing(seen, { toValue: on ? 1 : 0, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    run.start();
    return () => run.stop();
  }, [on, seen]);
  // One name for each row, edge and mode.
  const fadeId = `${name}-${side}${dark ? '-dark' : ''}`;
  const left = side === 'left';
  const arrow = (
    // The caret points right. At the left edge it is turned round.
    <View style={left ? { transform: [{ scaleX: -1 }] } : null}>
      <ForwardIcon size={14} color={colors.text} />
    </View>
  );
  const place = { position: 'absolute', top: 0, bottom: 0, width: 18, alignItems: 'center', justifyContent: 'center', ...(left ? { left: 0 } : { right: 0 }) } as const;
  return (
    <Animated.View
      testID={`${name}-more-${side}`}
      pointerEvents={on && onPress ? 'auto' : 'none'}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ position: 'absolute', top, width, height, opacity: seen }, left ? { left: 0 } : { right: 0 }]}>
      <Svg width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none">
        <Defs>
          {/* The page's own colour: solid at the edge, where the arrow is, and gone by the inner side. */}
          <LinearGradient id={fadeId} x1={left ? 0 : 1} y1="0" x2={left ? 1 : 0} y2="0">
            <Stop offset="0" stopColor={colors.background} stopOpacity={1} />
            <Stop offset="0.4" stopColor={colors.background} stopOpacity={0.9} />
            <Stop offset="1" stopColor={colors.background} stopOpacity={0} />
          </LinearGradient>
        </Defs>
        <Rect width={1} height={1} fill={`url(#${fadeId})`} />
      </Svg>
      {onPress ? (
        // Everything in the row can be reached with a keyboard already, so this is for the mouse only.
        <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={onPress} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <View style={place}>{arrow}</View>
        </Pressable>
      ) : (
        <View style={place}>{arrow}</View>
      )}
    </Animated.View>
  );
}
