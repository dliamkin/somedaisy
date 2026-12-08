import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, Pressable, Switch, View } from 'react-native';

import { AvatarStack } from '@/components/avatar-stack';
import { DayTimeline, WeekStrip } from '@/components/day-timeline';
import { Dialog } from '@/components/dialog';
import { FreeLegend, MonthGrid } from '@/components/month-grid';
import { Sheet } from '@/components/sheet';
import { HoursStrip, TimeEnd } from '@/components/time-range';
import { Button, Card, ErrorNote, Loading, Screen, Segmented, ShowMore, T, TopBar } from '@/components/ui';
import { dayKey, longDayLabel, monthOf, shiftMonth, weekOf, type Month } from '@/lib/calendar';
import { fetchGroup, type GroupData } from '@/lib/data';
import {
  ALL_DAY,
  answeredBy,
  answeredLine,
  bestDays,
  blocksLabel,
  blocksOn,
  clockLabel,
  DAY,
  dayOf,
  freeLine,
  hoursLabel,
  hoursOfDay,
  isAllDay,
  markedFor,
  monthToOpen,
  resizeBlock,
  sameHours,
  sameTimes,
  saveFreeDays,
  SHORTEST,
  STEP,
  stopAsking,
  tidyBlocks,
  tidyTimes,
  timeToStart,
  togetherByDay,
  waitingOn,
  weekdayKeys,
  withBlocks,
  withMine,
  type FreeTime,
  type Hours,
} from '@/lib/free-days';
import { gather, listenToGroup } from '@/lib/live';
import { dayLabel, formatPlan, formatSpan } from '@/lib/plans';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

// Whether a mouse is what points. It drags across the days at once, where a finger has to rest on a day first.
const MOUSE = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: fine)').matches;
// How many of the best days are listed before "Show more".
const BEST_AT_ONCE = 3;

/** The same words with a small first letter, to follow other words: "All day" after "you are free". */
const small = (words: string) => words.charAt(0).toLowerCase() + words.slice(1);

/**
 * Find a day that suits everyone, for one idea.
 *
 * "My times" is where each person says when they are free, a day at a time: a strip of the week
 * to choose the day, and under it that day drawn hour by hour. A tap on an hour adds a block of
 * time, a drag on a block's top or bottom changes when it starts or ends, and a day can have as
 * many blocks as it needs, or be free all day with one switch. "Copy to other days" puts one
 * day's times on as many other days as are chosen on a calendar.
 *
 * "Everyone" is the picture of what the group said: a month in which each day is shaded by how
 * many people are free together on it, deepest when everyone is, and the days that suit the most
 * people, each with the hours they share and a button that goes on to pick a time.
 *
 * The first person to save their times is the one asking, and the rest of the group is sent a
 * notification that opens this page. The asking ends when the idea gets a date, or when anyone
 * taps "Stop asking". The rules are in `src/lib/free-days.ts`, and what the database does is in
 * supabase/updates/032-find-a-day.sql.
 */
