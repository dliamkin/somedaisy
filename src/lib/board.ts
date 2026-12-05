// A daily board: what a plan that lasts several days can ask of each person every day. It is for
// a week-long challenge between friends, and comes in four kinds, since games keep score in
// different ways:
//
//   * Check-in ("tick"): did it that day or not. Steps, a workout, reading.
//   * Highest score wins ("score"): a number each day, added up. Krillion, bowling.
//   * Lowest score wins ("low"): a number each day, added up. Golf, a timed run.
//   * Fewest tries ("tries"): how many tries it took, out of 6 unless the plan says otherwise, or
//     a miss. Wordle. A miss counts as one more than the most tries, and so does a day with
//     nothing entered, which is how such games are usually scored.
//
// An entry belongs to the day it is for, not the moment it was saved: someone who forgot Saturday
// fills Saturday in on Sunday, and the entry is marked as late. A day that has not come yet cannot
// be filled. The board closes two days after the plan's last day, or as soon as the plan is
// marked as done, and from then on nothing on it changes. Anyone in the group can name the winner,
// and anyone can name someone else instead.
//
// The entries are kept in the database (supabase/updates/035-daily-board.sql), which holds to the
// same rules whatever a phone sends. This file is those rules as the app shows them, with nothing
// in it that stores anything. The plan's days themselves are in src/lib/plans.ts.

import { dayKey } from './calendar';
import { daysFromToday, planDays, spanLength } from './plans';

/** The kinds of board, by the word the database keeps for each. */
export type Daily = 'tick' | 'score' | 'low' | 'tries';

/** The kinds in the order they are offered, each with its name and what it is for. */
export const DAILY_KINDS: { key: Daily; name: string; about: string }[] = [
  { key: 'tick', name: 'Check-in', about: 'Did it today or not. Steps, a workout, reading.' },
  { key: 'score', name: 'Highest score wins', about: 'Type your points each day. Krillion, bowling.' },
  { key: 'low', name: 'Lowest score wins', about: 'Type your number each day. Golf strokes, a timed run.' },
  { key: 'tries', name: 'Fewest tries', about: 'Tap how many tries it took, or that you did not get it. Wordle.' },
];

/** What a kind of board is called. */
export function dailyName(daily: Daily): string {
  return DAILY_KINDS.find((kind) => kind.key === daily)?.name ?? '';
}

/** What an idea says it asks for each day, read from what the database holds. Null for nothing. */
export function dailyOf(value: unknown): Daily | null {
  return DAILY_KINDS.find((kind) => kind.key === value)?.key ?? null;
}

/** The most tries a "fewest tries" board allows when the plan does not say, and the fewest and most it can say. */
export const TRIES = 6;
export const TRIES_MIN = 2;
export const TRIES_MAX = 20;

/** The most tries a board allows, read from what the database holds. */
export function triesOf(value: unknown): number {
  return typeof value === 'number' && Number.isInteger(value) && value >= TRIES_MIN && value <= TRIES_MAX ? value : TRIES;
}

/** What one day's entry is called on a kind of board: "check-in", "score" or "tries". */
export function entryWord(daily: Daily): string {
  return daily === 'tick' ? 'check-in' : daily === 'tries' ? 'tries' : 'score';
}

/** How many days after its last day a board still takes entries. */
export const GRACE_DAYS = 2;

/** The longest note that can go with an entry. */
export const NOTE_MAX = 200;

/** One person's entry for one day. `day` and `logged_on` are calendar days, such as "2026-12-05". */
export type CheckIn = {
  idea_id: string;
  user_id: string;
  day: string;
  /** The number entered. Null for a check-in, and for a miss. */
  score: number | null;
  /** True on a "fewest tries" board for a day that was not got. Needs update 037. */
  missed: boolean;
  note: string | null;
  /** The day the entry was first saved on, as its writer's own calendar had it. */
  logged_on: string;
  /** When its score was last changed after it was first saved. */
  edited_at: string | null;
};

/** An entry as the database sends it: a score can arrive as a number or as its digits. */
export type CheckInRow = Omit<CheckIn, 'score' | 'day' | 'logged_on' | 'missed'> & { score: number | string | null; day: string; logged_on: string; missed?: boolean | null };

