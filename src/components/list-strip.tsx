import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, Easing, Platform, Pressable, ScrollView, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { arrowTo, FINGER_QUERY, moreEachWay } from '@/lib/sideways';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { afterHold } from './comment-reactions';
import { ForwardIcon } from './daisy';
import { Chip, CircleButton } from './ui';

const NEWEST = 'newest';
// How much of the next tab stays in view when the row moves to show one.
const PEEK = 24;
// How wide the fade at each edge is, and how tall the row of tabs.
const EDGE = 40;
const ROW = 44;
// How long a finger is held on a list's tab before its menu comes up, in milliseconds.
const HOLD_MS = 450;
// The name the row goes by on the website, for the rules that draw its scrollbar.
const WEB_NAME = 'data-list-row';
// Fading can run off the main thread on phones. The web has no such thing.
const NATIVE = Platform.OS !== 'web';

type Span = { x: number; width: number };
type Scroller = ComponentRef<typeof ScrollView>;

/** Move the row, if it has to, so that a tab is wholly in view. */
function bringIntoView(scroller: Scroller | null, tab: Span | undefined, view: Span) {
  if (!scroller || !tab || view.width === 0) return;
  if (tab.x < view.x) scroller.scrollTo({ x: Math.max(0, tab.x - PEEK), animated: true });
  else if (tab.x + tab.width > view.x + view.width) scroller.scrollTo({ x: tab.x + tab.width - view.width + PEEK, animated: true });
}

/**
 * Whether the row is being used with a finger: always on a phone app, and on the website on a
 * phone or a tablet (`FINGER_QUERY`). A finger slides the row and needs no scrollbar. A mouse
 * needs one to drag.
 */
