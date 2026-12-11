// Date helpers for plans. A plan is an idea with a date (`planned_for`).
// Everything here works in the device's own time zone and takes `now` as an argument,
// so it gives the same answer in tests as on a phone.

export type TimeSlot = { key: string; label: string; hour: number; minute: number };

export const TIME_SLOTS: TimeSlot[] = [
  { key: 'morning', label: 'Morning', hour: 10, minute: 0 },
  { key: 'lunch', label: 'Lunch', hour: 12, minute: 30 },
  { key: 'afternoon', label: 'Afternoon', hour: 15, minute: 0 },
  { key: 'evening', label: 'Evening', hour: 19, minute: 0 },
  { key: 'night', label: 'Late', hour: 21, minute: 0 },
];

export const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function startOfDay(d: Date): Date {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
}

/** Whole days from `now`'s date to `day`'s date: 0 is today, 1 tomorrow, -1 yesterday. */
export function daysFromToday(day: Date, now: Date): number {
  // Rounding absorbs the hour gained or lost when a clock change falls in between.
  return Math.round((startOfDay(day).getTime() - startOfDay(now).getTime()) / 86400000);
}

/** The days a plan can be set for: today and the days after it, each at midnight. */
export function dayOptions(now: Date, count = 21): Date[] {
  return Array.from({ length: count }, (_, i) => new Date(now.getFullYear(), now.getMonth(), now.getDate() + i));
}

/** The Saturday of this week, counting from `now`: today if it is Saturday, otherwise the next one. At midnight. */
export function thisSaturday(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() + ((6 - now.getDay() + 7) % 7));
}

/** "Today", "Tomorrow", "Yesterday", or a short date like "Sat 21 Nov" (with the year if it is not this year). */
export function dayLabel(day: Date, now: Date): string {
  const diff = daysFromToday(day, now);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  const base = `${WEEKDAYS[day.getDay()]} ${day.getDate()} ${MONTHS[day.getMonth()]}`;
  return day.getFullYear() === now.getFullYear() ? base : `${base} ${day.getFullYear()}`;
}

