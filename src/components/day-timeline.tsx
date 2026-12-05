import { useContext, useRef, useState } from 'react';
import { Platform, Pressable, View, type GestureResponderEvent } from 'react-native';

import { dayKey, longDayLabel, WEEKDAY_LETTERS, weekLabel } from '@/lib/calendar';
import { addBlock, clockLabel, DAY, freeLine, hoursLabel, resizeBlock, sameHours, shadeOf, tidyBlocks, type Busy, type Hours } from '@/lib/free-days';
import { useTheme } from '@/lib/theme';

import { Chip, HoldStillContext, T } from './ui';

// How tall an hour is drawn, and so how far a finger moves for a minute.
const HOUR = 36;
const PER_MINUTE = HOUR / 60;
/** The first hour on show until the earlier ones are asked for: 7 AM. Few plans start before it. */
export const FIRST_SHOWN = 7 * 60;
// How wide the times down the side are, and the strip for when the others are free.
const LABELS = 48;
const OTHERS = 40;
// How far above and below an end of a block a finger can take hold of it, and how wide the hold is.
const REACH = 22;
const GRIP = 76;
const KNOB = 18;

// On a phone's browser, a drag that starts on an end of a block moves that end and not the page.
const GRIPPED = Platform.OS === 'web' ? ({ touchAction: 'none', cursor: 'ns-resize', userSelect: 'none' } as object) : null;

/** What the week strip shows for a day: how many are free, out of how many, and when the person looking is. */
export type StripDay = { free: number; of: number; mine?: string };

/**
 * One week as a row of days to choose between, with arrows to the weeks either side. Each day is
 * shaded by how many of the group are free on it, the way the month calendar is, and has a dot
 * under it when the person looking has said they are free then.
 */
