// Finding a day that suits everyone.
//
// One person asks the group when it is free for an idea. Everyone says when they could do it:
// day by day, either all day or as one or more stretches of the day. The calendar shades each
// day by how many people can make it together. The database keeps who asked and each person's days
// (supabase/updates/032-find-a-day.sql) and sends the notifications; this file holds the rules
// the screens share, and the two things they save.
//
// A day is a calendar day, named the way `dayKey` names it: "2026-12-12". A time is the time on
// the clock that day, as minutes after midnight. Neither has a time zone: they mean the same day
// and the same time on the clock for everyone, the way a date and a time on an invitation do.

import { dayKey, type Month } from './calendar';
import type { Member } from './data';
import { dayLabel, minutesLabel } from './plans';
import { db } from './supabase';

/** An idea a group is finding a day for, and who asked. */
export type DateAsk = { idea_id: string; asked_by: string | null; created_at: string };
/**
 * Part of a day, as minutes after midnight: 6 PM to 10 PM is 1080 to 1320. `to` is where it
 * ends, and 1440 is the midnight that ends the day.
 */
export type Hours = { from: number; to: number };
/** A stretch of one day that someone is free. A day can have several. */
export type FreeTime = Hours & { day: string };
/** One person's answer: every stretch they are free, on every day. None at all is an answer too. */
export type FreeDays = { idea_id: string; user_id: string; times: FreeTime[] };
/** That answer as the database keeps it: three lists side by side, one place in each for a stretch. */
export type FreeDaysRow = { idea_id: string; user_id: string; days: string[] | null; starts: number[] | null; ends: number[] | null };

/** How many minutes a day has. */
export const DAY = 1440;
/** Free for the whole of a day. */
export const ALL_DAY: Hours = { from: 0, to: DAY };
/** The times that can be chosen are this many minutes apart. */
export const STEP = 30;
/** The shortest stretch that can be chosen, and the shortest that counts as being free together. */
export const SHORTEST = 60;

/** How long a stretch added with one tap is. */
export const ADDED = 120;

/**
 * Said when days cannot be saved because the database does not have update 032. It names the
 * update on purpose: only whoever looks after the database can put this right.
 */
export const NO_FREE_DAYS = 'Days cannot be saved yet. The database is missing update 032 (find a day).';

/** The day a name such as "2026-12-12" stands for, at midnight on this device. Null when it names no day. */
export function dayOf(key: unknown): Date | null {
  const parts = typeof key === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(key) : null;
  if (!parts) return null;
  const day = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  // "2026-02-31" rolls over into March, and so is not a day.
  return dayKey(day) === key ? day : null;
}

/** The nearest time that can be chosen. */
export function snap(minutes: number): number {
  return Math.min(DAY, Math.max(0, Math.round(minutes / STEP) * STEP));
}

/** Whether two numbers are a stretch of one day: whole minutes, the end after the start, both within the day. */
export function realHours(hours: { from: unknown; to: unknown }): hours is Hours {
  const { from, to } = hours;
  return typeof from === 'number' && typeof to === 'number' && Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to <= DAY && from < to;
}

export function sameHours(a: Hours | null, b: Hours | null): boolean {
  return a === null || b === null ? a === b : a.from === b.from && a.to === b.to;
}

/**
 * A row from the database as an answer. A day with no times beside it, which is how an answer
 * saved without any would read, is a day the person is free at any time.
 */
export function answerOf(row: FreeDaysRow): FreeDays {
  const times = (row.days ?? []).map((day, i) => {
    const hours = { from: row.starts?.[i] ?? 0, to: row.ends?.[i] ?? DAY };
    return { day, ...(realHours(hours) ? hours : ALL_DAY) };
  });
  return { idea_id: row.idea_id, user_id: row.user_id, times };
}

/** Stretches of one day put in order, with the ones that overlap or touch made one. Stretches that are not real are left out. */
export function tidyBlocks(blocks: Hours[]): Hours[] {
  const joined: Hours[] = [];
  for (const block of blocks.filter(realHours).sort((a, b) => a.from - b.from || a.to - b.to)) {
    const last = joined[joined.length - 1];
    if (last && block.from <= last.to) last.to = Math.max(last.to, block.to);
    else joined.push({ from: block.from, to: block.to });
  }
  return joined;
}