/** "7 PM", "12:30 PM", "12 AM". */
export function timeLabel(d: Date): string {
  const h = d.getHours();
  const m = d.getMinutes();
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'AM' : 'PM'}`;
}

/** How a plan's date is shown everywhere: "Tomorrow, 7 PM" or "Sat 21 Nov, 7 PM". */
export function formatPlan(iso: string, now: Date): string {
  const d = new Date(iso);
  return `${dayLabel(d, now)}, ${timeLabel(d)}`;
}

/** The moment a day and a time of day add up to. */
export function combine(day: Date, slot: TimeSlot): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), slot.hour, slot.minute);
}

/** A time of day as minutes after midnight: 7 PM is 1140. */
export function minutesOf(d: Date): number {
  return d.getHours() * 60 + d.getMinutes();
}

/** The time a slot stands for, as minutes after midnight. */
export function slotMinutes(slot: TimeSlot): number {
  return slot.hour * 60 + slot.minute;
}

/** The moment a day and a time of day (minutes after midnight) add up to. */
export function atTime(day: Date, minutes: number): Date {
  return new Date(day.getFullYear(), day.getMonth(), day.getDate(), Math.floor(minutes / 60), minutes % 60);
}

/** "11:30 AM" for a time given as minutes after midnight. */
export function minutesLabel(minutes: number): string {
  return timeLabel(new Date(2000, 0, 1, Math.floor(minutes / 60), minutes % 60));
}

/** The hours to choose from, in the order a clock has them: 12 first. */
export const CLOCK_HOURS = [12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
/** How far apart the minutes to choose from are. */
export const MINUTE_STEP = 5;
/** The minutes to choose from: on the hour, five past, ten past, and so on to five to. */
export const CLOCK_MINUTES = Array.from({ length: 60 / MINUTE_STEP }, (_, i) => i * MINUTE_STEP);

/** A time of day as a clock shows it: the hour from 1 to 12, the minute, and whether it is after noon. */
export type Clock = { hour: number; minute: number; pm: boolean };

/** A time of day (minutes after midnight) as a clock shows it: 1170 is 7:30 PM, and 0 is 12 AM. */
export function clockOf(minutes: number): Clock {
  const hour24 = Math.floor(minutes / 60) % 24;
  return { hour: hour24 % 12 === 0 ? 12 : hour24 % 12, minute: minutes % 60, pm: hour24 >= 12 };
}

/** The other way round: 7:30 PM is 1170 minutes after midnight. */
export function fromClock(clock: Clock): number {
  return ((clock.hour % 12) + (clock.pm ? 12 : 0)) * 60 + clock.minute;
}

/** The same time with a different hour (1 to 12). The minute, and morning or afternoon, stay. */
export function withHour(minutes: number, hour: number): number {
  return fromClock({ ...clockOf(minutes), hour });
}

/** The same time with a different minute. The hour stays. */
export function withMinute(minutes: number, minute: number): number {
  return fromClock({ ...clockOf(minutes), minute });
}

/** The same time before noon or after it: 7:30 AM and 7:30 PM. */
export function withHalf(minutes: number, pm: boolean): number {
  return fromClock({ ...clockOf(minutes), pm });
}

/** A minute as it stands after the hour: ":05". */
export function minuteLabel(minute: number): string {
  return `:${String(minute).padStart(2, '0')}`;
}

/**
 * The part of the day a time falls in, whatever the exact minute: 11:30 AM is still "Lunch".
 * The small hours count as "Late".
 */
export function slotFor(minutes: number): TimeSlot {
  const key =
    minutes < 5 * 60 ? 'night' : minutes < 11 * 60 + 30 ? 'morning' : minutes < 14 * 60 ? 'lunch' : minutes < 17 * 60 ? 'afternoon' : minutes < 20 * 60 + 30 ? 'evening' : 'night';
  return TIME_SLOTS.find((s) => s.key === key) ?? TIME_SLOTS[0];
}

/** The time slot an existing plan falls on, if it was set to one of them. */
export function slotOf(d: Date): TimeSlot | null {
  return TIME_SLOTS.find((s) => s.hour === d.getHours() && s.minute === d.getMinutes()) ?? null;
}

/**
 * How long until a plan starts, for the pill on its card: "in 3 days" when it is more than a day
 * away, "in 2 h 19 m" under a day, "in 19 m" under an hour. Null once the start time has come.
 */
export function countdown(iso: string, now: Date): string | null {
  const start = new Date(iso);
  // Rounded up, so the last minute reads "in 1 m" and the pill changes exactly at the start time.
  const minutes = Math.ceil((start.getTime() - now.getTime()) / 60000);
  if (minutes <= 0) return null;
  if (minutes >= 24 * 60) {
    const days = Math.max(1, daysFromToday(start, now));
    return `in ${days} ${days === 1 ? 'day' : 'days'}`;
  }
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `in ${m} m`;
  return m === 0 ? `in ${h} h` : `in ${h} h ${m} m`;
}

export function isPast(iso: string, now: Date): boolean {
  return new Date(iso).getTime() < now.getTime();
}

// ---------- Plans that last more than a day ----------
//
// A plan can have a last day as well as a start (`planned_until`, supabase/updates/034-date-ranges.sql).
// It is kept as a moment on that day, and only the day it falls on matters here. A plan without
// one, or whose last day is the day it starts, is a plan of one moment, as every plan used to be.

/** The most days a plan can last. The database cuts anything longer to this. */
export const MAX_PLAN_DAYS = 366;

/** The plan's last day, at midnight, when it lasts more than one day. Null for a plan of one moment. */
export function lastDayOf(start: string, until: string | null | undefined): Date | null {
  if (!until) return null;
  const last = startOfDay(new Date(until));
  return daysFromToday(last, new Date(start)) > 0 ? last : null;
}

/** How many days a plan covers: 1 for a plan of one moment. */
export function spanLength(start: string, until: string | null | undefined): number {
  const last = lastDayOf(start, until);
  return last ? Math.min(MAX_PLAN_DAYS, daysFromToday(last, new Date(start)) + 1) : 1;
}

/** Every day a plan covers, first to last, each at midnight. */
export function planDays(start: string, until: string | null | undefined): Date[] {
  const first = new Date(start);
  return Array.from({ length: spanLength(start, until) }, (_, i) => new Date(first.getFullYear(), first.getMonth(), first.getDate() + i));
}

/**
 * What to save as the last day of a plan that starts at `start` and lasts `length` days: the same
 * time of day on its last day, so it covers the same days in any time zone. Null for one day.
 */
export function untilFor(start: Date, length: number): Date | null {
  const days = Math.min(MAX_PLAN_DAYS, Math.floor(length));
  if (!(days > 1)) return null;
  return new Date(start.getFullYear(), start.getMonth(), start.getDate() + days - 1, start.getHours(), start.getMinutes());
}

/**
 * The furthest back a plan can have started and still be running today: the most days a plan can
 * last, less one. At midnight.
 */
export function furthestStart(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate() - (MAX_PLAN_DAYS - 1));
}


/**
 * Where a plan stands today. "ahead" before its first day, "on" from its first day to its last,
 * with which day of how many today is, and "over" once its last day has gone.
 */
export function spanState(start: string, until: string | null | undefined, now: Date): { state: 'ahead' | 'on' | 'over'; day: number; of: number } {
  const of = spanLength(start, until);
  const day = 1 - daysFromToday(new Date(start), now);
  return { state: day < 1 ? 'ahead' : day > of ? 'over' : 'on', day: Math.min(Math.max(day, 1), of), of };
}

/** A last day as it reads after "to": "Thu 10 Dec", or "today" and "tomorrow" without their capitals. */
function endLabel(last: Date, now: Date): string {
  const label = dayLabel(last, now);
  return Math.abs(daysFromToday(last, now)) <= 1 ? label.toLowerCase() : label;
}

/**
 * Whether a plan starts at no time in particular: on its first day, whenever people get to it.
 * Only a plan that lasts several days can. It is kept as the very start of its first day
 * (12 AM), so the database needs nothing new for it, and on a plan of several days 12 AM and
 * "anytime" are the same thing. A plan of one moment always has its time, 12 AM included.
 *
 * It goes by this device's own clock, like everything here. Someone in another time zone sees
 * the moment the first day began for whoever made the plan, as a time.
 */
export function startsAnytime(start: string, until: string | null | undefined): boolean {
  return lastDayOf(start, until) !== null && minutesOf(new Date(start)) === 0;
}

/** When a plan starts: "Sat 21 Nov, 7 PM", or only "Sat 21 Nov" for one that starts at any time that day. */
export function formatStart(start: string, until: string | null | undefined, now: Date): string {
  return startsAnytime(start, until) ? dayLabel(new Date(start), now) : formatPlan(start, now);
}

/**
 * A plan's dates in full: "Sat 21 Nov, 7 PM", or "Fri 4 Dec, 7 PM to Thu 10 Dec" when it lasts
 * more than a day. One that starts at any time leaves the time out: "Fri 4 Dec to Thu 10 Dec".
 */
export function formatSpan(start: string, until: string | null | undefined, now: Date): string {
  const last = lastDayOf(start, until);
  return last ? `${formatStart(start, until, now)} to ${endLabel(last, now)}` : formatPlan(start, now);
}

/** The same, shorter, for a card: a plan that lasts more than a day leaves its time out. "Fri 4 Dec to Thu 10 Dec". */
export function shortSpan(start: string, until: string | null | undefined, now: Date): string {
  const last = lastDayOf(start, until);
  return last ? `${dayLabel(new Date(start), now)} to ${endLabel(last, now)}` : formatPlan(start, now);
}

/**
 * A plan's dates for somewhere its first day is already on show, such as beside a box with that
 * day in it: only the time for a plan of one moment ("7 PM"), and only the last day for one that
 * lasts several ("to Thu 10 Dec").
 */
export function restOfSpan(start: string, until: string | null | undefined, now: Date): string {
  const last = lastDayOf(start, until);
  return last ? `to ${endLabel(last, now)}` : timeLabel(new Date(start));
}

/**
 * The words on a plan's pill. Until it starts, how long there is to go. Then "Now" for a plan of
 * one moment. One that lasts several days says "Day 3 of 7" while it runs and "Ended" after its
 * last day. `live` is true from the start on, when the pill is drawn in green.
 */
export function planPill(start: string, until: string | null | undefined, now: Date): { words: string; live: boolean } {
  const left = countdown(start, now);
  if (left !== null) return { words: left, live: false };
  if (!lastDayOf(start, until)) return { words: 'Now', live: true };
  const at = spanState(start, until, now);
  return { words: at.state === 'over' ? 'Ended' : `Day ${at.day} of ${at.of}`, live: true };
}

/**
 * Whether the filled "We did it!" is offered, and not the quiet "Did it early": from the start
 * time for a plan of one moment, and from the last day for one that lasts several.
 */
export function finishable(start: string, until: string | null | undefined, now: Date): boolean {
  const last = lastDayOf(start, until);
  return last ? daysFromToday(last, now) <= 0 : countdown(start, now) === null;
}

/** Whether a plan is behind us: its moment has passed, or for one that lasts several days, its last day has. */
export function isOver(start: string, until: string | null | undefined, now: Date): boolean {
  const last = lastDayOf(start, until);
  return last ? daysFromToday(last, now) < 0 : isPast(start, now);
}

/**
 * The plan to name as the group's next one: the soonest that is still to come, or is running now.
 * Failing that, the latest one whose time has passed without being marked as done. Null when
 * nothing has a date.
 */
export function nextPlan<I extends { planned_for: string | null; planned_until?: string | null }>(ideas: I[], now: Date): (I & { planned_for: string }) | null {
  const plans = plannedIdeas(ideas);
  return plans.find((p) => !isOver(p.planned_for, p.planned_until, now)) ?? plans[plans.length - 1] ?? null;
}

/**
 * A plan in a few words, for a group's card on Home: "Mini golf, today 7 PM" or "Ramen night,
 * Sat 21 Nov 7 PM". One that lasts several days and has started says which day it is on:
 * "Krillion battle, day 3 of 7".
 */
export function nextPlanLine(title: string, iso: string, now: Date, until?: string | null): string {
  const d = new Date(iso);
  if (lastDayOf(iso, until)) {
    const at = spanState(iso, until, now);
    if (at.state === 'on' && countdown(iso, now) === null) return `${title}, day ${at.day} of ${at.of}`;
  }
  const day = dayLabel(d, now);
  // "Today", "Tomorrow" and "Yesterday" come mid-sentence here, so they lose their capital.
  const near = Math.abs(daysFromToday(d, now)) <= 1;
  // One that starts at any time on its first day has no time to say.
  return `${title}, ${near ? day.toLowerCase() : day}${startsAnytime(iso, until) ? '' : ` ${timeLabel(d)}`}`;
}

/** The ideas that have a date, soonest first. */
export function plannedIdeas<I extends { planned_for: string | null }>(ideas: I[]): (I & { planned_for: string })[] {
  return ideas
    .filter((i): i is I & { planned_for: string } => Boolean(i.planned_for))
    .sort((a, b) => new Date(a.planned_for).getTime() - new Date(b.planned_for).getTime());
}
