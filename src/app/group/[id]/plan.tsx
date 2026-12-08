import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { ActionIcon } from '@/components/action-icons';
import { FreeLegend, MonthGrid } from '@/components/month-grid';
import { TimePicker } from '@/components/time-picker';
import { Button, Card, Chip, ErrorNote, Loading, Screen, Segmented, T, TopBar } from '@/components/ui';
import { DAILY_KINDS, dailyOf, TRIES, TRIES_MAX, TRIES_MIN, triesOf, type Daily } from '@/lib/board';
import { byDays, dayKey, longDayLabel, monthOf, shiftMonth, type Month } from '@/lib/calendar';
import { fetchGroup, markChanged, NO_RANGES, planIdea, type GroupData, type Idea } from '@/lib/data';
import { answeredBy, answeredLine, DAY, dayOf, freeLine, hoursLabel, togetherByDay } from '@/lib/free-days';
import {
  atTime,
  dayLabel,
  daysFromToday,
  formatPlan,
  formatSpan,
  furthestStart,
  lastDayOf,
  MAX_PLAN_DAYS,
  minutesLabel,
  minutesOf,
  planDays,
  plannedIdeas,
  slotFor,
  slotMinutes,
  spanLength,
  startsAnytime,
  thisSaturday,
  TIME_SLOTS,
  untilFor,
} from '@/lib/plans';
import { useTheme } from '@/lib/theme';

/** A few lengths that are one tap, once the first day is picked. Any other is the last day tapped on the calendar. */
const LENGTHS: { days: number; label: string }[] = [
  { days: 3, label: '3 days' },
  { days: 7, label: 'A week' },
  { days: 14, label: '2 weeks' },
];

/** Whether a plan is for one day or runs over several. */
const SPANS: { key: 'one' | 'several'; label: string }[] = [
  { key: 'one', label: 'One day' },
  { key: 'several', label: 'Several days' },
];

/**
 * Give an idea its date. A switch at the top says which kind of plan it is, and one calendar
 * under it takes the answer.
 *
 * "One day" is a single tap on the calendar: the day. "Several days" (a trip, a wedding, a
 * week-long challenge) is two taps on the same calendar, the first day and then the last, with
 * the two shown in boxes over it and a line that says which one the next tap sets. Tapping a box
 * goes back to that day. The time it starts is in a row under the calendar, which opens the
 * clock in place. A plan of several days can also start "Anytime" on its first day.
 *
 * A plan of several days can have started already, so its first day can be one that has gone,
 * as long as its last day is today or later. It can also be a daily challenge: a switch under
 * the dates, which shows the ways it can be scored once it is on.
 */
