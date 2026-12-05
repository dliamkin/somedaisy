import { useContext, useEffect, useRef, type ComponentRef } from 'react';
import { Platform, Pressable, View, type GestureResponderEvent } from 'react-native';

import { dayKey, longDayLabel, monthGrid, monthLabel, WEEKDAY_LETTERS, WEEKDAY_NAMES, type Month } from '@/lib/calendar';
import { freeLine, shadeOf } from '@/lib/free-days';
import { useTheme } from '@/lib/theme';

import { Chip, HoldStillContext, T } from './ui';

/** What to show under a day's number: how many plans and done things fall on it. */
export type DayMarks = { plans?: number; done?: number };

/**
 * How many of the group are free on a day, out of how many, and a ring for the person looking:
 * 'now' draws it whole and 'other' draws it dashed. What the two mean is up to the page: their
 * own days, or the days chosen to copy to and the days that have times already. `mineSays` is
 * what the ring means in words, for a screen reader: "you are free 6 PM to 10 PM".
 */
export type DayFree = { free: number; of: number; mine?: 'now' | 'other'; mineSays?: string };

// In a browser, dragging across the days would otherwise select their numbers as text, and a
// finger held on one would bring up the browser's own menu.
const NOT_SELECTABLE = Platform.OS === 'web' ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as object) : null;

// How long a finger has to rest on a day before sliding it marks the days it passes over, in
// milliseconds, and how far it may stray in that time and still count as resting.
const HOLD = 350;
const STRAY = 10;
// The space between two weeks of the grid.
const WEEK_GAP = 10;

/**
 * Where a finger is on the screen. A phone says so on the event itself; a browser says so for
 * each finger, measured from the corner of the window, which is what the grid is measured from.
 */
function fingerAt(event: GestureResponderEvent): { x: number; y: number } {
  const native = event.nativeEvent as unknown as { pageX?: number; pageY?: number; touches?: { pageX: number; pageY: number; clientX?: number; clientY?: number }[] };
  const first = native.touches?.[0];
  if (first) return { x: first.clientX ?? first.pageX, y: first.clientY ?? first.pageY };
  return { x: native.pageX ?? 0, y: native.pageY ?? 0 };
}

/**
 * One month as a grid of days, with arrows to page to the months either side. Used to look at a
 * group's calendar, to pick the day for a plan, and to find a day that suits everyone.
 *
 * For that last one, `free` turns the grid into a picture of who can make which day: each day is
 * shaded by the share of the group that is free on it, deepest when everyone is, with the number
 * of people under the day's own number so the shade is not the only thing that says it. A day the
 * person looking has marked for themselves gets a ring.
 */