export function WeekStrip({
  week,
  picked,
  today,
  onPick,
  onTurn,
  info,
}: {
  /** The seven days on show (see `weekOf`). */
  week: Date[];
  picked: Date;
  today: Date;
  onPick: (day: Date) => void;
  /** Go back (-1) or on (1) a week. */
  onTurn: (by: number) => void;
  info: (key: string) => StripDay;
}) {
  const { colors } = useTheme();
  const todayKey = dayKey(today);
  const pickedKey = dayKey(picked);
  // There is nothing to say about a week that has wholly passed.
  const atFirstWeek = dayKey(week[0]) <= todayKey;
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        {atFirstWeek ? <View style={{ width: 44, height: 44 }} /> : <Chip label="‹" accessibilityLabel="Previous week" onPress={() => onTurn(-1)} />}
        <T size={16} weight="black">
          {weekLabel(week)}
        </T>
        <Chip label="›" accessibilityLabel="Next week" onPress={() => onTurn(1)} />
      </View>
      <View style={{ flexDirection: 'row' }}>
        {week.map((day, i) => {
          const key = dayKey(day);
          const passed = key < todayKey;
          const on = key === pickedKey;
          const { free, of, mine } = passed ? { free: 0, of: 0, mine: undefined } : info(key);
          const shade = shadeOf(free, of);
          const ink = passed ? colors.textDisabled : shade.full ? colors.onButton : colors.text;
          const says = [longDayLabel(day), key === todayKey ? 'today' : null, of > 0 ? freeLine(free, of) : null, mine ? `you are free ${mine}` : null].filter(Boolean);
          return (
            <Pressable
              key={key}
              accessibilityRole="button"
              accessibilityLabel={says.join(', ')}
              accessibilityState={{ selected: on, disabled: passed }}
              disabled={passed}
              onPress={() => onPick(day)}
              style={{ flex: 1, alignItems: 'center', gap: 3 }}>
              <T size={12} weight="extra" color={on ? colors.accentText : colors.textMuted}>
                {WEEKDAY_LETTERS[i]}
              </T>
              <View style={{ width: 40, height: 44, borderRadius: 14, borderWidth: 2, borderColor: on ? colors.accent : 'transparent', padding: 2 }}>
                <View style={{ flex: 1, borderRadius: 9, overflow: 'hidden', alignItems: 'center', justifyContent: 'center' }}>
                  {shade.opacity > 0 ? <View pointerEvents="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.button, opacity: shade.opacity }} /> : null}
                  <T size={15} weight={on || key === todayKey ? 'black' : 'bold'} color={ink} style={{ lineHeight: 18, textDecorationLine: key === todayKey ? 'underline' : 'none' }}>
                    {day.getDate()}
                  </T>
                  <T size={10} weight="extra" color={ink} style={{ lineHeight: 12 }}>
                    {free > 0 ? free : ' '}
                  </T>
                </View>
              </View>
              {/* The dot: this person has said they are free that day. */}
              <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: mine ? colors.accent : 'transparent' }} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/**
 * One day drawn top to bottom, hour by hour, for saying when in it someone is free.
 *
 * A tap on an hour adds a block of two hours there. Each block has a handle at its top and at
 * its bottom: drag one to make the block start or end at another time, in half hours. A tap on a
 * block itself goes to `onOpen`, for the page to offer buttons that do the same and a way to
 * remove it. Blocks cannot overlap: an end stops at the block beside it, and two that touch
 * become one when the finger lifts.
 *
 * Only a finger put down on a handle moves a block. Anywhere else a finger slides the page as
 * usual, so a day taller than the screen can still be read through.
 *
 * Beside the blocks is a narrow strip for the rest of the group: shaded where others are free,
 * deeper the more of them, with how many. Reading across from a block shows who it suits.
 */
export function DayTimeline({
  blocks,
  onChange,
  onOpen,
  others,
  of,
  locked,
}: {
  /** When the person is free this day, in order (see `tidyBlocks`). */
  blocks: Hours[];
  onChange: (blocks: Hours[]) => void;
  /** A block was tapped: its place in `blocks`. */
  onOpen: (index: number) => void;
  /** When the others are free this day (see `hoursOfDay`), and how many others there are. With nobody else, the strip is left out. */
  others: Busy[];
  of: number;
  /** Free all day: the whole day is drawn filled, and nothing on it can be changed. */
  locked?: boolean;
}) {
  const { colors } = useTheme();
  const holdStill = useContext(HoldStillContext);
  // Whether midnight to 7 AM is on show. It is from the start when the person is free in it.
  const [early, setEarly] = useState(() => !locked && blocks.some((b) => b.from < FIRST_SHOWN));
  // The blocks as they stand while a handle is being dragged. The page hears when the finger lifts.
  const [live, setLive] = useState<Hours[] | null>(null);
  const drag = useRef<{ index: number; end: 'from' | 'to'; y: number; minutes: number; base: Hours[]; last: Hours[] } | null>(null);

  const start = early ? 0 : FIRST_SHOWN;
  const shown = locked ? [{ from: 0, to: DAY }] : (live ?? blocks);
  const hours = Array.from({ length: (DAY - start) / 60 }, (_, i) => start / 60 + i);
  const height = hours.length * HOUR;
  // How far down a time is drawn. A time before the first hour on show is drawn at the top.
  const down = (minutes: number) => (Math.max(minutes, start) - start) * PER_MINUTE;

  const finish = () => {
    const was = drag.current;
    drag.current = null;
    if (Platform.OS !== 'web') holdStill(false);
    setLive(null);
    // A handle that was touched and let go without moving has changed nothing.
    if (was && was.last !== was.base) onChange(tidyBlocks(was.last));
  };
  const grip = (index: number, end: 'from' | 'to') => ({
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event: GestureResponderEvent) => {
      drag.current = { index, end, y: event.nativeEvent.pageY, minutes: shown[index][end], base: shown, last: shown };
      setLive(shown);
      // In the phone apps the page is asked to hold still. In a browser the handle says so itself.
      if (Platform.OS !== 'web') holdStill(true);
      // Saying yes here keeps Android from handing the drag to the page.
      return true;
    },
    onResponderMove: (event: GestureResponderEvent) => {
      const now = drag.current;
      if (!now) return;
      const next = resizeBlock(now.base, now.index, now.end, now.minutes + (event.nativeEvent.pageY - now.y) / PER_MINUTE, start);
      if (sameHours(next[now.index], now.last[now.index])) return;
      now.last = next;
      setLive(next);
    },
    onResponderRelease: finish,
    onResponderTerminate: finish,
  });
  // A tap on an hour that a block already runs into adds from where that block ends.
  const add = (hour: number) => {
    const at = hour * 60;
    const next = addBlock(blocks, blocks.find((b) => at >= b.from && at < b.to)?.to ?? at);
    if (next) onChange(next);
  };

  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
        <View style={{ width: LABELS }} />
        <T size={12} weight="extra" color={colors.textMuted} style={{ flex: 1 }}>
          You
        </T>
        {of > 0 ? (
          <T size={12} weight="extra" color={colors.textMuted} center style={{ width: OTHERS + 6 }}>
            Others
          </T>
        ) : null}
      </View>
      {early || locked ? null : (
        <Pressable accessibilityRole="button" onPress={() => setEarly(true)} style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', marginLeft: LABELS, opacity: pressed ? 0.6 : 1 })}>
          <T size={13} weight="extra" color={colors.link}>
            Show the hours before {clockLabel(FIRST_SHOWN)}
          </T>
        </Pressable>
      )}
      <View style={{ flexDirection: 'row', height, marginTop: 6, marginBottom: 8 }}>
        {/* The times down the side, each level with the line its hour starts at. */}
        <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: LABELS }}>
          {[...hours, 24].map((hour) => (
            <T key={hour} size={11} color={colors.textMuted} style={{ position: 'absolute', right: 8, top: down(hour * 60) - 8, lineHeight: 16 }}>
              {hour % 24 === 0 ? '12 AM' : clockLabel(hour * 60)}
            </T>
          ))}
        </View>

        <View style={{ flex: 1 }}>
          {hours.map((hour) => (
            <Pressable
              key={hour}
              accessibilityRole="button"
              accessibilityLabel={`Add a time at ${hour === 0 ? '12 AM' : clockLabel(hour * 60)}`}
              disabled={locked}
              onPress={() => add(hour)}
              style={({ pressed }) => ({ height: HOUR, borderTopWidth: 1, borderColor: colors.line, backgroundColor: pressed ? colors.background : 'transparent' })}
            />
          ))}
          <View pointerEvents="none" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 1, backgroundColor: colors.line }} />

          {shown.map((block, i) => {
            if (block.to <= start) return null;
            const tall = (block.to - Math.max(block.from, start)) * PER_MINUTE;
            const inside = Math.min(REACH, tall / 2);
            const knob = { width: KNOB, height: KNOB, borderRadius: KNOB / 2, borderWidth: 3, borderColor: colors.accent, backgroundColor: colors.card };
            return (
              <View key={i} pointerEvents="box-none" style={{ position: 'absolute', left: 4, right: 4, top: down(block.from), height: tall }}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={locked ? 'Free all day' : `Free ${hoursLabel(block)}. Change or remove`}
                  disabled={locked}
                  onPress={() => onOpen(i)}
                  style={({ pressed }) => ({
                    flex: 1,
                    borderRadius: 12,
                    borderWidth: 2,
                    borderColor: colors.accent,
                    backgroundColor: colors.selected,
                    paddingHorizontal: 10,
                    paddingTop: tall >= 48 ? 8 : 0,
                    justifyContent: tall >= 48 ? 'flex-start' : 'center',
                    opacity: pressed ? 0.8 : 1,
                  })}>
                  <T size={13} weight="extra" lines={1}>
                    {locked ? 'All day' : hoursLabel(block)}
                  </T>
                </Pressable>
                {locked ? null : (
                  <>
                    {/* A screen reader is given the block itself, whose buttons do what these handles do. */}
                    <View
                      {...grip(i, 'from')}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      testID="block-start"
                      style={[{ position: 'absolute', left: '50%', marginLeft: -GRIP / 2, width: GRIP, top: -REACH, height: REACH + inside, alignItems: 'center' }, GRIPPED]}>
                      <View pointerEvents="none" style={[knob, { marginTop: REACH - KNOB / 2 }]} />
                    </View>
                    <View
                      {...grip(i, 'to')}
                      accessibilityElementsHidden
                      importantForAccessibility="no-hide-descendants"
                      testID="block-end"
                      style={[{ position: 'absolute', left: '50%', marginLeft: -GRIP / 2, width: GRIP, top: tall - inside, height: inside + REACH, alignItems: 'center' }, GRIPPED]}>
                      <View pointerEvents="none" style={[knob, { marginTop: inside - KNOB / 2 }]} />
                    </View>
                  </>
                )}
              </View>
            );
          })}
        </View>

        {of > 0 ? (
          <View
            accessible
            accessibilityLabel={others.length > 0 ? `When the others are free. ${others.map((s) => `${hoursLabel(s)}: ${s.free}`).join('. ')}` : 'None of the others has said they are free this day'}
            style={{ width: OTHERS, marginLeft: 6, borderRadius: 8, backgroundColor: colors.background, overflow: 'hidden' }}>
            {others.map((stretch) => {
              if (stretch.to <= start) return null;
              const tall = (stretch.to - Math.max(stretch.from, start)) * PER_MINUTE;
              const shade = shadeOf(stretch.free, of);
              return (
                <View key={stretch.from} style={{ position: 'absolute', left: 0, right: 0, top: down(stretch.from), height: tall, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.button, opacity: shade.opacity }} />
                  {tall >= 18 ? (
                    <T size={12} weight="extra" color={shade.full ? colors.onButton : colors.text}>
                      {stretch.free}
                    </T>
                  ) : null}
                </View>
              );
            })}
          </View>
        ) : null}
      </View>
    </View>
  );
}