export default function PlanIdea() {
  const { colors } = useTheme();
  // `day` is a day to start on, such as "2026-12-12": the one picked on the page that finds a day to suit
  // everyone. `time` is the time to start on with it, as minutes after midnight: one the people free that day can make.
  // `days`, `daily` and `tries` are how long it lasts and how it is scored, to start from: the
  // ones the last round had, when "Run it again" on a finished scoreboard made this idea.
  const { id, idea: ideaId, day: startOn, time: startAt, days: startDays, daily: startDaily, tries: startTries } = useLocalSearchParams<{
    id: string;
    idea?: string;
    day?: string;
    time?: string;
    days?: string;
    daily?: string;
    tries?: string;
  }>();
  const [now] = useState(() => new Date());
  const [idea, setIdea] = useState<Idea | null | undefined>(undefined);
  // The group's other plans, so the calendar can show which days are already taken.
  const [others, setOthers] = useState<Idea[]>([]);
  // The whole group, for who is in it and the days they have said they are free.
  const [group, setGroup] = useState<GroupData | null>(null);
  // Whether the plan runs over several days, its first (or only) day, and how many days it lasts.
  // A plan of several days whose last day has not been tapped yet lasts 1.
  const [several, setSeveral] = useState(false);
  const [day, setDay] = useState<Date | null>(null);
  const [length, setLength] = useState(1);
  // Which day the next tap on the calendar sets, for a plan of several days.
  const [step, setStep] = useState<'first' | 'last'>('first');
  const [month, setMonth] = useState<Month>(() => monthOf(new Date()));
  // The time of day, as minutes after midnight. Starts at 7 PM. And whether the clock is open.
  const [minutes, setMinutes] = useState(19 * 60);
  const [clockOpen, setClockOpen] = useState(false);
  // Whether a plan of several days starts at no time in particular on its first day. The time
  // above is kept all the while, for going back to a time, or to a plan of one day.
  const [anytime, setAnytime] = useState(false);
  // Whether it is a daily challenge, how that is scored, and the most tries when it goes by tries.
  const [challenge, setChallenge] = useState(false);
  const [daily, setDaily] = useState<Daily>('tick');
  const [tries, setTries] = useState(TRIES);
  // Why the last tap on the calendar was not taken, when it was not.
  const [refused, setRefused] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchGroup(id)
      .then((g) => {
        const found = g?.ideas.find((i) => i.id === ideaId) ?? null;
        setIdea(found);
        setOthers((g?.ideas ?? []).filter((i) => i.id !== ideaId));
        setGroup(g);
        // A new round starts from how long the last one lasted and how it was scored.
        const lasted = startDays ? Number(startDays) : NaN;
        if (found && !found.planned_for && Number.isInteger(lasted) && lasted > 1 && lasted <= MAX_PLAN_DAYS) {
          setSeveral(true);
          setLength(lasted);
          const kind = dailyOf(startDaily);
          setChallenge(kind !== null);
          if (kind) setDaily(kind);
          setTries(triesOf(startTries ? Number(startTries) : null));
        }
        // Changing an existing plan starts from the date it already has, if that is still to come.
        // For a plan of several days that is running, that is the day it started, which has gone.
        if (found?.planned_for) {
          const current = new Date(found.planned_for);
          const lasts = spanLength(found.planned_for, found.planned_until);
          if (daysFromToday(lastDayOf(found.planned_for, found.planned_until) ?? current, now) >= 0) {
            setDay(new Date(current.getFullYear(), current.getMonth(), current.getDate()));
            setMonth(monthOf(current));
            setLength(lasts);
            // Both days are there, so the next tap would move the last one.
            setStep('last');
          }
          setSeveral(lasts > 1);
          // One that starts at any time has no time of its own to start from.
          const whole = startsAnytime(found.planned_for, found.planned_until);
          setAnytime(whole);
          if (!whole) setMinutes(minutesOf(current));
          const kind = dailyOf(found.daily);
          setChallenge(kind !== null);
          if (kind) setDaily(kind);
          setTries(triesOf(found.daily_max));
        }
        // A day handed over by the page that finds one comes before the date the idea already has.
        const asked = dayOf(startOn);
        if (asked && daysFromToday(asked, now) >= 0) {
          setDay(asked);
          setMonth(monthOf(asked));
          setLength(1);
          setSeveral(false);
          const at = startAt ? Number(startAt) : NaN;
          if (Number.isInteger(at) && at >= 0 && at < DAY) setMinutes(at);
        }
      })
      .catch((e: Error) => {
        setError(e.message);
        setIdea(null);
      });
  }, [id, ideaId, now, startOn, startAt, startDays, startDaily, startTries]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));

  const save = async (when: Date | null) => {
    if (!id || !idea || busy) return;
    setBusy(true);
    setError(null);
    try {
      const until = when && several ? untilFor(when, length) : null;
      // How it is scored is only sent where the database keeps that (update 035).
      await planIdea(idea.id, when, { until, ...('daily' in idea ? { daily: until && challenge ? daily : null, tries } : null) });
      markChanged(id);
      back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the plan.');
      setBusy(false);
    }
  };

  if (idea === undefined) return <Loading />;
  if (!idea) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="Pick a date" backTo={`/group/${id}`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          That idea is no longer in the group.
        </T>
      </Screen>
    );
  }

  // Any time on the first day is kept as the start of that day (see `startsAnytime`).
  const whole = several && anytime;
  const when = day === null ? null : atTime(day, whole ? 0 : minutes);
  const part = slotFor(minutes);
  // The last day, once a plan of several days has one.
  const until = when && several ? untilFor(when, length) : null;
  // A plan of several days is not ready until its last day has been tapped.
  const waiting = several && day !== null && !until;
  // The one rule about when: a plan's last day, or its only day, is today or later. It can have
  // started already, whether that is days ago or earlier today, at a time that has gone.
  const passed = when !== null && daysFromToday(until ?? when, now) < 0;
  // A plan for today whose time has gone is saved all the same, and the page says how it will show.
  const begun = when !== null && !several && !passed && when.getTime() < now.getTime();
  const taken = byDays(plannedIdeas(others), (i) => planDays(i.planned_for, i.planned_until));
  // Whether the database keeps a last day (update 034), and a daily challenge (update 035).
  const keepsRanges = 'planned_until' in idea;
  const keepsBoards = 'daily' in idea;
  const tomorrow = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
  const saturday = thisSaturday(now);
  // "Today" and "Tomorrow" already cover a Saturday that is one of those.
  const offerSaturday = daysFromToday(saturday, now) > 1;
  const isDay = (d: Date) => day !== null && dayKey(day) === dayKey(d);
  // While the group is finding a day for this idea, the calendar is shaded by who is free when.
  const members = group?.members ?? [];
  const asking = Boolean(group?.asks?.some((a) => a.idea_id === idea.id));
  const answers = (group?.freeDays ?? []).filter((a) => a.idea_id === idea.id);
  const freeOn = asking ? togetherByDay(answers, members) : null;
  // For the day that is picked: how many people are free together, and at what times.
  const pickedFree = freeOn && day ? (freeOn[dayKey(day)] ?? null) : null;
  // Asking is offered once there is someone to ask, and only where the database can keep the answers (update 032).
  const canAsk = Boolean(group?.asks) && (asking || members.length > 1);

  // The first day of a plan of several days. A last day that is already there stays where it is,
  // unless that leaves it before the first day or on a day that has gone. A length carried over
  // from the last round counts on from the new first day. The next tap is then the last day.
  const pickFirst = (d: Date) => {
    const first = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    let lasts = day && until ? daysFromToday(until, first) + 1 : length;
    const last = new Date(first.getFullYear(), first.getMonth(), first.getDate() + lasts - 1);
    if (lasts < 2 || daysFromToday(last, now) < 0) lasts = 1;
    setDay(first);
    setLength(Math.min(MAX_PLAN_DAYS, lasts));
    setStep('last');
    setMonth(monthOf(first));
    setRefused(null);
  };
  // The last day. A day before the first one is taken as a new first day, the way a calendar
  // that picks a stretch of days usually does. A last day that has gone is not taken.
  const pickLast = (d: Date) => {
    if (!day || daysFromToday(d, day) < 0) return pickFirst(d);
    if (daysFromToday(d, now) < 0) return setRefused('The last day has to be today or later. A plan can have started already, but not ended.');
    const lasts = daysFromToday(d, day) + 1;
    if (lasts > MAX_PLAN_DAYS) return setRefused(`A plan can last ${MAX_PLAN_DAYS} days at most.`);
    setLength(lasts);
    setRefused(null);
  };
  // A tap on the calendar: the day, for a plan of one day, and otherwise whichever of the two is being picked.
  const pick = (d: Date) => {
    if (several) return step === 'first' || !day ? pickFirst(d) : pickLast(d);
    setDay(new Date(d.getFullYear(), d.getMonth(), d.getDate()));
    setMonth(monthOf(d));
  };
  // Switch between one day and several. The day already picked is kept as the first day, or as
  // the only day unless it has gone, which only a plan of several days can start on.
  const span = (key: 'one' | 'several') => {
    setRefused(null);
    if (key === 'several') {
      setSeveral(true);
      setStep(day ? 'last' : 'first');
      return;
    }
    setSeveral(false);
    setLength(1);
    if (day && daysFromToday(day, now) < 0) setDay(null);
  };

  const lastWords = until ? dayLabel(until, now) : null;
  // What the next tap on the calendar does, said over it.
  const prompt = !several
    ? day
      ? null
      : 'Tap the day on the calendar.'
    : !day
      ? 'Tap the first day on the calendar.'
      : !until
        ? 'Now tap the last day.'
        : step === 'first'
          ? 'Tap a day to move the first day.'
          : `${length} days. Tap a day to move the last day, or a box to change the other.`;

  return (
    <Screen
      footer={
        <>
          <Button
            label={when && !passed && !several ? `Save: ${formatPlan(when.toISOString(), now)}` : 'Save the plan'}
            onPress={() => save(when)}
            disabled={!when || passed || waiting}
            busy={busy}
          />
          {idea.planned_for ? <Button label="Remove the date" kind="ghost" small onPress={() => save(null)} disabled={busy} /> : null}
        </>
      }>
      <TopBar title="Pick a date" backTo={`/group/${id}`} />

      <Card style={{ gap: 12 }}>
        <View style={{ gap: 2 }}>
          <T size={17} weight="extra">
            {idea.title}
          </T>
          {idea.planned_for ? (
            <T size={14} color={colors.textMuted}>
              Currently planned for {formatSpan(idea.planned_for, idea.planned_until, now)}
            </T>
          ) : null}
        </View>

        {/* The first thing to say: one day, or several. Everything under it follows from that. */}
        <Segmented flat label="How long it lasts" options={SPANS} value={several ? 'several' : 'one'} onChange={span} />

        {several ? (
          // The two days of a plan of several, each in a box. The one the next tap sets is marked.
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <DayBox name="First day" value={day ? dayLabel(day, now) : null} on={step === 'first' || !day} onPress={() => setStep('first')} />
            <DayBox name="Last day" value={lastWords} on={step === 'last' && day !== null} disabled={!day} onPress={() => setStep('last')} />
          </View>
        ) : (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            <Chip outlined label="Today" selected={isDay(now)} onPress={() => pick(now)} />
            <Chip outlined label="Tomorrow" selected={isDay(tomorrow)} onPress={() => pick(tomorrow)} />
            {offerSaturday ? <Chip outlined label="This Saturday" selected={isDay(saturday)} onPress={() => pick(saturday)} /> : null}
          </View>
        )}

        {refused ? (
          <T size={14} weight="extra" color={colors.danger}>
            {refused}
          </T>
        ) : prompt ? (
          <View accessibilityLiveRegion="polite">
            <T size={14} weight="extra" color={colors.link}>
              {prompt}
            </T>
          </View>
        ) : null}

        {/* Once the first day is there, a few lengths are one tap. Any other is the last day on the calendar. */}
        {several && day ? (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
            {LENGTHS.map((l) => (
              <Chip
                key={l.days}
                outlined
                small
                label={l.label}
                selected={length === l.days}
                onPress={() => {
                  setLength(l.days);
                  setStep('last');
                  setRefused(null);
                }}
              />
            ))}
          </View>
        ) : null}

        <MonthGrid
          month={month}
          onTurn={(by) => setMonth(shiftMonth(month, by))}
          picked={day}
          until={until}
          today={now}
          onPick={pick}
          // A plan of one day is today or later. One of several days can have started on a day that has gone.
          earliest={several ? furthestStart(now) : now}
          faintBefore={several ? now : undefined}
          marks={(key) => ({ plans: taken[key]?.length })}
          free={freeOn ? (key) => ({ free: freeOn[key]?.free.length ?? 0, of: members.length }) : undefined}
        />
        {freeOn ? <FreeLegend of={members.length} /> : null}
        <T size={12} color={colors.textMuted} center>
          A dot marks a day the group already has a plan.{several ? ' The first day can be one that has gone, for something already under way.' : ''}
        </T>

        {several ? (
          // A plan of several days need not start at a time: a week of something starts when the day does.
          // The two ways are side by side, and the one with a time opens the clock right here.
          <View style={{ gap: 8, paddingTop: 10, borderTopWidth: 2, borderColor: colors.background }}>
            <T size={15} weight="extra">
              Starts on the first day
            </T>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              <Chip
                outlined
                label="Anytime"
                selected={anytime}
                accessibilityLabel={anytime ? 'Starts at any time on the first day' : 'Start at any time on the first day'}
                onPress={() => {
                  setAnytime(true);
                  setClockOpen(false);
                }}
              />
              <Chip
                outlined
                label={`At ${minutesLabel(minutes)}`}
                selected={!anytime}
                accessibilityLabel={anytime ? `Start at a time: ${minutesLabel(minutes)}` : `Starts at ${minutesLabel(minutes)}. ${clockOpen ? 'Close the clock' : 'Change the time'}`}
                onPress={() => {
                  // The first tap goes back to a time and shows the clock. After that it opens and shuts it.
                  setClockOpen(anytime ? true : !clockOpen);
                  setAnytime(false);
                }}
              />
            </View>
          </View>
        ) : (
          // The time it starts, which opens the clock right here.
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 10, borderTopWidth: 2, borderColor: colors.background }}>
            <T size={15} weight="extra" style={{ flex: 1 }}>
              Starts at
            </T>
            <Chip outlined label={minutesLabel(minutes)} selected={clockOpen} accessibilityLabel={`Starts at ${minutesLabel(minutes)}. ${clockOpen ? 'Close the clock' : 'Change the time'}`} onPress={() => setClockOpen(!clockOpen)} />
          </View>
        )}
        {clockOpen && !whole ? (
          <View style={{ gap: 10 }}>
            {/* The hour and the minute are each chosen with one tap. */}
            <TimePicker bare minutes={minutes} onChange={setMinutes} />
            {/* Shortcuts to the usual times. The hour and minute above set the exact one. */}
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {TIME_SLOTS.map((s) => (
                <Chip key={s.key} outlined label={s.label} selected={s.key === part.key} onPress={() => setMinutes(slotMinutes(s))} />
              ))}
            </View>
          </View>
        ) : null}
      </Card>

      {/* While the group is finding a day: when the people free on the day picked can make it. */}
      {freeOn && day ? (
        <T size={14} weight="medium" color={colors.textMuted}>
          {pickedFree
            ? `${longDayLabel(day)}: ${freeLine(pickedFree.free.length, members.length)}, ${hoursLabel(pickedFree).replace(/^./, (first) => first.toLowerCase())}.`
            : `Nobody has said they are free on ${longDayLabel(day)}.`}
        </T>
      ) : null}

      {/* Said before saving, where it can be told: this database keeps no last day. */}
      {until && !keepsRanges ? <ErrorNote message={NO_RANGES} /> : null}
      {passed ? (
        <T size={15} weight="extra" color={colors.danger}>
          {until ? 'Its last day has already gone. Tap a last day that is today or later.' : 'That day has already gone. Pick today or a later day.'}
        </T>
      ) : null}
      {begun ? (
        <T size={14} weight="medium" color={colors.textMuted}>
          {minutesLabel(minutes)} today has already gone, so this will show as happening now.
        </T>
      ) : null}

      {/* Only a plan of several days can be a daily challenge, and only where the database keeps one.
          The switch says what it is, and what can be chosen shows once it is on. */}
      {several && keepsBoards ? (
        <Card style={{ gap: 12 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T size={16} weight="extra">
                Daily challenge
              </T>
              <T size={13} color={colors.textMuted}>
                Everyone adds something each day, and a scoreboard shows who is ahead.
              </T>
            </View>
            <Switch accessibilityLabel="Daily challenge" value={challenge} onValueChange={setChallenge} trackColor={{ true: colors.button, false: colors.textDisabled }} thumbColor={colors.white} />
          </View>
          {challenge ? (
            <>
              <T size={15} weight="extra">
                How is it scored?
              </T>
              <View accessibilityRole="radiogroup" accessibilityLabel="How is it scored?" style={{ gap: 8 }}>
                {DAILY_KINDS.map((kind) => (
                  <Kind key={kind.key} name={kind.name} about={kind.about} on={daily === kind.key} onPress={() => setDaily(kind.key)} />
                ))}
              </View>
              {/* How many tries there are to get it in. Six, as in Wordle, unless said otherwise. */}
              {daily === 'tries' ? (
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={15} weight="extra">
                      Out of {tries} tries
                    </T>
                    <T size={13} color={colors.textMuted}>
                      A miss counts as {tries + 1}.
                    </T>
                  </View>
                  <Step label="Fewer tries" sign="minus" disabled={tries <= TRIES_MIN} onPress={() => setTries(Math.max(TRIES_MIN, tries - 1))} />
                  <Step label="More tries" sign="plus" disabled={tries >= TRIES_MAX} onPress={() => setTries(Math.min(TRIES_MAX, tries + 1))} />
                </View>
              ) : null}
              <T size={13} color={colors.textMuted}>
                A day someone misses can be filled in later, and is marked as late.
              </T>
            </>
          ) : null}
        </Card>
      ) : null}

      {/* For when no day is the obvious one: ask everyone which days they are free, and pick from that.
          It takes this page's place, and comes back here with the day that was picked. */}
      {canAsk ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T size={16} weight="extra">
              {asking ? 'Finding a day' : 'Not sure when?'}
            </T>
            <T size={13} color={colors.textMuted}>
              {asking ? `${answeredLine(answeredBy(answers, members).length, members.length)}. The darker a day on the calendar, the more people are free.` : 'Ask the group when everyone is free, and pick the day that suits the most people.'}
            </T>
          </View>
          <Button label={asking ? 'See the days' : 'Find a day'} kind="outline" small onPress={() => router.replace(`/group/${id}/when?idea=${idea.id}` as never)} />
        </Card>
      ) : null}

      <T size={14} weight="medium" color={colors.textMuted}>
        Everyone in the group will see the date.
      </T>
      <ErrorNote message={error} />
    </Screen>
  );
}