/**
 * Stretches on days from `today` on, soonest first, each day's tidied (see `tidyBlocks`).
 * What is sent to be saved.
 */
export function tidyTimes(times: FreeTime[], today: string): FreeTime[] {
  const byDay = new Map<string, Hours[]>();
  for (const time of times) {
    if (dayOf(time.day) === null || time.day < today) continue;
    byDay.set(time.day, [...(byDay.get(time.day) ?? []), time]);
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).flatMap(([day, blocks]) => tidyBlocks(blocks).map((block) => ({ day, ...block })));
}

/** The stretches someone is free on a day, in order. None when they have not marked it. */
export function blocksOn(times: FreeTime[], key: string): Hours[] {
  return tidyBlocks(times.filter((t) => t.day === key));
}

/** The same answer with these stretches on each of the days named, in place of whatever those days had. No stretches clears them. */
export function withBlocks(times: FreeTime[], keys: string[], blocks: Hours[]): FreeTime[] {
  const tidy = tidyBlocks(blocks);
  const days = [...new Set(keys)];
  return [...times.filter((t) => !days.includes(t.day)), ...days.flatMap((day) => tidy.map((block) => ({ day, ...block })))].sort((a, b) => a.day.localeCompare(b.day) || a.from - b.from);
}

/** Whether a day's stretches add up to the whole day. */
export function isAllDay(blocks: Hours[]): boolean {
  const tidy = tidyBlocks(blocks);
  return tidy.length === 1 && sameHours(tidy[0], ALL_DAY);
}

/**
 * A day's stretches with one more, starting at `at`: two hours long, or as long as there is
 * room for before the next stretch or the end of the day. Where there is less than an hour of
 * room it starts earlier to make the hour. Null when `at` is already inside a stretch, or there
 * is no room for an hour. A new stretch that touches another becomes one with it.
 */
export function addBlock(blocks: Hours[], at: number, length: number = ADDED): Hours[] | null {
  const tidy = tidyBlocks(blocks);
  const start = snap(at);
  if (tidy.some((b) => start >= b.from && start < b.to)) return null;
  const before = Math.max(0, ...tidy.filter((b) => b.to <= start).map((b) => b.to));
  const after = Math.min(DAY, ...tidy.filter((b) => b.from > start).map((b) => b.from));
  const to = Math.min(start + length, after);
  const from = to - start >= SHORTEST ? start : Math.max(before, to - SHORTEST);
  if (to - from < SHORTEST) return null;
  return tidyBlocks([...tidy, { from, to }]);
}

/**
 * A day's stretches with one end of one of them moved to another time. The end goes to the
 * nearest half hour, stays an hour clear of the stretch's other end, and stops at the stretch
 * before or after it and at the ends of the day. `earliest` is the first time on show: a start
 * is not dragged above it, where it could not be seen. The stretches are given back in the same
 * order and number, so the one being dragged keeps its place; tidy them when the drag is over.
 */
export function resizeBlock(blocks: Hours[], index: number, end: 'from' | 'to', minutes: number, earliest: number = 0): Hours[] {
  const block = blocks[index];
  if (!block) return blocks;
  const at = snap(minutes);
  const next = blocks.map((b) => ({ ...b }));
  if (end === 'from') {
    const floor = Math.min(block.from, Math.max(earliest, ...blocks.filter((b, i) => i !== index && b.to <= block.from).map((b) => b.to)));
    next[index].from = Math.min(Math.max(at, floor), block.to - SHORTEST);
  } else {
    const ceiling = Math.min(DAY, ...blocks.filter((b, i) => i !== index && b.from >= block.to).map((b) => b.from));
    next[index].to = Math.max(Math.min(at, ceiling), block.from + SHORTEST);
  }
  return next;
}

/** Whether two lists hold the same stretches on the same days, in whatever order. */
export function sameTimes(a: FreeTime[], b: FreeTime[]): boolean {
  const said = (times: FreeTime[]) => [...new Set(times.map((t) => `${t.day} ${t.from} ${t.to}`))].sort();
  const left = said(a);
  const right = said(b);
  return left.length === right.length && left.every((line, i) => line === right[i]);
}