function useFinger(): boolean {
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
 * The row of list tabs on a group's page: a button for the page of every list, then "Newest" and
 * each list with how many ideas it holds, then a dashed tab that makes a new list. The button
 * stays put and the tabs slide sideways beside it, so the row never takes more height however
 * many lists there are.
 *
 * A row that slides has to say so, or a tab cut off at its edge only looks broken. So wherever
 * there are more tabs out of view, at the left, the right or both, the tabs fade into the page
 * there and a small arrow points that way. At an end of the row that side has neither. This is
 * the usual way a row of tabs says it slides. With a finger the arrows only point. With a mouse
 * they can be clicked to move the row along, the wheel slides it, and a slim scrollbar under it
 * can be dragged. The row also moves by itself to show the list that is picked.
 *
 * A list's own menu (edit it, remove it) is on its tab, so it takes no room of its own: the tab of
 * the list on show has three small dots and opens the menu when tapped again, and holding a
 * finger on any list's tab opens that list's menu. "Newest" is not a list and has no menu.
 */
export function ListStrip({
  lists,
  counts,
  total,
  activeId,
  onPick,
  onAll,
  onNew,
  onMenu,
}: {
  lists: { id: string; name: string }[];
  /** How many ideas each list holds, by list id. */
  counts: Record<string, number>;
  /** How many ideas there are in all, for "Newest". */
  total: number;
  /** The list on show. Null is "Newest". */
  activeId: string | null;
  onPick: (listId: string | null) => void;
  onAll: () => void;
  /** Make a new list. */
  onNew: () => void;
  /** Open the menu of things to do with a list. */
  onMenu: (listId: string) => void;
}) {
  const { colors } = useTheme();
  const finger = useFinger();
  const scroller = useRef<Scroller>(null);
  // Where each tab sits in the row, the part of the row that is in view, and how wide the whole row is.
  const tabs = useRef(new Map<string, Span>());
  const view = useRef<Span>({ x: 0, width: 0 });
  const whole = useRef(0);
  // Whether there are tabs out of view at the left and at the right.
  const [more, setMore] = useState({ before: false, after: false });
  const active = activeId ?? NEWEST;

  const look = () => {
    const now = moreEachWay(view.current.x, view.current.width, whole.current);
    setMore((had) => (had.before === now.before && had.after === now.after ? had : now));
  };
  const along = (way: 1 | -1) => scroller.current?.scrollTo({ x: arrowTo(view.current.x, view.current.width, whole.current, way), animated: true });

  // A list picked somewhere else, such as on the page of every list, may be out of view here.
  useEffect(() => {
    bringIntoView(scroller.current, tabs.current.get(active), view.current);
  }, [active]);

  // On the website: the mouse wheel slides the row, and the row is given a name so its scrollbar can be drawn.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const held = scroller.current as unknown as { getScrollableNode?: () => unknown } | null;
    const node = (held?.getScrollableNode?.() ?? held) as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    node.setAttribute(WEB_NAME, '');
    // A mouse wheel turns up and down, which a sideways row ignores, leaving the tabs past the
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

  // The scrollbar's look, on the website: slim and rounded, in the page's own line colours. It is
  // for a computer only: on a phone or a tablet it is hidden. The colours change with the mode.
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const id = 'list-row-scrollbar';
    const style = document.getElementById(id) ?? document.head.appendChild(Object.assign(document.createElement('style'), { id }));
    const row = `[${WEB_NAME}]`;
    style.textContent = [
      `${row}{padding-bottom:8px}`,
      `${row}::-webkit-scrollbar{height:8px}`,
      `${row}::-webkit-scrollbar-track{background:${colors.line};border-radius:4px}`,
      `${row}::-webkit-scrollbar-thumb{background:${colors.outline};border-radius:4px}`,
      `@supports not selector(::-webkit-scrollbar){${row}{scrollbar-width:thin;scrollbar-color:${colors.outline} ${colors.line}}}`,
      `@media ${FINGER_QUERY}{${row}{padding-bottom:0;scrollbar-width:none}${row}::-webkit-scrollbar{display:none}}`,
    ].join('');
  }, [colors.line, colors.outline]);

  if (lists.length === 0) return null;

  const all = [{ key: NEWEST, label: 'Newest', id: null as string | null, count: undefined as number | undefined }, ...lists.map((l) => ({ key: l.id, label: l.name, id: l.id as string | null, count: counts[l.id] ?? 0 }))];

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
      <CircleButton edged label={lists.length === 1 ? 'All lists, and new list' : `All ${lists.length} lists, and new list`} onPress={onAll}>
        <ActionIcon name="lists" color={colors.text} />
      </CircleButton>
      <View style={{ flex: 1, minWidth: 0 }}>
        <ScrollView
          ref={scroller}
          horizontal
          // Only on the website, and there only on a computer: the rules above hide it on a phone
          // as well, for the moment before the browser has been asked.
          showsHorizontalScrollIndicator={Platform.OS === 'web' && !finger}
          scrollEventThrottle={32}
          onScroll={(event) => {
            view.current.x = event.nativeEvent.contentOffset.x;
            look();
          }}
          onLayout={(event) => {
            view.current.width = event.nativeEvent.layout.width;
            look();
          }}
          onContentSizeChange={(width) => {
            whole.current = width;
            look();
          }}
          contentContainerStyle={{ gap: 8, paddingRight: 8 }}>
          {all.map((tab) => {
            const on = tab.key === active;
            const listId = tab.id;
            const ideas = tab.count === 1 ? '1 idea' : `${tab.count} ideas`;
            return (
              <View
                key={tab.key}
                onLayout={(event) => {
                  const { x, width } = event.nativeEvent.layout;
                  tabs.current.set(tab.key, { x, width });
                  // A list that was only just made gets its tab after it was picked.
                  if (on) bringIntoView(scroller.current, { x, width }, view.current);
                }}>
                <Chip
                  label={tab.label}
                  count={tab.count}
                  dark
                  selected={on}
                  // Three dots on the tab of the list on show: tapping it again opens the list's menu.
                  after={on && listId ? <ActionIcon name="more" size={18} color={colors.onTabOn} /> : undefined}
                  accessibilityLabel={listId === null ? `${tab.label}, all ${total} ideas` : on ? `${tab.label}, ${ideas}. Open this list's menu: edit, remove` : `${tab.label}, ${ideas}`}
                  onPress={() => (on && listId ? onMenu(listId) : onPick(listId))}
                  holdFor={HOLD_MS}
                  onLongPress={
                    listId
                      ? () => {
                          afterHold();
                          onMenu(listId);
                        }
                      : undefined
                  }
                />
              </View>
            );
          })}
          <Chip label="+ Add a list" dashed accessibilityLabel="Add a list" onPress={onNew} />
        </ScrollView>
        <Edge side="left" on={more.before} onPress={finger ? undefined : () => along(-1)} />
        <Edge side="right" on={more.after} onPress={finger ? undefined : () => along(1)} />
      </View>
    </View>
  );
}

/**
 * One edge of the row while there are tabs out of view past it: the tabs fade into the page, and
 * a small arrow points the way. It comes and goes softly. With a finger it takes no taps, so the
 * tab under it can still be tapped. With a mouse (`onPress`) clicking it moves the row along.
 */
function Edge({ side, on, onPress }: { side: 'left' | 'right'; on: boolean; onPress?: () => void }) {
  const { colors, dark } = useTheme();
  const [seen] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const run = Animated.timing(seen, { toValue: on ? 1 : 0, duration: 140, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    run.start();
    return () => run.stop();
  }, [on, seen]);
  // One name for each edge and mode, since a website shares names across the page.
  const fadeId = `list-row-${side}${dark ? '-dark' : ''}`;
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
      testID={`list-row-more-${side}`}
      pointerEvents={on && onPress ? 'auto' : 'none'}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[{ position: 'absolute', top: 0, width: EDGE, height: ROW, opacity: seen }, left ? { left: 0 } : { right: 0 }]}>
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
        // The tabs can all be reached with a keyboard already, so this is for the mouse only.
        <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={onPress} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <View style={place}>{arrow}</View>
        </Pressable>
      ) : (
        <View style={place}>{arrow}</View>
      )}
    </Animated.View>
  );
}