/**
 * One of the two days of a plan of several, as a box: which day it is, and the day picked for it.
 * The box that is `on` is the one the next tap on the calendar sets. Tapping a box makes it that one.
 */
function DayBox({ name, value, on, disabled, onPress }: { name: string; value: string | null; on: boolean; disabled?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${name}: ${value ?? 'not picked yet'}. ${on ? 'The next tap on the calendar sets it' : 'Tap to change it'}`}
      accessibilityState={{ selected: on, disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={{ flex: 1, minHeight: 60, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 16, borderWidth: 2, borderColor: on ? colors.accent : colors.line, backgroundColor: on ? colors.selected : colors.card, opacity: disabled ? 0.6 : 1 }}>
      <T size={12} weight="extra" color={colors.textMuted}>
        {name}
      </T>
      <T size={16} weight="black" lines={1} color={value ? colors.text : colors.textDisabled}>
        {value ?? (on ? 'Tap it below' : 'Not picked yet')}
      </T>
    </Pressable>
  );
}

/** One way a daily challenge can be scored, as a row to choose: its name, and what it is for. */
function Kind({ name, about, on, onPress }: { name: string; about: string; on: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="radio"
      accessibilityLabel={`${name}. ${about}`}
      accessibilityState={{ checked: on }}
      // Said this way too, because the website leaves the line above out of the page.
      aria-checked={on}
      onPress={onPress}
      style={{ minHeight: 56, paddingHorizontal: 12, paddingVertical: 8, borderRadius: 18, borderWidth: 2, borderColor: on ? colors.button : 'transparent', backgroundColor: on ? colors.voteOn : colors.background }}>
      <T size={15} weight="extra">
        {name}
      </T>
      <T size={13} color={colors.textMuted}>
        {about}
      </T>
    </Pressable>
  );
}

/** A round button that takes one off a number, or adds one to it. */
function Step({ label, sign, disabled, onPress }: { label: string; sign: 'minus' | 'plus'; disabled: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.outline, opacity: disabled ? 0.4 : pressed ? 0.6 : 1 })}>
      <ActionIcon name={sign} size={20} color={colors.text} />
    </Pressable>
  );
}