export function toCheckIn(row: CheckInRow): CheckIn {
  const score = row.score === null || row.score === '' ? null : Number(row.score);
  return {
    idea_id: row.idea_id,
    user_id: row.user_id,
    day: row.day.slice(0, 10),
    logged_on: row.logged_on.slice(0, 10),
    score: score !== null && Number.isFinite(score) ? score : null,
    // Before update 037 no entry is a miss, and none says so.
    missed: row.missed === true,
    note: row.note ?? null,
    edited_at: row.edited_at ?? null,
  };
}

/** What an entry says, as its square shows it: a tick's own picture is drawn by the board, so this is for the rest. */
export function entryWords(daily: Daily, entry: Pick<CheckIn, 'score' | 'missed'>, short = false): string {
  if (daily === 'tick') return 'done';
  if (entry.missed) return short ? 'X' : 'missed';
  return short ? shortScore(entry.score ?? 0) : formatScore(entry.score ?? 0);
}

/** As much of an idea as says whether it has a board, and which days it runs over. */
export type Boarded = { daily?: unknown; daily_max?: unknown; planned_for: string | null; planned_until?: string | null; done_at?: string | null };

/**
 * An idea's board: what it asks for, and its days as calendar days, first to last. Null when the
 * idea asks for nothing each day, has no date, or lasts a single day.
 */
export function boardOf(idea: Boarded): { daily: Daily; days: string[]; tries: number } | null {
  const daily = dailyOf(idea.daily);
  if (!daily || !idea.planned_for || spanLength(idea.planned_for, idea.planned_until) < 2) return null;
  return { daily, days: planDays(idea.planned_for, idea.planned_until).map(dayKey), tries: triesOf(idea.daily_max) };
}

/** A calendar day ("2026-12-05") as a date at midnight on this device. */
export function dateOf(day: string): Date {
  const [year, month, date] = day.split('-').map(Number);
  return new Date(year, month - 1, date);
}

/**
 * Where a board stands. "ahead" before its first day. "running" from its first day to its last.
 * "late" for the two days after that, when missed days can still be filled in. "closed" after
 * those, or once the plan is marked as done.
 */
export type BoardState = 'ahead' | 'running' | 'late' | 'closed';

export function boardState(days: string[], now: Date, done: boolean): BoardState {
  if (done || days.length === 0) return 'closed';
  if (daysFromToday(dateOf(days[0]), now) > 0) return 'ahead';
  const sinceLast = -daysFromToday(dateOf(days[days.length - 1]), now);
  return sinceLast <= 0 ? 'running' : sinceLast <= GRACE_DAYS ? 'late' : 'closed';
}

/** How many more days a board that is past its last day still takes entries, today included. */
export function graceLeft(days: string[], now: Date): number {
  if (days.length === 0) return 0;
  return Math.max(0, GRACE_DAYS + daysFromToday(dateOf(days[days.length - 1]), now) + 1);
}

/** Whether an entry for this day can be saved, changed or taken back right now: the day has come, and the board is not closed. */
export function canLog(day: string, days: string[], now: Date, done: boolean): boolean {
  const state = boardState(days, now, done);
  return (state === 'running' || state === 'late') && days.includes(day) && day <= dayKey(now);
}

/** Today, if it is one of the board's days. */
export function todayOn(days: string[], now: Date): string | null {
  const today = dayKey(now);
  return days.includes(today) ? today : null;
}

/** How many days after its own day an entry was first saved. 0 for one saved on the day. */
export function daysLate(entry: Pick<CheckIn, 'day' | 'logged_on'>): number {
  return Math.max(0, daysFromToday(dateOf(entry.logged_on), dateOf(entry.day)));
}

/** "a day late" or "3 days late". Null for an entry saved on its own day. */
export function lateWords(entry: Pick<CheckIn, 'day' | 'logged_on'>): string | null {
  const late = daysLate(entry);
  return late === 0 ? null : late === 1 ? 'a day late' : `${late} days late`;
}

/** One person's entry for one day, if they have one. */
export function entryFor(entries: readonly CheckIn[], userId: string, day: string): CheckIn | null {
  return entries.find((e) => e.user_id === userId && e.day === day) ?? null;
}

/** The biggest and smallest score a board takes, either side of nought. */
export const SCORE_LIMIT = 1_000_000_000;