/**
 * Every day of a month that falls on one day of the week (0 is Sunday), from `today` on. For the
 * letters over the calendar: tapping "S" takes every Saturday of the month on show.
 */
export function weekdayKeys(month: Month, weekday: number, today: string): string[] {
  const keys: string[] = [];
  const last = new Date(month.year, month.month + 1, 0).getDate();
  for (let date = 1; date <= last; date += 1) {
    const day = new Date(month.year, month.month, date);
    if (day.getDay() === weekday && dayKey(day) >= today) keys.push(dayKey(day));
  }
  return keys;
}

/** The answers about one idea, with one person's replaced by what is on their screen and not saved yet. */
export function withMine(answers: FreeDays[], ideaId: string, userId: string, times: FreeTime[]): FreeDays[] {
  return [...answers.filter((a) => a.idea_id === ideaId && a.user_id !== userId), { idea_id: ideaId, user_id: userId, times }];
}

// ---------- Who is free together ----------

type Stretch = Hours & { user: string };

/** Each member's free stretches, day by day, in the order the members joined. Stretches of one person's that touch are made one. */
function stretchesByDay(answers: FreeDays[], members: Member[]): Record<string, Stretch[]> {
  const byDay: Record<string, Stretch[]> = {};
  for (const member of members) {
    const mine: Record<string, Hours[]> = {};
    for (const answer of answers) {
      if (answer.user_id !== member.user_id) continue;
      for (const time of answer.times) (mine[time.day] ??= []).push({ from: time.from, to: time.to });
    }
    for (const [day, list] of Object.entries(mine)) {
      for (const hours of tidyBlocks(list)) (byDay[day] ??= []).push({ user: member.user_id, ...hours });
    }
  }
  return byDay;
}

/** The best time on a day: who is free then, and from when to when all of them are. */
export type Together = Hours & { free: string[] };

/**
 * For each day, the stretch of it that the most people are free for together, and who they are,
 * in the order they joined the group. Being free together means for an hour at least (`SHORTEST`):
 * someone free until 6 PM and someone free from 6 PM are not free together. Between two stretches
 * with as many people, the longer wins, then the earlier. Only people in the group now count.
 */
export function togetherByDay(answers: FreeDays[], members: Member[]): Record<string, Together> {
  const found: Record<string, Together> = {};
  for (const [day, stretches] of Object.entries(stretchesByDay(answers, members))) {
    let best: Together | null = null;
    // The most people are together just after somebody's stretch starts, so those are the moments to try.
    for (const at of new Set(stretches.map((s) => s.from))) {
      const there = stretches.filter((s) => s.from <= at && s.to >= at + SHORTEST);
      if (there.length === 0) continue;
      const from = Math.max(...there.map((s) => s.from));
      const to = Math.min(...there.map((s) => s.to));
      const better = best === null || there.length > best.free.length || (there.length === best.free.length && (to - from > best.to - best.from || (to - from === best.to - best.from && from < best.from)));
      if (better) best = { from, to, free: there.map((s) => s.user) };
    }
    if (best) found[day] = best;
  }
  return found;
}

/** A stretch of a day and how many people are free for all of it. */
export type Busy = Hours & { free: number };

/**
 * One day from end to end, as the stretches in which the same number of people are free. The
 * stretches nobody is free are left out. For the strip that shows a day's hours shaded the way
 * the calendar's days are.
 */
export function hoursOfDay(answers: FreeDays[], members: Member[], key: string): Busy[] {
  const stretches = stretchesByDay(answers, members)[key] ?? [];
  const edges = [...new Set(stretches.flatMap((s) => [s.from, s.to]))].sort((a, b) => a - b);
  const out: Busy[] = [];
  for (let i = 0; i + 1 < edges.length; i += 1) {
    const free = stretches.filter((s) => s.from <= edges[i] && s.to >= edges[i + 1]).length;
    if (free === 0) continue;
    const last = out[out.length - 1];
    if (last && last.to === edges[i] && last.free === free) last.to = edges[i + 1];
    else out.push({ from: edges[i], to: edges[i + 1], free });
  }
  return out;
}