export default function FindADay() {
  const { colors } = useTheme();
  const { id, idea: ideaId } = useLocalSearchParams<{ id: string; idea?: string }>();
  const { userId } = useSession();
  const [now, setNow] = useState(() => new Date());
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  // When this person is free, as it stands on the screen. It is saved by the button.
  const [times, setTimes] = useState<FreeTime[]>([]);
  const [tab, setTab] = useState<'mine' | 'everyone'>('mine');
  // The day whose hours are on show under the strip of the week.
  const [day, setDay] = useState(() => new Date());
  // The block that was tapped, by its place among the day's blocks, while its panel is open.
  const [editing, setEditing] = useState<number | null>(null);
  // The days chosen to copy the day's times to, while the page that chooses them is open.
  const [copyTo, setCopyTo] = useState<string[] | null>(null);
  const [copyMonth, setCopyMonth] = useState<Month>(() => monthOf(new Date()));
  // On "Everyone": the month on show, and the day that was tapped for a closer look.
  const [month, setMonth] = useState<Month>(() => monthOf(new Date()));
  const [looking, setLooking] = useState<string | null>(null);
  const [showing, setShowing] = useState(BEST_AT_ONCE);
  const [busy, setBusy] = useState(false);
  // What the button just did, to say so on the page.
  const [said, setSaid] = useState<'asked' | 'saved' | null>(null);
  // The asking came to an end while this page was open: a day was picked, or someone stopped it.
  const [ended, setEnded] = useState<'picked' | 'stopped' | null>(null);
  // "Stop asking" was tapped, and the app is asking to be sure.
  const [stopping, setStopping] = useState(false);
  const [stopBusy, setStopBusy] = useState(false);

  // For `load` to read without being rebuilt: who is signed in, whether the times on the screen
  // have been changed since they were last read or saved, and whether the page has been shown yet.
  const userRef = useRef(userId);
  useEffect(() => {
    userRef.current = userId;
  }, [userId]);
  const touched = useRef(false);
  const opened = useRef(false);
  const wasAsking = useRef(false);
  const tellRef = useRef<() => void>(() => {});
  // The times and the days being copied to as they are right now, for a drag that changes them faster than the screen is redrawn.
  const timesRef = useRef<FreeTime[]>([]);
  const copyRef = useRef<string[]>([]);
  // Whether the drag under way is choosing days or letting them go: whichever its first day needed.
  const choosing = useRef(true);

  const put = useCallback((next: FreeTime[]) => {
    timesRef.current = next;
    setTimes(next);
  }, []);

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const g = await fetchGroup(id);
      const today = new Date();
      const me = userRef.current;
      const idea = g?.ideas.find((i) => i.id === ideaId) ?? null;
      const asking = Boolean(g?.asks?.some((a) => a.idea_id === ideaId));
      const answers = (g?.freeDays ?? []).filter((a) => a.idea_id === ideaId);
      const answer = answers.find((a) => a.user_id === me);
      const mine = tidyTimes(answer?.times ?? [], dayKey(today));
      // Someone else's times arriving must not wipe what this person is in the middle of marking.
      if (!touched.current) put(mine);
      if (!opened.current && g) {
        opened.current = true;
        setMonth(monthToOpen(togetherByDay(answers, g.members), today));
        // Someone who has answered comes back to see how it stands. Anyone else comes to answer.
        if (answer) setTab('everyone');
        setDay(dayOf(mine[0]?.day) ?? today);
      }
      if (wasAsking.current && !asking) setEnded(idea?.planned_for ? 'picked' : 'stopped');
      wasAsking.current = asking;
      setGroup(g);
      setNow(today);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the group.');
      setGroup((current) => current ?? null);
    }
  }, [id, ideaId, put]);

  // Other people's times show up as they save them: the database says "something changed" on the
  // group's channel (updates 016 and 032), and the group is read again.
  useEffect(() => {
    if (!supabase || !id) return;
    const reload = gather(() => void load());
    const live = listenToGroup(supabase, id, reload.ask);
    tellRef.current = live.tell;
    return () => {
      tellRef.current = () => {};
      reload.cancel();
      live.stop();
    };
  }, [id, load]);

  // And whenever the page comes into view, every 20 seconds while it is, and when the person
  // comes back to the app, for when that signal does not get through.
  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => void load(), 20000);
      const back = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => {
        clearInterval(timer);
        back.remove();
      };
    }, [load]),
  );

  // The page that chooses days to copy to is drawn over this one. A phone's back button, and the
  // Escape key, shut it and leave this page where it was.
  const copying = copyTo !== null;
  useEffect(() => {
    if (!copying) return;
    const shut = () => setCopyTo(null);
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      shut();
      return true;
    });
    if (Platform.OS !== 'web' || typeof document === 'undefined') return () => back.remove();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') shut();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      back.remove();
      document.removeEventListener('keydown', onKey);
    };
  }, [copying]);

  const toGroup = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));

  if (group === undefined) return <Loading />;
  const idea = group?.ideas.find((i) => i.id === ideaId) ?? null;
  if (!group || !idea || !userId || group.asks === null) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={toGroup} />}>
        <TopBar title="Find a day" backTo={`/group/${id}`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          {group && idea && group.asks === null ? 'Finding a day is not available yet. Try again later.' : 'That idea is no longer in the group.'}
        </T>
      </Screen>
    );
  }

  const today = dayKey(now);
  const ask = group.asks.find((a) => a.idea_id === idea.id) ?? null;
  const saved = group.freeDays.filter((a) => a.idea_id === idea.id);
  const mine = saved.find((a) => a.user_id === userId) ?? null;
  const changed = !sameTimes(times, tidyTimes(mine?.times ?? [], today));
  // The shades count this person's times as they stand on the screen, saved or not, so the
  // calendar answers each change.
  const shown = withMine(saved, idea.id, userId, times);
  const together = togetherByDay(shown, group.members);
  const best = ask ? bestDays(together, today, showing) : [];
  const goodDays = ask ? Object.keys(together).filter((key) => key >= today).length : 0;
  const answered = answeredBy(saved, group.members);
  const waiting = waitingOn(saved, group.members);
  const alone = group.members.length < 2;
  const marked = markedFor(times, now);
  const nameOf = (uid: string | null) => (uid === userId ? 'You' : (group.members.find((m) => m.user_id === uid)?.name ?? 'Someone'));
  const notFree = (free: string[]) => {
    const cannot = group.members.filter((m) => !free.includes(m.user_id));
    return cannot.length > 0 && cannot.length <= 3 ? `. Not ${cannot.map((m) => (m.user_id === userId ? 'you' : m.name)).join(', ')}` : '';
  };
  // "Tomorrow, Saturday 12 December", or the long name alone for a day further off.
  const nameOfDay = (d: Date) => {
    const near = dayLabel(d, now);
    return near === 'Today' || near === 'Tomorrow' ? `${near}, ${longDayLabel(d)}` : longDayLabel(d);
  };

  // The day on show, which is never one that has passed, and when this person is free on it.
  const onDay = dayKey(day) < today ? now : day;
  const key = dayKey(onDay);
  const blocks = blocksOn(times, key);
  const allDay = isAllDay(blocks);
  // When the rest of the group is free that day, for the strip beside the blocks.
  const others = group.members.filter((m) => m.user_id !== userId);
  const othersFree = ask ? hoursOfDay(saved.filter((a) => a.user_id !== userId), others, key) : [];

  const change = (next: FreeTime[]) => {
    touched.current = true;
    setSaid(null);
    put(next);
  };
  const setBlocks = (next: Hours[]) => change(withBlocks(timesRef.current, [key], next));
  // Back or on a week, to the same day of it. Never to a day that has passed.
  const turnWeek = (by: number) => {
    const to = new Date(onDay.getFullYear(), onDay.getMonth(), onDay.getDate() + 7 * by);
    setEditing(null);
    setDay(dayKey(to) < today ? now : to);
  };
  const goTo = (d: Date) => {
    setEditing(null);
    setDay(d);
    setTab('mine');
  };

  // The panel for one block: each button moves an end half an hour, as far as the block beside it.
  const open = editing === null ? null : (blocks[editing] ?? null);
  const moveEnd = (end: 'from' | 'to', by: number) => {
    if (editing === null || !open) return;
    const next = resizeBlock(blocks, editing, end, open[end] + by);
    const moved = next[editing];
    const tidy = tidyBlocks(next);
    setBlocks(tidy);
    // Two blocks that now touch have become one, which may sit at another place in the list.
    setEditing(Math.max(0, tidy.findIndex((b) => b.from <= moved.from && b.to >= moved.to)));
  };
  const before = editing === null ? null : (blocks[editing - 1] ?? null);
  const after = editing === null ? null : (blocks[editing + 1] ?? null);

  // Copying the day's times to other days.
  const putCopy = (next: string[]) => {
    copyRef.current = next;
    setCopyTo(next);
  };
  const startCopy = () => {
    setEditing(null);
    setCopyMonth(monthOf(onDay));
    putCopy([]);
  };
  const withDays = (keys: string[], on: boolean) => {
    const rest = copyRef.current.filter((k) => !keys.includes(k));
    // The day being copied from is not one to copy to.
    return on ? [...rest, ...keys.filter((k) => k !== key)].sort() : rest;
  };
  const toggleCopy = (d: Date) => putCopy(withDays([dayKey(d)], !copyRef.current.includes(dayKey(d))));
  const columnCopy = (weekday: number) => {
    const keys = weekdayKeys(copyMonth, weekday, today).filter((k) => k !== key);
    if (keys.length > 0) putCopy(withDays(keys, !keys.every((k) => copyRef.current.includes(k))));
  };
  // A drag does to every day it passes what a tap would have done to its first.
  const dragCopy = (d: Date, first: boolean) => {
    const k = dayKey(d);
    if (first) choosing.current = !copyRef.current.includes(k);
    if (copyRef.current.includes(k) !== choosing.current) putCopy(withDays([k], choosing.current));
  };
  const copy = () => {
    change(withBlocks(timesRef.current, copyRef.current, blocks));
    setCopyTo(null);
  };

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const sending = tidyTimes(timesRef.current, today);
      await saveFreeDays(idea.id, sending);
      // What was saved is what is on the screen, unless more was changed while it was being saved.
      if (sameTimes(sending, tidyTimes(timesRef.current, today))) touched.current = false;
      setSaid(ask ? 'saved' : 'asked');
      await load();
      tellRef.current();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your times.');
    } finally {
      setBusy(false);
    }
  };

  const stop = async () => {
    if (stopBusy) return;
    setStopBusy(true);
    setError(null);
    try {
      await stopAsking(idea.id);
      // This person ended it, so there is nothing to tell them when the page hears of it.
      wasAsking.current = false;
      tellRef.current();
      toGroup();
    } catch (e) {
      setStopping(false);
      setStopBusy(false);
      setError(e instanceof Error ? e.message : 'Could not stop asking.');
    }
  };

  // On to the page that picks a time for a day, starting at a time the people who are free can
  // make. It takes this page's place, so going back from there leads to the group and not to a
  // calendar whose asking is over.
  const pick = (dayPicked: string, hours: Hours) => router.replace(`/group/${id}/plan?idea=${idea.id}&day=${dayPicked}&time=${timeToStart(hours)}` as never);

  if (ended) {
    return (
      <Screen footer={<Button label="Back to the group" onPress={toGroup} />}>
        <TopBar title="Find a day" backTo={`/group/${id}`} />
        <Card>
          <T size={17} weight="extra">
            {idea.title}
          </T>
          <T size={15} weight="medium">
            {ended === 'picked' && idea.planned_for ? `A day has been picked: ${formatPlan(idea.planned_for, now)}.` : 'Someone in the group stopped the asking, so there are no times to mark any more.'}
          </T>
        </Card>
      </Screen>
    );
  }

  const seen = looking ? dayOf(looking) : null;
  const seenTogether = looking ? (together[looking] ?? null) : null;

  return (
    <View style={{ flex: 1 }}>
      <Screen
        footer={
          <>
            <Button
              label={!ask ? 'Ask the group' : mine && !changed ? 'Your times are saved' : 'Save my times'}
              onPress={() => void save()}
              disabled={ask ? Boolean(mine) && !changed : alone}
              busy={busy}
            />
            {ask ? <Button label="Stop asking" kind="ghost" small onPress={() => setStopping(true)} disabled={busy} /> : null}
          </>
        }>
        <TopBar title="Find a day" subtitle={group.name} backTo={`/group/${id}`} />
        <Card>
          <T size={17} weight="extra">
            {idea.title}
          </T>
          <T size={14} weight="medium" color={colors.textMuted}>
            {ask
              ? `${nameOf(ask.asked_by)} asked when everyone is free. Say when you are, and see which day suits the most people.`
              : 'Say when you could do this, then ask the group. Everyone says when they are free, and you see which day suits the most people.'}
          </T>
          {idea.planned_for ? (
            <T size={14} color={colors.textMuted}>
              Currently planned for {formatSpan(idea.planned_for, idea.planned_until, now)}
            </T>
          ) : null}
        </Card>
        <ErrorNote message={error} />

        {/* Until the group has been asked there is nothing of anyone else's to look at. */}
        {ask ? (
          <Segmented
            label="What to look at"
            options={[
              { key: 'mine', label: 'My times' },
              { key: 'everyone', label: 'Everyone' },
            ]}
            value={tab}
            onChange={setTab}
          />
        ) : null}

        {said ? (
          <T size={14} weight="extra" color={colors.good}>
            {said === 'asked' ? 'Asked. Everyone else in the group gets a notification.' : 'Your times are saved.'}
          </T>
        ) : !ask && alone ? (
          <T size={14} weight="medium" color={colors.textMuted}>
            It is just you in this group so far, so there is nobody to ask yet. Invite someone first.
          </T>
        ) : ask && !mine && times.length === 0 ? (
          <T size={14} weight="medium" color={colors.textMuted}>
            Free on none of the days? Save without adding any times, so the others know you have looked.
          </T>
        ) : null}

        {tab === 'mine' || !ask ? (
          <>
            <View style={{ gap: 8 }}>
              <T size={16} weight="extra">
                When are you free?
              </T>
              <T size={13} color={colors.textMuted}>
                Choose a day, then tap an hour to add a time you are free. Drag the top or bottom of a block to change it.
              </T>
              <Card style={{ padding: 14 }}>
                <WeekStrip
                  week={weekOf(onDay)}
                  picked={onDay}
                  today={now}
                  onPick={(d) => {
                    setEditing(null);
                    setDay(d);
                  }}
                  onTurn={turnWeek}
                  info={(k) => {
                    const has = blocksOn(times, k);
                    // Until the group has been asked, there is nobody to count.
                    return { free: ask ? (together[k]?.free.length ?? 0) : 0, of: ask ? group.members.length : 0, mine: has.length > 0 ? small(blocksLabel(has)) : undefined };
                  }}
                />
              </Card>
              <Card style={{ padding: 14, gap: 10 }}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                    <T size={16} weight="extra">
                      {nameOfDay(onDay)}
                    </T>
                    <View accessibilityLiveRegion="polite">
                      <T size={13} weight="extra" color={blocks.length > 0 ? colors.accentText : colors.textMuted}>
                        {blocks.length > 0 ? blocksLabel(blocks) : 'No times yet'}
                      </T>
                    </View>
                  </View>
                  <T size={13} weight="extra" color={colors.textMuted}>
                    All day
                  </T>
                  <Switch
                    accessibilityLabel="Free all day"
                    value={allDay}
                    onValueChange={(on) => {
                      setEditing(null);
                      setBlocks(on ? [ALL_DAY] : []);
                    }}
                    trackColor={{ true: colors.button, false: colors.textDisabled }}
                    thumbColor={colors.white}
                  />
                </View>
                {/* A new day starts its own timeline, with the early hours shut unless that day uses them. */}
                <DayTimeline key={key} blocks={blocks} onChange={setBlocks} onOpen={setEditing} others={othersFree} of={ask ? others.length : 0} locked={allDay} />
                <Button label="Copy to other days" kind="outline" small onPress={startCopy} disabled={blocks.length === 0} />
              </Card>
            </View>

            {marked.length > 0 ? (
              <View style={{ gap: 8 }}>
                <T size={16} weight="extra">
                  What you have marked
                </T>
                <Card style={{ gap: 4, paddingVertical: 8 }}>
                  {/* Each line is a button that goes to its first day. */}
                  {marked.map((line) => (
                    <Pressable
                      key={line.first}
                      accessibilityRole="button"
                      accessibilityLabel={`${line.days.join(', ')}: ${blocksLabel(line.blocks)}. Show ${dayLabel(dayOf(line.first) ?? now, now)}`}
                      onPress={() => goTo(dayOf(line.first) ?? now)}
                      style={({ pressed }) => ({ paddingVertical: 6, gap: 1, opacity: pressed ? 0.7 : 1 })}>
                      <T size={15} weight="extra">
                        {line.days.join(', ')}
                      </T>
                      <T size={13} color={colors.textMuted}>
                        {blocksLabel(line.blocks)}
                      </T>
                    </Pressable>
                  ))}
                </Card>
                <Button label="Clear all my times" kind="ghost" small onPress={() => change([])} />
              </View>
            ) : null}
          </>
        ) : (
          <>
            <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
              <AvatarStack members={answered} size={30} most={5} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T size={15} weight="extra">
                  {answeredLine(answered.length, group.members.length)}
                </T>
                {waiting.length > 0 ? (
                  <T size={13} color={colors.textMuted}>
                    Waiting on {waiting.map((m) => (m.user_id === userId ? 'you' : m.name)).join(', ')}
                  </T>
                ) : null}
              </View>
            </Card>

            <View style={{ gap: 8 }}>
              <T size={16} weight="extra">
                Who is free when
              </T>
              <Card style={{ padding: 14, gap: 12 }}>
                <MonthGrid
                  month={month}
                  onTurn={(by) => setMonth(shiftMonth(month, by))}
                  picked={seen}
                  today={now}
                  onPick={(d) => setLooking(dayKey(d))}
                  earliest={now}
                  free={(k) => {
                    const has = blocksOn(times, k);
                    return { free: together[k]?.free.length ?? 0, of: group.members.length, mine: has.length > 0 ? 'now' : undefined, mineSays: has.length > 0 ? `you are free ${small(blocksLabel(has))}` : undefined };
                  }}
                />
                <FreeLegend of={group.members.length} mine />
              </Card>
              {seen && looking ? (
                <Card style={{ gap: 10 }}>
                  <View style={{ gap: 2 }}>
                    <T size={16} weight="extra">
                      {nameOfDay(seen)}
                    </T>
                    {seenTogether ? (
                      <>
                        <T size={14} weight="extra" color={colors.accentText}>
                          {hoursLabel(seenTogether)}
                        </T>
                        <T size={13} color={colors.textMuted}>
                          {freeLine(seenTogether.free.length, group.members.length)}
                          {notFree(seenTogether.free)}
                        </T>
                      </>
                    ) : (
                      <T size={13} color={colors.textMuted}>
                        Nobody has said they are free this day.
                      </T>
                    )}
                  </View>
                  {seenTogether ? <HoursStrip stretches={hoursOfDay(shown, group.members, looking)} of={group.members.length} /> : null}
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    {seenTogether ? <Button label="Pick this day" kind="outline" small style={{ flex: 1 }} onPress={() => pick(looking, seenTogether)} /> : null}
                    <Button label={blocksOn(times, looking).length > 0 ? 'Change my times' : 'Add my times'} kind="soft" small style={{ flex: 1 }} onPress={() => goTo(seen)} />
                  </View>
                </Card>
              ) : (
                <T size={13} color={colors.textMuted}>
                  The darker a day, the more people are free on it. Tap a day to see when.
                </T>
              )}
            </View>

            {best.length > 0 ? (
              <View style={{ gap: 8 }}>
                <T size={16} weight="extra">
                  {best.length === 1 ? 'The best day so far' : 'The best days so far'}
                </T>
                {best.map((good) => {
                  const through = hoursOfDay(shown, group.members, good.key);
                  // When everyone who is free is free all day, a strip of the day would be one flat colour.
                  const flat = through.length === 1 && sameHours(through[0], ALL_DAY);
                  return (
                    <Card key={good.key} style={{ gap: 10 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
                        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                          <T size={16} weight="extra">
                            {nameOfDay(dayOf(good.key) ?? now)}
                          </T>
                          <T size={14} weight="extra" color={colors.accentText}>
                            {hoursLabel(good)}
                          </T>
                          <T size={13} color={colors.textMuted}>
                            {freeLine(good.free.length, group.members.length)}
                            {notFree(good.free)}
                          </T>
                        </View>
                        <Button label="Pick this day" kind="outline" small onPress={() => pick(good.key, good)} />
                      </View>
                      {flat ? null : <HoursStrip stretches={through} of={group.members.length} />}
                    </Card>
                  );
                })}
                <ShowMore shown={best.length} total={goodDays} onMore={() => setShowing(showing + 5)} />
                <T size={13} color={colors.textMuted}>
                  Picking a day goes on to choosing a time. Once the date is saved, the asking is over.
                </T>
              </View>
            ) : null}
          </>
        )}
      </Screen>

      {/* Choosing the days to copy to: a page of its own, drawn over this one. */}
      {copyTo ? (
        <View testID="copy-days" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          <Screen
            footer={
              <>
                <Button label={copyTo.length === 0 ? 'Copy' : copyTo.length === 1 ? 'Copy to 1 day' : `Copy to ${copyTo.length} days`} onPress={copy} disabled={copyTo.length === 0} />
                <Button label="Cancel" kind="ghost" small onPress={() => setCopyTo(null)} />
              </>
            }>
            <TopBar title="Copy to other days" />
            <Card>
              <T size={16} weight="extra">
                {nameOfDay(onDay)}
              </T>
              <T size={14} weight="extra" color={colors.accentText}>
                {blocksLabel(blocks)}
              </T>
            </Card>
            <View style={{ gap: 8 }}>
              <T size={16} weight="extra">
                Which days are the same?
              </T>
              <T size={13} color={colors.textMuted}>
                Tap a day to choose it, and again to let it go. {MOUSE ? 'Hold the mouse button down and drag across days to take several.' : 'To take several, rest a finger on one and then slide across the others.'} Tap a
                letter for every one of that day this month.
              </T>
              <Card style={{ padding: 14, gap: 12 }}>
                <MonthGrid
                  month={copyMonth}
                  onTurn={(by) => setCopyMonth(shiftMonth(copyMonth, by))}
                  picked={null}
                  today={now}
                  onPick={toggleCopy}
                  earliest={now}
                  free={(k) => {
                    const chosen = copyTo.includes(k);
                    const has = blocksOn(times, k).length > 0;
                    return {
                      free: ask ? (together[k]?.free.length ?? 0) : 0,
                      of: ask ? group.members.length : 0,
                      mine: chosen ? 'now' : has ? 'other' : undefined,
                      mineSays: chosen ? 'chosen' : k === key ? 'the day being copied' : 'has times already',
                    };
                  }}
                  onWeekday={columnCopy}
                  onDrag={dragCopy}
                />
                <FreeLegend of={ask ? group.members.length : 0} mine="Chosen" other="Has times already" />
              </Card>
              <T size={13} color={colors.textMuted}>
                A day that has times already gets these in their place.
              </T>
            </View>
          </Screen>
        </View>
      ) : null}

      {open && editing !== null ? (
        <Sheet title={nameOfDay(onDay)} onClose={() => setEditing(null)}>
          <View style={{ paddingHorizontal: 4, gap: 12 }}>
            <View accessibilityLiveRegion="polite">
              <T size={22} weight="black">
                {hoursLabel(open)}
              </T>
            </View>
            <TimeEnd
              label="From"
              says="Start"
              time={clockLabel(open.from)}
              onEarlier={() => moveEnd('from', -STEP)}
              onLater={() => moveEnd('from', STEP)}
              canEarlier={open.from - STEP >= (before?.to ?? 0)}
              canLater={open.from + STEP <= open.to - SHORTEST}
            />
            <TimeEnd
              label="Until"
              says="End"
              time={clockLabel(open.to)}
              onEarlier={() => moveEnd('to', -STEP)}
              onLater={() => moveEnd('to', STEP)}
              canEarlier={open.to - STEP >= open.from + SHORTEST}
              canLater={open.to + STEP <= (after?.from ?? DAY)}
            />
            <Button label="Done" onPress={() => setEditing(null)} />
            <Button
              label="Remove this time"
              kind="ghost"
              small
              onPress={() => {
                setBlocks(blocks.filter((_, i) => i !== editing));
                setEditing(null);
              }}
            />
          </View>
        </Sheet>
      ) : null}

      {stopping ? (
        <Dialog title="Stop asking?" onClose={() => setStopping(false)} locked={stopBusy}>
          <T size={15} weight="medium">
            The times everyone marked for {idea.title} are cleared, for the whole group. The idea itself stays.
          </T>
          <Button label="Stop asking" kind="danger" onPress={() => void stop()} busy={stopBusy} />
          <Button label="Keep asking" kind="ghost" small onPress={() => setStopping(false)} disabled={stopBusy} />
        </Dialog>
      ) : null}
    </View>
  );
}