/**
 * A score as it was typed. "305", "12.5", "-4" and "1,250" are numbers. So is "12,5", where a
 * comma is how the person's keyboard writes the point. Null for anything else, or anything too
 * big to be a score. Two decimal places are kept, which is what the database keeps.
 */
export function parseScore(typed: string): number | null {
  let text = typed.trim().replace(/\s+/g, '');
  if (/^-?\d{1,3}(,\d{3})+(\.\d+)?$/.test(text)) text = text.replace(/,/g, '');
  else if (/^-?\d+,\d+$/.test(text)) text = text.replace(',', '.');
  if (!/^-?(\d+(\.\d*)?|\.\d+)$/.test(text)) return null;
  const value = Math.round(Number(text) * 100) / 100;
  return Number.isFinite(value) && Math.abs(value) <= SCORE_LIMIT ? value : null;
}

/** A score for showing: "305", "12.5", "1,250". No noughts after the point. */
export function formatScore(score: number): string {
  const [whole, part] = String(Math.round(score * 100) / 100).split('.');
  const grouped = whole.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return part ? `${grouped}.${part}` : grouped;
}

/** The same, short enough for a square on the board: "305", "1250", "12.5k", "3.4m". */
export function shortScore(score: number): string {
  const size = Math.abs(score);
  const trim = (n: number) => String(Math.round(n * 10) / 10);
  if (size >= 1_000_000) return `${trim(score / 1_000_000)}m`;
  if (size >= 10_000) return `${trim(score / 1000)}k`;
  return String(Math.round(score * 100) / 100);
}

/** How one person is doing on a board. */
export type Standing = {
  userId: string;
  /** Their numbers added up, misses included. For check-ins, the same as `days`. */
  total: number;
  /** Their best single day: the highest, or the lowest where the lowest wins. Null for check-ins, or with no number entered. */
  best: number | null;
  /** How many of the board's days they have an entry for. */
  days: number;
  /** On a "fewest tries" board: the days they missed, or let go by with nothing entered. */
  misses: number;
  /** 1 for whoever is ahead. People level with each other share a place. */
  place: number;
};

/**
 * Everyone on a board, whoever is ahead first. People who are level share a place, and stay in
 * the order they were given. Entries for days the board does not cover, and from people not
 * given, are not counted. Who is ahead depends on the kind:
 *
 *   * Check-in: the most days.
 *   * Highest score wins: the highest total, then the most days.
 *   * Lowest score wins: the most days entered, then the lowest total. Days come first because a
 *     day not played has no number, and would otherwise be the best score of all.
 *   * Fewest tries: the lowest total, where a miss counts as one more than the most tries
 *     (`tries`), and so does every day up to `today` with nothing entered. That includes today,
 *     so two people are always compared over the same days: whoever has not played yet today is
 *     behind until they do.
 */
export function standings(daily: Daily, userIds: readonly string[], days: readonly string[], entries: readonly CheckIn[], more: { tries?: number; today?: string } = {}): Standing[] {
  const miss = (more.tries ?? TRIES) + 1;
  const upTo = more.today;
  const come = upTo === undefined ? 0 : days.filter((day) => day <= upTo).length;
  const rows = userIds.map((userId, order) => {
    const mine = entries.filter((e) => e.user_id === userId && days.includes(e.day));
    const numbers = daily === 'tick' ? [] : mine.filter((e) => !e.missed).map((e) => e.score ?? 0);
    const sum = Math.round(numbers.reduce((all, n) => all + n, 0) * 100) / 100;
    let total = sum;
    let misses = 0;
    if (daily === 'tick') total = mine.length;
    if (daily === 'tries') {
      const skipped = upTo === undefined ? 0 : come - mine.filter((e) => e.day <= upTo).length;
      misses = mine.filter((e) => e.missed).length + Math.max(0, skipped);
      total = sum + misses * miss;
    }
    const best = numbers.length === 0 ? null : daily === 'score' ? Math.max(...numbers) : Math.min(...numbers);
    return { userId, total, best, days: mine.length, misses, order };
  });
  const ahead = (a: (typeof rows)[number], b: (typeof rows)[number]) =>
    daily === 'tries' ? a.total - b.total || b.days - a.days : daily === 'low' ? b.days - a.days || a.total - b.total : b.total - a.total || b.days - a.days;
  rows.sort((a, b) => ahead(a, b) || a.order - b.order);
  let place = 0;
  return rows.map((row, i) => {
    if (i === 0 || ahead(rows[i - 1], row) !== 0) place = i + 1;
    return { userId: row.userId, total: row.total, best: row.best, days: row.days, misses: row.misses, place };
  });
}

