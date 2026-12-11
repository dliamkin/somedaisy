// The map and time, as what is drawn: the row of chips that says "when", the rows for each day
// on the sheet for "All", a day's timetable, and the someday ideas near a stop. The rules behind
// all of them are in src/lib/map-days.ts. Sizes and spacing are the mocks' (docs/mocks-maps,
// 08 to 10). Every colour is a theme token.

import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';

import type { DayPlan, DayRow, Nearby, When, WhenChip } from '@/lib/map-days';
import { minutesLabel } from '@/lib/plans';
import { arrowTo, moreEachWay } from '@/lib/sideways';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { Daisy, ForwardIcon } from './daisy';
import { useFinger } from './sideways-row';
import { T } from './ui';

type Scroller = ComponentRef<typeof ScrollView>;
type Span = { x: number; width: number };

/**
 * The "when" row: "All", then each day that has a plan, then "Someday", each a chip with how many
 * it holds. At its left is the small button that chooses which lists are on the map.
 *
 * The chips slide sideways by the same rules as the row of list tabs on a group's page
 * (src/lib/sideways.ts): while there are more out of view past an edge, a small arrow there says
 * so. With a finger the arrows only point. With a mouse they can be clicked to move the row
 * along, and the wheel slides it. The row also moves by itself to show the chip that is picked.
 */