/** The members who have answered, in the order they joined. Being free on no day is an answer. */
export function answeredBy(answers: FreeDays[], members: Member[]): Member[] {
  return members.filter((m) => answers.some((a) => a.user_id === m.user_id));
}

/** The members still to answer. */
export function waitingOn(answers: FreeDays[], members: Member[]): Member[] {
  return members.filter((m) => !answers.some((a) => a.user_id === m.user_id));
}

/** "2 of 4 answered", or "Everyone answered". */
export function answeredLine(answered: number, of: number): string {
  if (of > 0 && answered >= of) return of === 2 ? 'Both answered' : 'Everyone answered';
  return `${answered} of ${of} answered`;
}

/** "3 of 4 free", "Everyone is free", "Both free" for a group of two. */
export function freeLine(free: number, of: number): string {
  if (of > 1 && free >= of) return of === 2 ? 'Both free' : 'Everyone is free';
  return `${free} of ${of} free`;
}

// ---------- Times in words ----------

/** A time on the clock: "6 PM", "9:30 AM", and "midnight" for either end of the day. */
export function clockLabel(minutes: number): string {
  return minutes % DAY === 0 ? 'midnight' : minutesLabel(minutes);
}

/** "All day" for a whole day, or "6 PM to 10 PM", "Midnight to 8 AM". */
export function hoursLabel(hours: Hours): string {
  if (sameHours(hours, ALL_DAY)) return 'All day';
  const said = `${clockLabel(hours.from)} to ${clockLabel(hours.to)}`;
  return said[0].toUpperCase() + said.slice(1);
}

/** A day's stretches in words: "All day", "6 PM to 10 PM", "1 PM to 3 PM and 6 PM to 10 PM". "Not free" for none. */
export function blocksLabel(blocks: Hours[]): string {
  const tidy = tidyBlocks(blocks);
  if (tidy.length === 0) return 'Not free';
  const said = tidy.map((b) => (sameHours(b, ALL_DAY) ? 'all day' : `${clockLabel(b.from)} to ${clockLabel(b.to)}`));
  const all = said.length > 2 ? `${said.slice(0, -1).join(', ')} and ${said[said.length - 1]}` : said.join(' and ');
  return all[0].toUpperCase() + all.slice(1);
}

/** Days that share the same stretches, in words: "Mon 15 Jun to Fri 19 Jun". `first` is the soonest of them. */
export type MarkedFor = { blocks: Hours[]; days: string[]; count: number; first: string };

/**
 * What someone has marked, to read back to them: their days gathered by the stretches they are
 * free, with days in a row said as one ("Mon 15 Jun to Fri 19 Jun"). The soonest day's first.
 */
export function markedFor(times: FreeTime[], now: Date): MarkedFor[] {
  const byDay = new Map<string, Hours[]>();
  for (const time of times) byDay.set(time.day, [...(byDay.get(time.day) ?? []), time]);
  const groups = new Map<string, { blocks: Hours[]; keys: string[] }>();
  for (const key of [...byDay.keys()].sort()) {
    const blocks = tidyBlocks(byDay.get(key) ?? []);
    if (blocks.length === 0 || !dayOf(key)) continue;
    const sign = blocks.map((b) => `${b.from}-${b.to}`).join(' ');
    const group = groups.get(sign) ?? { blocks, keys: [] };
    group.keys.push(key);
    groups.set(sign, group);
  }
  return [...groups.values()].map(({ blocks, keys }) => {
    const days: string[] = [];
    let first: Date | null = null;
    let last: Date | null = null;
    const close = () => {
      if (first && last) days.push(first.getTime() === last.getTime() ? dayLabel(first, now) : `${dayLabel(first, now)} to ${dayLabel(last, now)}`);
    };
    for (const key of keys) {
      const day = dayOf(key) as Date;
      const next: Date | null = last ? new Date(last.getFullYear(), last.getMonth(), last.getDate() + 1) : null;
      if (next && dayKey(next) === key) last = day;
      else {
        close();
        first = day;
        last = day;
      }
    }
    close();
    return { blocks, days, count: keys.length, first: keys[0] };
  });
}