/** The longest an idea's name can be, which the database holds to. */
const NAME_MAX = 120;

/**
 * The name for the next round of something that is run again. A name that ends in a number
 * counts on: "Krillion battle | WEEK 1" becomes "... WEEK 2". Any other name gets a 2 after it.
 * A name with no room left for that is kept as it is.
 */
export function nextRoundTitle(title: string): string {
  const name = title.trim().replace(/\s+/g, ' ');
  const numbered = /^(.*?)(\d{1,6})([\s!.)\]]*)$/.exec(name);
  const next = numbered ? `${numbered[1]}${Number(numbered[2]) + 1}${numbered[3]}` : `${name} 2`;
  return next.length <= NAME_MAX ? next : name;
}

/** What a person's row adds up to, as the board shows it: "855" for numbers, "3 of 7" for check-ins. */
export function totalWords(daily: Daily, standing: Pick<Standing, 'total' | 'days'>, of: number): string {
  return daily === 'tick' ? `${standing.days} of ${of}` : formatScore(standing.total);
}

/** The line under a person's name where the board says how it stands: how many days, and their best. */
export function standingWords(daily: Daily, standing: Pick<Standing, 'days' | 'best' | 'misses'>, of: number): string {
  if (daily === 'tick') return standing.days === of ? 'Every day' : `${of - standing.days} to go`;
  const best = standing.best === null ? '' : ` · best ${formatScore(standing.best)}`;
  if (daily === 'tries') return `${standing.days} of ${of} days${best}${standing.misses ? ` · ${standing.misses === 1 ? '1 miss' : `${standing.misses} misses`}` : ''}`;
  return `${standing.days} of ${of} days${best}`;
}

/** How a kind of board decides who is ahead, in a sentence for under its standings. */
export function rankWords(daily: Daily, tries: number = TRIES): string {
  if (daily === 'tick') return 'Whoever has the most days is ahead.';
  if (daily === 'score') return 'The highest total is ahead.';
  if (daily === 'low') return 'Whoever has entered the most days is ahead, then the lowest total.';
  return `The lowest total is ahead. A miss, or a day with nothing entered, counts as ${tries + 1}.`;
}

/**
 * An idea's board as its card shows it: where it stands in a line, and whether the person looking
 * still has today's entry to add. `entries` are the whole group's, or null where the database
 * keeps none. Null when the idea has no board.
 */
export function boardSummary(idea: Boarded & { id: string }, entries: readonly CheckIn[] | null, userIds: readonly string[], userId: string, now: Date): { line: string; todo: boolean } | null {
  const board = boardOf(idea);
  if (!board || entries === null) return null;
  const done = Boolean(idea.done_at);
  const here = entries.filter((e) => e.idea_id === idea.id);
  const today = todayOn(board.days, now);
  const todo = boardState(board.days, now, done) === 'running' && today !== null && !here.some((e) => e.user_id === userId && e.day === today);
  return { line: boardLine(board.days, here, userIds, now, done), todo };
}

/**
 * A board in a line, for an idea's card: which day it is on, and how many people have saved
 * today's entry. Before it starts and after its last day it says that instead.
 */
export function boardLine(days: string[], entries: readonly CheckIn[], userIds: readonly string[], now: Date, done: boolean): string {
  const state = boardState(days, now, done);
  if (state === 'ahead') {
    const wait = daysFromToday(dateOf(days[0]), now);
    return wait === 1 ? 'Starts tomorrow' : `Starts in ${wait} days`;
  }
  if (state === 'closed') return 'Closed';
  if (state === 'late') {
    const left = graceLeft(days, now);
    return `Ended. Missed days can be filled in ${left === 1 ? 'today' : `for ${left} more days`}`;
  }
  const today = dayKey(now);
  const logged = userIds.filter((id) => entries.some((e) => e.user_id === id && e.day === today)).length;
  return `Day ${days.indexOf(today) + 1} of ${days.length} · ${logged} of ${userIds.length} in today`;
}