export function WhenRow({
  chips,
  when,
  onPick,
  filter,
  filtered,
  onFilter,
}: {
  chips: WhenChip[];
  when: When;
  onPick: (when: When) => void;
  /** What the lists button says to a screen reader: "All lists", a list's name, or how many are showing. */
  filter: string;
  /** True when some lists are left off the map, which marks the button. */
  filtered: boolean;
  /** Left out for a group with one list, which has nothing to choose between. */
  onFilter?: () => void;
}) {
  const { colors } = useTheme();
  const finger = useFinger();
  const scroller = useRef<Scroller>(null);
  const places = useRef(new Map<string, Span>());
  const view = useRef<Span>({ x: 0, width: 0 });
  const whole = useRef(0);
  const [more, setMore] = useState({ before: false, after: false });

  const look = () => {
    const now = moreEachWay(view.current.x, view.current.width, whole.current);
    setMore((had) => (had.before === now.before && had.after === now.after ? had : now));
  };
  const along = (way: 1 | -1) => scroller.current?.scrollTo({ x: arrowTo(view.current.x, view.current.width, whole.current, way), animated: true });
  const show = (chip: Span | undefined) => {
    if (!chip || view.current.width <= 0) return;
    const { x, width } = view.current;
    if (chip.x < x + 8) scroller.current?.scrollTo({ x: Math.max(0, chip.x - 24), animated: true });
    else if (chip.x + chip.width > x + width - 8) scroller.current?.scrollTo({ x: chip.x + chip.width - width + 24, animated: true });
  };

  // A day picked somewhere else, such as from its row on the sheet, may be out of view here.
  useEffect(() => {
    show(places.current.get(when));
  }, [when]);

  // On the website the mouse wheel slides the row, as it does the row of list tabs.
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const held = scroller.current as unknown as { getScrollableNode?: () => unknown } | null;
    const node = (held?.getScrollableNode?.() ?? held) as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    const onWheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) >= Math.abs(event.deltaY)) return;
      const room = node.scrollWidth - node.clientWidth;
      if (room <= 0) return;
      const step = event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
      const to = Math.max(0, Math.min(room, node.scrollLeft + step));
      if (to === node.scrollLeft) return;
      node.scrollLeft = to;
      event.preventDefault();
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const float = { backgroundColor: colors.card, boxShadow: `0 6px 16px ${colors.shadowStrong}` };
  const arrow = (side: 'left' | 'right', on: boolean) =>
    on ? (
      <Pressable
        // The chips can all be reached with a keyboard already, so this is for the mouse only.
        accessible={false}
        focusable={false}
        tabIndex={-1}
        aria-hidden
        testID={`when-more-${side}`}
        disabled={finger}
        onPress={() => along(side === 'left' ? -1 : 1)}
        // It hangs in the gap at the edge of the screen, so it covers as little of a chip as it can.
        style={[{ position: 'absolute', top: 8, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.text, opacity: 0.92 }, side === 'left' ? { left: -4 } : { right: -14 }]}>
        <View style={side === 'left' ? { transform: [{ scaleX: -1 }] } : null}>
          <ForwardIcon size={11} color={colors.background} />
        </View>
      </Pressable>
    ) : null;

  return (
    <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      {onFilter ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Lists on the map: ${filter}. Choose lists`}
          onPress={onFilter}
          style={({ pressed }) => [{ width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 }, float, filtered ? { backgroundColor: colors.text } : null]}>
          <ActionIcon name="filter" size={18} color={filtered ? colors.background : colors.text} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1, minWidth: 0 }}>
        <ScrollView
          ref={scroller}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEventThrottle={32}
          accessibilityRole="tablist"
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
          // Room round the chips for their shadows, which the row would otherwise cut off.
          style={{ marginVertical: -10, marginRight: -16 }}
          contentContainerStyle={{ gap: 6, paddingVertical: 10, paddingRight: 16 }}>
          {chips.map((chip) => {
            const on = chip.when === when;
            const says = chip.count === null ? 'All ideas' : `${chip.label}, ${chip.count === 1 ? '1 idea' : `${chip.count} ideas`}`;
            return (
              <Pressable
                key={chip.when}
                accessibilityRole="tab"
                accessibilityLabel={says}
                accessibilityState={{ selected: on }}
                aria-selected={on}
                onPress={() => onPick(chip.when)}
                onLayout={(event) => {
                  const { x, width } = event.nativeEvent.layout;
                  places.current.set(chip.when, { x, width });
                  if (on) show({ x, width });
                }}
                style={({ pressed }) => [{ height: 38, paddingHorizontal: 12, borderRadius: 19, flexDirection: 'row', alignItems: 'center', gap: 6, opacity: pressed ? 0.85 : 1 }, on ? { backgroundColor: colors.text } : float]}>
                <T size={14} weight="extra" color={on ? colors.background : colors.text} lines={1}>
                  {chip.label}
                </T>
                {chip.count !== null ? (
                  <T size={12} weight="extra" color={on ? colors.background : colors.text} style={{ opacity: 0.7 }}>
                    {chip.count}
                  </T>
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        {arrow('left', more.before)}
        {arrow('right', more.after)}
      </View>
    </View>
  );
}

/** One day's row on the sheet for "All": what the day is called, a few words about it, and how many it holds. */
export type DaySummary = { when: When; label: string; words: string; count: number; today: boolean };

/**
 * The days that have plans, and "Someday", as rows on the sheet for "All". Tapping a row is the
 * same as tapping its chip. Today's row is edged in the button colour.
 */
export function DayRows({ rows, onPick }: { rows: DaySummary[]; onPick: (when: When) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {rows.map((row) => (
        <Pressable
          key={row.when}
          accessibilityRole="button"
          accessibilityLabel={`${row.label}. ${row.words}. ${row.count === 1 ? '1 idea' : `${row.count} ideas`}. Show on the map`}
          onPress={() => onPick(row.when)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            minHeight: 48,
            paddingHorizontal: 12,
            borderRadius: 16,
            borderWidth: 2,
            borderColor: row.today ? colors.button : 'transparent',
            backgroundColor: colors.background,
            opacity: pressed ? 0.8 : 1,
          })}>
          <T size={15} weight="black" lines={1} style={{ width: 84 }}>
            {row.label}
          </T>
          <T size={13} color={colors.textMuted} lines={1} style={{ flex: 1, minWidth: 0 }}>
            {row.words}
          </T>
          <T size={14} weight="black">
            {row.count}
          </T>
          <ForwardIcon size={12} color={colors.textMuted} />
        </Pressable>
      ))}
    </View>
  );
}

/** Said under a day's buttons, wherever a distance is shown: every one of them is a straight line. */
export const STRAIGHT_LINES = 'Distances are straight lines. Your maps app gives real travel times.';

/**
 * A day as a timetable: its plans in order of time, grouped by part of the day, with the free
 * time between them and a button that opens a run of stops in a maps app.
 *
 * Each plan's row opens that idea. A plan with no place says so and offers "Add a place". A
 * stretch of free time that has someday ideas near the stop before it says how many, and "Show
 * them" brings them up (`near` gives the words for a stretch, or null when there are none).
 *
 * `most` is the most stops one link to a maps app can carry here. A run with more says so.
 */
export function DayTimetable({
  plan,
  near,
  most,
  onStop,
  onAddPlace,
  onShowNear,
  onOpenRun,
}: {
  plan: DayPlan;
  near: (row: Extract<DayRow, { kind: 'free' }>) => string | null;
  most: number;
  onStop: (ideaId: string) => void;
  onAddPlace: (ideaId: string) => void;
  onShowNear: (row: Extract<DayRow, { kind: 'free' }>) => void;
  onOpenRun: (run: number) => void;
}) {
  const { colors } = useTheme();
  const main = plan.main;
  const cut = main && plan.runs[main.run].stops.length > most;
  return (
    <View style={{ gap: 6 }}>
      {plan.rows.map((row) => {
        if (row.kind === 'part') {
          return (
            <View key={row.key} style={{ flexDirection: 'row', alignItems: 'center', marginTop: 2, minHeight: 20 }}>
              <T size={12} weight="extra" color={colors.link} style={{ flex: 1, textTransform: 'uppercase', letterSpacing: 0.6 }}>
                {row.label}
              </T>
              {row.open !== null ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Open ${row.label.toLowerCase()} in Maps`} onPress={() => onOpenRun(row.open as number)} hitSlop={10} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 4, opacity: pressed ? 0.6 : 1 })}>
                  <ActionIcon name="out" size={14} color={colors.link} />
                  <T size={13} weight="extra" color={colors.link}>
                    Open in Maps
                  </T>
                </Pressable>
              ) : null}
            </View>
          );
        }
        if (row.kind === 'free') {
          const words = near(row);
          const inner = (
            <>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={14} weight="extra">
                  {row.label}
                </T>
                {words ? (
                  <T size={12} color={colors.textMuted}>
                    {words}
                  </T>
                ) : null}
              </View>
              {words ? (
                <>
                  <T size={13} weight="extra" color={colors.link}>
                    Show them
                  </T>
                  <ForwardIcon size={11} color={colors.link} />
                </>
              ) : null}
            </>
          );
          const box = { flexDirection: 'row', alignItems: 'center', gap: 10, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.outline, borderRadius: 16, paddingVertical: 8, paddingHorizontal: 12 } as const;
          return words ? (
            <Pressable key={row.key} accessibilityRole="button" accessibilityLabel={`${row.label}. ${words}. Show them`} onPress={() => onShowNear(row)} style={({ pressed }) => [box, { opacity: pressed ? 0.7 : 1 }]}>
              {inner}
            </Pressable>
          ) : (
            <View key={row.key} accessible accessibilityLabel={row.label} style={box}>
              {inner}
            </View>
          );
        }
        const { stop } = row;
        const time = stop.at === null ? null : minutesLabel(stop.at);
        return (
          <View key={row.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 46, opacity: stop.past ? 0.55 : 1 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`${stop.number ? `Stop ${stop.number}. ` : ''}${time ? `${time}. ` : ''}${stop.idea.title}. ${row.sub}. Open this idea`}
              onPress={() => onStop(stop.idea.id)}
              style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
              {stop.number ? (
                <View style={{ width: 30, height: 30, borderRadius: 15, backgroundColor: colors.button, alignItems: 'center', justifyContent: 'center' }}>
                  <T size={14} weight="black" color={colors.onButton}>
                    {stop.number}
                  </T>
                </View>
              ) : (
                // A plan with no number: one with no time of day, or no place.
                <View style={{ width: 30, height: 30, borderRadius: 15, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.outline }} />
              )}
              {time ? (
                <T size={13} weight="black" style={{ width: 58 }}>
                  {time}
                </T>
              ) : null}
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15} weight="extra" lines={1}>
                  {stop.idea.title}
                </T>
                {row.sub ? (
                  <T size={12} color={colors.textMuted} lines={1}>
                    {row.sub}
                  </T>
                ) : null}
              </View>
            </Pressable>
            {stop.place ? null : (
              <Pressable accessibilityRole="button" accessibilityLabel={`Add a place to ${stop.idea.title}`} onPress={() => onAddPlace(stop.idea.id)} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
                <T size={13} weight="extra" color={colors.link} style={{ textDecorationLine: 'underline' }}>
                  Add a place
                </T>
              </Pressable>
            )}
          </View>
        );
      })}
      {main ? (
        <>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={main.label}
            onPress={() => onOpenRun(main.run)}
            style={({ pressed }) => ({ height: 52, borderRadius: 26, marginTop: 4, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8, backgroundColor: colors.button, opacity: pressed ? 0.85 : 1 })}>
            <ActionIcon name="out" size={18} color={colors.onButton} />
            <T size={16} weight="extra" color={colors.onButton} lines={1}>
              {main.label}
            </T>
          </Pressable>
          <T size={12} color={colors.textMuted} center style={{ lineHeight: 17 }}>
            {cut ? `A link to a maps app carries ${most} stops at most, so this opens the first ${most}. ` : ''}
            {STRAIGHT_LINES}
          </T>
        </>
      ) : null}
    </View>
  );
}