/**
 * How a day is shaded for how many of the group are free on it. `opacity` is how much of the
 * button colour is laid over the card: nothing when nobody is free, and the whole colour only
 * when everyone is, so that day stands apart from the nearly-full ones. In between, the shades
 * are spread evenly from the palest (one person) to the deepest (everyone but one), so a small
 * group gets shades that are easy to tell apart. `full` says the colour is whole, which is when
 * the day's number is drawn in the colour for words on a button. Below that the number stays in
 * the usual ink, which reads on every shade this gives (checked in the tests).
 */
export function shadeOf(free: number, of: number): { opacity: number; full: boolean } {
  if (of <= 0 || free <= 0) return { opacity: 0, full: false };
  if (free >= of) return { opacity: 1, full: true };
  // With two people there is one shade between nobody and both, and it sits in the middle.
  const along = of > 2 ? (free - 1) / (of - 2) : 0.5;
  return { opacity: SHADE_FROM + (SHADE_TO - SHADE_FROM) * along, full: false };
}
/** The palest and the deepest a day that only some people can make is shaded. */
export const SHADE_FROM = 0.2;
export const SHADE_TO = 0.6;

/** A day that could be picked: who is free together then, and from when to when. */
export type GoodDay = Together & { key: string };

/**
 * The days most people can make, best first: more people before fewer, and sooner before later
 * among days as good as each other. Days before `today` are left out.
 */
export function bestDays(byDay: Record<string, Together>, today: string, most: number = 3): GoodDay[] {
  return Object.entries(byDay)
    .filter(([key, together]) => key >= today && together.free.length > 0)
    .sort(([a, togetherA], [b, togetherB]) => togetherB.free.length - togetherA.free.length || a.localeCompare(b))
    .slice(0, most)
    .map(([key, together]) => ({ key, ...together }));
}

/**
 * The time to start the page that picks a date on, for a day picked from here: the usual time
 * (7 PM) when the people who are free can make it, and otherwise when they are first free.
 */
export function timeToStart(hours: Hours, usual: number = 19 * 60): number {
  return usual >= hours.from && usual + SHORTEST <= hours.to ? usual : hours.from;
}

/**
 * The month to open the calendar on: the one with the soonest day anyone is free, so nobody
 * opens it on a month with nothing in it. This month when there is no such day.
 */
export function monthToOpen(byDay: Record<string, unknown>, now: Date): Month {
  const today = dayKey(now);
  const soonest = Object.keys(byDay).filter((key) => key >= today).sort()[0];
  const day = soonest ? dayOf(soonest) : null;
  const from = day ?? now;
  return { year: from.getFullYear(), month: from.getMonth() };
}

/** What a group's page needs to know about the asking for one idea, to say so on its card. */
export type AskSummary = { answered: number; of: number; mine: boolean };

/** How far the asking for an idea has got. Null when nobody is asking about it. */
export function askSummary(asks: DateAsk[] | null, answers: FreeDays[], ideaId: string, members: Member[], userId: string): AskSummary | null {
  if (!asks?.some((a) => a.idea_id === ideaId)) return null;
  const about = answers.filter((a) => a.idea_id === ideaId);
  return { answered: answeredBy(about, members).length, of: members.length, mine: about.some((a) => a.user_id === userId) };
}

/**
 * Save when the signed-in person is free for an idea, in place of anything saved before. If nobody has asked about the idea yet, this is the asking, and the database tells the
 * rest of the group.
 */
export async function saveFreeDays(ideaId: string, times: FreeTime[]): Promise<void> {
  const { error } = await db().rpc('save_free_times', { p_idea: ideaId, p_days: times.map((t) => t.day), p_starts: times.map((t) => t.from), p_ends: times.map((t) => t.to) });
  // PGRST202 is the database saying it has no such function: update 032 has not been run, or
  // an earlier draft of it was, which kept one stretch for a day at most.
  if (error && (error as { code?: string }).code === 'PGRST202') throw new Error(NO_FREE_DAYS);
  if (error) throw new Error(error.message);
}

/** Stop asking when the group is free for an idea. Everyone's days for it go too. Any member can. */
export async function stopAsking(ideaId: string): Promise<void> {
  const { error } = await db().from('date_asks').delete().eq('idea_id', ideaId);
  if (error) throw new Error(error.message);
}