export function MonthGrid({
  month,
  onTurn,
  picked,
  until,
  today,
  onPick,
  marks,
  earliest,
  faintBefore,
  free,
  onWeekday,
  onDrag,
}: {
  month: Month;
  /** Page back (-1) or forward (1) a month. */
  onTurn: (by: number) => void;
  /** The chosen day, if there is one. */
  picked: Date | null;
  /**
   * The last day of a stretch that starts on `picked`, for a plan that lasts more than a day. It
   * is drawn as chosen too, and the days between the two are filled in to join them up.
   */
  until?: Date | null;
  today: Date;
  onPick: (day: Date) => void;
  /** Dots for a day, by its `dayKey`. */
  marks?: (key: string) => DayMarks | undefined;
  /** Days before this one cannot be picked, and the grid will not page back past its month. */
  earliest?: Date;
  /**
   * Days before this one are drawn faint, as days that have gone, but can still be picked. For a
   * plan that started on a day that has gone and is still running.
   */
  faintBefore?: Date;
  /** Who is free on a day, by its `dayKey`. Given, every day is shaded by it. */
  free?: (key: string) => DayFree | undefined;
  /** Makes the letters over the grid into buttons: one tap for every Saturday in the month, say. 0 is Sunday. */
  onWeekday?: (weekday: number) => void;
  /**
   * For marking several days in one go. Called for the day a drag starts on (`first` is true),
   * and then for each day it passes over. A day handled this way is not also given to `onPick`.
   *
   * With a mouse, in a browser, a drag starts when the button goes down on a day. With a finger
   * it starts once the finger has rested on a day for a moment: a finger that moves straight away
   * slides the page, as it does everywhere else. A tap, and the keyboard, always go to `onPick`.
   */
  onDrag?: (day: Date, first: boolean) => void;
}) {
  const { colors } = useTheme();
  const holdStill = useContext(HoldStillContext);
  const todayKey = dayKey(today);
  const pickedKey = picked ? dayKey(picked) : null;
  // Only a last day that comes after the chosen one makes a stretch.
  const untilKey = picked && until && dayKey(until) > dayKey(picked) ? dayKey(until) : null;
  const earliestKey = earliest ? dayKey(earliest) : null;
  const faintKey = faintBefore ? dayKey(faintBefore) : null;
  const atEarliestMonth = earliest ? month.year === earliest.getFullYear() && month.month === earliest.getMonth() : false;
  const weeks = monthGrid(month);

  // Whether the mouse button is down after starting on a day, and whether the press now under
  // way was begun with a mouse, so its click is not counted a second time as a tap.
  const dragging = useRef(false);
  const byMouse = useRef(false);
  const drags = Platform.OS === 'web' && Boolean(onDrag);
  useEffect(() => {
    if (!drags) return;
    // The button can come up anywhere, not only over the grid.
    const stop = () => {
      dragging.current = false;
      // After the click that follows the button coming up, which is what would be counted twice.
      setTimeout(() => {
        byMouse.current = false;
      }, 0);
    };
    window.addEventListener('pointerup', stop);
    window.addEventListener('pointercancel', stop);
    return () => {
      window.removeEventListener('pointerup', stop);
      window.removeEventListener('pointercancel', stop);
    };
  }, [drags]);

  // A finger. `sliding` is true from the moment it has rested long enough until it lifts.
  // `slid` stays true a little longer, so the tap a lifted finger also counts as is not acted on.
  const grid = useRef<ComponentRef<typeof View>>(null);
  const finger = useRef<{ timer: ReturnType<typeof setTimeout> | null; x: number; y: number; sliding: boolean; slid: boolean; last: string | null; box: { x: number; y: number; width: number; height: number } | null }>({
    timer: null,
    x: 0,
    y: 0,
    sliding: false,
    slid: false,
    last: null,
    box: null,
  });
  // What the finger's handlers need, kept where they can read the newest of it.
  const latest = useRef({ weeks, earliestKey, onDrag, holdStill });
  useEffect(() => {
    latest.current = { weeks, earliestKey, onDrag, holdStill };
  });

  // The day under a place on the screen, from where the grid is and how its weeks are laid out.
  const dayAt = (x: number, y: number): Date | null => {
    const box = finger.current.box;
    const rows = latest.current.weeks;
    if (!box || box.width <= 0 || rows.length === 0) return null;
    const column = Math.floor(((x - box.x) / box.width) * 7);
    const row = Math.floor((y - box.y) / ((box.height + WEEK_GAP) / rows.length));
    const day = rows[row]?.[column] ?? null;
    if (!day) return null;
    const first = latest.current.earliestKey;
    return first !== null && dayKey(day) < first ? null : day;
  };
  const slideTo = (x: number, y: number, first: boolean) => {
    const day = dayAt(x, y);
    if (!day || dayKey(day) === finger.current.last) return;
    finger.current.last = dayKey(day);
    latest.current.onDrag?.(day, first);
  };
  const lift = () => {
    const f = finger.current;
    if (f.timer) clearTimeout(f.timer);
    f.timer = null;
    if (!f.sliding) return;
    f.sliding = false;
    f.last = null;
    if (Platform.OS !== 'web') latest.current.holdStill(false);
    setTimeout(() => {
      finger.current.slid = false;
    }, 400);
  };
  const touches = onDrag
    ? {
        onTouchStart: (e: GestureResponderEvent) => {
          const f = finger.current;
          if (f.timer) clearTimeout(f.timer);
          f.timer = null;
          // A second finger is a pinch or a mistake, not a hold.
          if (e.nativeEvent.touches.length !== 1) return lift();
          const at = fingerAt(e);
          f.x = at.x;
          f.y = at.y;
          grid.current?.measureInWindow((x, y, width, height) => {
            finger.current.box = { x, y, width, height };
          });
          f.timer = setTimeout(() => {
            const now = finger.current;
            now.timer = null;
            if (!dayAt(now.x, now.y)) return;
            now.sliding = true;
            now.slid = true;
            now.last = null;
            // On a phone the page is told to hold still. In a browser the grid does that itself, below.
            if (Platform.OS !== 'web') latest.current.holdStill(true);
            slideTo(now.x, now.y, true);
          }, HOLD);
        },
        onTouchMove: (e: GestureResponderEvent) => {
          const f = finger.current;
          const at = fingerAt(e);
          if (f.sliding) return slideTo(at.x, at.y, false);
          // Moving before the hold is up is sliding the page, so there is no hold.
          if (f.timer && Math.hypot(at.x - f.x, at.y - f.y) > STRAY) {
            clearTimeout(f.timer);
            f.timer = null;
          }
        },
        onTouchEnd: lift,
        onTouchCancel: lift,
      }
    : null;
  // On a phone, once the finger is sliding over the days the grid takes the touch for itself, so
  // the day under it is not also pressed and the page cannot take the touch back.
  const taking =
    onDrag && Platform.OS !== 'web'
      ? {
          onMoveShouldSetResponderCapture: () => finger.current.sliding,
          onResponderTerminationRequest: () => false,
          // Saying yes here keeps Android from handing the touch to the page.
          onResponderGrant: () => true,
        }
      : null;
  // In a browser a finger that moves slides the page unless the page is told not to, move by move.
  const holds = Platform.OS === 'web' && Boolean(onDrag);
  useEffect(() => {
    if (!holds) return;
    const element = grid.current as unknown as HTMLElement | null;
    if (!element?.addEventListener) return;
    const stay = (event: Event) => {
      if (finger.current.sliding && event.cancelable) event.preventDefault();
    };
    element.addEventListener('touchmove', stay, { passive: false });
    element.addEventListener('contextmenu', stay);
    return () => {
      element.removeEventListener('touchmove', stay);
      element.removeEventListener('contextmenu', stay);
    };
  }, [holds]);
  useEffect(
    () => () => {
      const f = finger.current;
      if (f.timer) clearTimeout(f.timer);
      if (f.sliding && Platform.OS !== 'web') latest.current.holdStill(false);
    },
    [],
  );

  return (
    <View style={[{ gap: 10 }, onDrag ? NOT_SELECTABLE : null]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {atEarliestMonth ? <View style={{ width: 44, height: 44 }} /> : <Chip label="‹" accessibilityLabel="Previous month" onPress={() => onTurn(-1)} />}
        <T size={18} weight="black">
          {monthLabel(month)}
        </T>
        <Chip label="›" accessibilityLabel="Next month" onPress={() => onTurn(1)} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {WEEKDAY_LETTERS.map((letter, i) =>
          onWeekday ? (
            // A letter that can be tapped is in the colour of a link, and takes a finger's width of the column under it.
            <Pressable
              key={WEEKDAY_NAMES[i]}
              accessibilityRole="button"
              accessibilityLabel={`Every ${WEEKDAY_NAMES[i]} in ${monthLabel(month)}`}
              onPress={() => onWeekday(i)}
              hitSlop={{ top: 8, bottom: 4 }}
              style={({ pressed }) => ({ flex: 1, height: 32, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
              <T size={13} weight="black" color={colors.link}>
                {letter}
              </T>
            </Pressable>
          ) : (
            <View key={WEEKDAY_NAMES[i]} style={{ flex: 1, alignItems: 'center' }}>
              <T size={12} weight="extra" color={colors.textMuted}>
                {letter}
              </T>
            </View>
          ),
        )}
      </View>
      <View ref={grid} {...touches} {...taking} style={{ gap: WEEK_GAP }}>
        {weeks.map((week, w) => (
          <View key={w} style={{ flexDirection: 'row' }}>
            {week.map((day, d) => {
              if (!day) return <View key={d} style={{ flex: 1 }} />;
              const key = dayKey(day);
              const { plans = 0, done = 0 } = marks?.(key) ?? {};
              const isPicked = key === pickedKey || key === untilKey;
              // A day between the first and the last of a stretch. Day keys sort like dates.
              const between = pickedKey !== null && untilKey !== null && key > pickedKey && key < untilKey;
              const isToday = key === todayKey;
              // Day keys sort like dates, so comparing them compares the days.
              const tooEarly = earliestKey !== null && key < earliestKey;
              const faint = tooEarly || (faintKey !== null && key < faintKey);
              const who = free && !tooEarly ? (free(key) ?? { free: 0, of: 0 }) : null;
              const says = [
                longDayLabel(day),
                isToday ? 'today' : null,
                untilKey && key === pickedKey ? 'first day' : untilKey && key === untilKey ? 'last day' : between ? 'one of the days' : null,
                plans ? (plans === 1 ? '1 plan' : `${plans} plans`) : null,
                done ? `${done} done` : null,
                who && who.of > 0 ? freeLine(who.free, who.of) : null,
                who?.mine ? (who.mineSays ?? 'you are free') : null,
              ].filter(Boolean);
              const press = () => {
                // A mouse that went down here, or a finger that rested here, has already been handled as the start of a drag.
                if (byMouse.current || finger.current.slid) return;
                onPick(day);
              };
              const mouse =
                drags && onDrag && !tooEarly
                  ? {
                      onPointerDown: (e: { nativeEvent: { pointerType?: string; button?: number } }) => {
                        if (e.nativeEvent.pointerType !== 'mouse' || e.nativeEvent.button !== 0) return;
                        dragging.current = true;
                        byMouse.current = true;
                        onDrag(day, true);
                      },
                      onPointerEnter: (e: { nativeEvent: { pointerType?: string } }) => {
                        if (dragging.current && e.nativeEvent.pointerType === 'mouse') onDrag(day, false);
                      },
                    }
                  : null;
              return (
                <Pressable
                  key={d}
                  accessibilityRole="button"
                  accessibilityLabel={says.join(', ')}
                  accessibilityState={{ selected: isPicked || Boolean(who?.mine), disabled: tooEarly }}
                  disabled={tooEarly}
                  onPress={press}
                  {...mouse}
                  style={{ flex: 1, alignItems: 'center', paddingVertical: 2 }}>
                  {free ? (
                    <FreeDay
                      date={day.getDate()}
                      who={who}
                      ring={isPicked || who?.mine === 'now' ? 'whole' : who?.mine === 'other' ? 'dashed' : null}
                      chosen={isPicked}
                      isToday={isToday}
                      tooEarly={faint}
                      plans={plans}
                      done={done}
                    />
                  ) : (
                    <View
                      style={{
                        width: 40,
                        height: 44,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: 2,
                        borderWidth: 2,
                        borderColor: isPicked ? colors.accent : 'transparent',
                        backgroundColor: isPicked || between ? colors.selected : isToday ? colors.today : 'transparent',
                      }}>
                      <T size={15} weight={isToday || isPicked ? 'black' : 'bold'} color={faint && !isPicked ? colors.textDisabled : colors.text}>
                        {day.getDate()}
                      </T>
                      <View style={{ flexDirection: 'row', gap: 3, height: 6 }}>
                        {plans ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.button }} /> : null}
                        {done ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.good }} /> : null}
                      </View>
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>
    </View>
  );
}

/**
 * A day on a grid that shows who is free. The shade is the button colour laid over the card,
 * more of it the more of the group is free (see `shadeOf`). A ring goes round a day that is
 * picked, or that the person looking has marked as free, with a sliver of the card between the
 * ring and the shade so the ring shows on every shade. The ring is whole or dashed, as the page
 * asks (see `DayFree`). Under the number: how
 * many are free, or the dots for plans on a day that has them.
 */
function FreeDay({
  date,
  who,
  ring,
  chosen,
  isToday,
  tooEarly,
  plans,
  done,
}: {
  date: number;
  who: DayFree | null;
  ring: 'whole' | 'dashed' | null;
  /** The day that is picked: its ring is in the colour of the words, to tell it from a day that is only the person's own. */
  chosen: boolean;
  isToday: boolean;
  tooEarly: boolean;
  plans: number;
  done: number;
}) {
  const { colors } = useTheme();
  const shade = shadeOf(who?.free ?? 0, who?.of ?? 0);
  const ink = tooEarly ? colors.textDisabled : shade.full ? colors.onButton : colors.text;
  return (
    <View style={{ width: 40, height: 44, borderRadius: 14, borderWidth: 2, borderStyle: ring === 'dashed' ? 'dashed' : 'solid', borderColor: chosen ? colors.text : ring ? colors.accent : 'transparent', padding: 2 }}>
      <View style={{ flex: 1, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
        {shade.opacity > 0 ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.button, opacity: shade.opacity }} /> : null}
        <T size={15} weight={isToday || ring ? 'black' : 'bold'} color={ink} style={{ lineHeight: 18, textDecorationLine: isToday ? 'underline' : 'none' }}>
          {date}
        </T>
        {plans || done ? (
          <View style={{ flexDirection: 'row', gap: 3, height: 12, alignItems: 'center' }}>
            {plans ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: shade.full ? colors.onButton : colors.button }} /> : null}
            {done ? <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: shade.full ? colors.onButton : colors.good }} /> : null}
          </View>
        ) : (
          <T size={10} weight="extra" color={ink} style={{ lineHeight: 12 }}>
            {who && who.free > 0 ? who.free : ' '}
          </T>
        )}
      </View>
    </View>
  );
}

/**
 * What the shades on a grid that shows who is free mean: a few squares from "nobody" to
 * "everyone", and the rings for the person's own days when they have any to mark.
 */
export function FreeLegend({
  of,
  mine,
  other,
}: {
  /** How many people are in the group. */
  of: number;
  /** Whether the ring for "your days" is explained too, and in what words. */
  mine?: string | boolean;
  /** Whether the dashed ring is explained as well, and in what words. */
  other?: string | false;
}) {
  const { colors } = useTheme();
  // One square for each number of people in a small group, and five steps for a bigger one.
  const squares = Math.min(Math.max(of, 1), 4);
  const steps = Array.from({ length: squares + 1 }, (_, n) => shadeOf(n, squares).opacity);
  const yours = typeof mine === 'string' ? mine : 'Your days';
  return (
    <View
      accessible
      accessibilityLabel={`The darker a day, the more people are free.${mine ? ` A ring: ${yours}.` : ''}${other ? ` A dashed ring: ${other}.` : ''}`}
      style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', columnGap: 14, rowGap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <T size={12} color={colors.textMuted}>
          Nobody
        </T>
        <View style={{ flexDirection: 'row', gap: 2 }}>
          {steps.map((opacity) => (
            <View key={opacity} style={{ width: 16, height: 16, borderRadius: 5, borderWidth: 1, borderColor: colors.line, overflow: 'hidden' }}>
              <View style={{ flex: 1, backgroundColor: colors.button, opacity }} />
            </View>
          ))}
        </View>
        <T size={12} color={colors.textMuted}>
          Everyone
        </T>
      </View>
      {mine ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 16, height: 16, borderRadius: 5, borderWidth: 2, borderColor: colors.accent }} />
          <T size={12} color={colors.textMuted}>
            {yours}
          </T>
        </View>
      ) : null}
      {other ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <View style={{ width: 16, height: 16, borderRadius: 5, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.accent }} />
          <T size={12} color={colors.textMuted}>
            {other}
          </T>
        </View>
      ) : null}
    </View>
  );
}