/**
 * The someday ideas near a stop, to fill a stretch of free time: each with how far it is, how
 * long it takes and how many are in, and "Plan it", which opens the date page with the day
 * chosen and the time set to the start of the free stretch. Tapping an idea's name opens it.
 */
export function NearbyIdeas({ ideas, line, color, foot, onPlan, onOpen }: { ideas: Nearby[]; line: (found: Nearby) => string; color: (found: Nearby) => string; foot: string; onPlan: (ideaId: string) => void; onOpen: (ideaId: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      {ideas.map((found) => (
        <View key={found.idea.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54 }}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${found.idea.title}. ${line(found)}. Open this idea`}
            onPress={() => onOpen(found.idea.id)}
            style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, opacity: pressed ? 0.6 : 1 })}>
            <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
              <Daisy size={28} petal={color(found)} />
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={15} weight="extra" lines={1}>
                {found.idea.title}
              </T>
              {/* How far, how long and who is in: on a narrow phone it takes a second line sooner than lose its end. */}
              <T size={12} color={colors.textMuted} lines={2}>
                {line(found)}
              </T>
            </View>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Plan ${found.idea.title}`}
            onPress={() => onPlan(found.idea.id)}
            style={({ pressed }) => ({ height: 38, borderRadius: 19, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.button, opacity: pressed ? 0.85 : 1 })}>
            <T size={14} weight="extra" color={colors.onButton}>
              Plan it
            </T>
          </Pressable>
        </View>
      ))}
      <T size={12} color={colors.textMuted} center>
        {foot}
      </T>
    </View>
  );
}
