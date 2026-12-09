// The map and time. A group can have thirty ideas of which a few are planned for today, a few for
// tomorrow, and the rest for no day at all. One flat map of all of them answers no question, so
// the map has a row of chips for "when", and a day has a timetable.
//
// These are the rules for that, with no map and no screen in them: which days get a chip, the
// order of a day, its parts, how long a plan is taken to last, the free time between plans, the
// runs of stops that are opened in a maps app together, and the someday ideas near a stop.
//
// Every distance here is a straight line, and the app says so where it shows one. Nothing is
// looked up: it is all worked out from the places and dates the ideas already keep.
//
// See docs/MAPS.md, section 6.

import { dayKey, longDayLabel } from './calendar';
import type { Idea, Member, Reaction } from './data';
import { toPins, type MapPin, type Placed } from './map-pins';
import { TAKES } from './pick';
import { distanceKm, distanceWords, NEARBY_KM, placeOf, shortArea, type Place, type Point } from './places';
import { daysFromToday, minutesLabel, minutesOf, planDays, spanLength, startsAnytime, WEEKDAYS } from './plans';

/** What the "when" row is set to: every idea, the ideas with no date, or one day such as "2026-12-10". */
export type When = 'all' | 'someday' | string;

/** As much of an idea as a day needs. */
export type DayIdea = Pick<Idea, 'id' | 'list_id' | 'title' | 'planned_for'> & { place?: unknown; planned_until?: string | null; takes?: string | null };

// ---------- Which days ----------

/**
 * The day a key such as "2026-12-10" stands for, at midnight on this device, or null for anything
 * that is not a real day. The same rule as `dayOf` in src/lib/free-days.ts, kept here so that
 * these rules stay clear of the database.
 */
export function dayOf(key: unknown): Date | null {
  const parts = typeof key === 'string' ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(key) : null;
  if (!parts) return null;
  const day = new Date(Number(parts[1]), Number(parts[2]) - 1, Number(parts[3]));
  // "2026-02-31" rolls over into March, and so is not a day.
  return dayKey(day) === key ? day : null;
}

/** Whether a "when" is one day, and not "all" or "someday". */
export function isDay(when: When): boolean {
  return dayOf(when) !== null;
}

/** The days a plan covers, as keys. One day for a plan of one moment. Empty for an idea with no date. */
export function daysOf(idea: Pick<DayIdea, 'planned_for' | 'planned_until'>): string[] {
  return idea.planned_for ? planDays(idea.planned_for, idea.planned_until).map(dayKey) : [];
}

/** What a day is called on its chip: "Today", "Tomorrow", or "Thu 10". */
export function chipLabel(key: string, now: Date): string {
  const day = dayOf(key);
  if (!day) return key;
  const off = daysFromToday(day, now);
  if (off === 0) return 'Today';
  if (off === 1) return 'Tomorrow';
  return `${WEEKDAYS[day.getDay()]} ${day.getDate()}`;
}

/** One chip of the "when" row. "All" has no count. */
export type WhenChip = { when: When; label: string; count: number | null };

/**
 * The chips of the "when" row: "All", then each day that has a plan, soonest first, then
 * "Someday" for the ideas with no date. Each but "All" says how many it holds, and a chip that
 * would hold nothing is left out.
 *
 * A day gets a chip when a plan starts on it. Today and tomorrow also get one while a plan of
 * several days is running through them. The days in the middle of a long plan do not each get a
 * chip, or a challenge that lasts a year would fill the row. The plan is still on every day it
 * covers, in whichever of those days has a chip.
 */
export function whenChips(ideas: DayIdea[], now: Date): WhenChip[] {
  const today = dayKey(now);
  const tomorrow = dayKey(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1));
  const days = new Set<string>();
  const counts = new Map<string, number>();
  let someday = 0;
  for (const idea of ideas) {
    const covers = daysOf(idea);
    if (covers.length === 0) {
      someday += 1;
      continue;
    }
    days.add(covers[0]);
    for (const day of covers) {
      if (day === today || day === tomorrow) days.add(day);
      counts.set(day, (counts.get(day) ?? 0) + 1);
    }
  }
  const chips: WhenChip[] = [{ when: 'all', label: 'All', count: null }];
  for (const day of [...days].sort()) chips.push({ when: day, label: chipLabel(day, now), count: counts.get(day) ?? 0 });
  if (someday > 0) chips.push({ when: 'someday', label: 'Someday', count: someday });
  return chips;
}

/** The "when" to show: the one asked for while it still has a chip, and "all" once it does not. */
export function settledWhen(when: When, chips: WhenChip[]): When {
  return chips.some((chip) => chip.when === when) ? when : 'all';
}

// ---------- One day ----------

/** The parts of a day: before noon, noon to 5 PM, and from 5 PM. */
export type Part = 'morning' | 'afternoon' | 'evening';

/** Which part of the day a time is in, as minutes after midnight. */
export function partOf(minutes: number): Part {
  return minutes < 12 * 60 ? 'morning' : minutes < 17 * 60 ? 'afternoon' : 'evening';
}

/** The heading over a part of the day: "Morning", or for today "This morning", "This afternoon" and "Tonight". */
export function partHeading(part: Part | 'anytime', today: boolean): string {
  if (part === 'anytime') return 'Anytime';
  if (today) return part === 'morning' ? 'This morning' : part === 'afternoon' ? 'This afternoon' : 'Tonight';
  return part === 'morning' ? 'Morning' : part === 'afternoon' ? 'Afternoon' : 'Evening';
}

/** A part of the day in the middle of a sentence: "this morning" or "tonight" for today, "the morning" or "the evening" for another day. */
export function partWords(part: Part, today: boolean): string {
  if (today) return part === 'morning' ? 'this morning' : part === 'afternoon' ? 'this afternoon' : 'tonight';
  return part === 'morning' ? 'the morning' : part === 'afternoon' ? 'the afternoon' : 'the evening';
}

/**
 * How long a plan is taken to last, in minutes. A plan has a start and no end, so this goes by
 * its "Good for" tag: an hour or so is 1 hour, a few hours is 3, most of a day is 6, and with no
 * tag it is 2.
 */
export function tookMinutes(takes: string | null | undefined): number {
  return (takes === 'short' ? 1 : takes === 'medium' ? 3 : takes === 'long' ? 6 : 2) * 60;
}

/** How long a stretch between two plans has to be to count as free time, and the hours of the day it is counted in: 8 AM to 11 PM. */
export const FREE_MINUTES = 120;
export const FREE_FROM = 8 * 60;
export const FREE_TO = 23 * 60;

/**
 * The free time between one plan and the next on the same day, as minutes after midnight, or
 * null when there is none worth the name: from when the first is taken to end until the second
 * starts, counted only between 8 AM and 11 PM, and at least two hours long.
 */
export function freeBetween(first: { at: number; takes?: string | null }, next: { at: number }): { from: number; to: number } | null {
  const from = Math.max(first.at + tookMinutes(first.takes), FREE_FROM);
  const to = Math.min(next.at, FREE_TO);
  return to - from >= FREE_MINUTES ? { from, to } : null;
}

/** One plan of a day. */
export type Stop<I extends DayIdea = DayIdea> = {
  idea: I;
  /** Where it is. Null for a plan with no place, which is in the timetable and not on the map. */
  place: Place | null;
  /** When it starts on this day, as minutes after midnight. Null for one with no time of day. */
  at: number | null;
  /** Its number on the map and in the timetable: plans with a time and a place, in order of time. Null for any other. */
  number: number | null;
  /** For a plan of several days: which day of how many this is. */
  span: { day: number; of: number } | null;
  /** Its time has gone by today. It stays, faded, until it is marked as done. */
  past: boolean;
};

/**
 * The plans of one day. Those with no time of day come first: a plan of several days on any day
 * after its first, or one that starts "Anytime". Then the rest in order of time. Two at the same
 * time keep the order the app already gives them (soonest first, as they came), and each has its
 * own number.
 */
export function dayStops<I extends DayIdea>(ideas: I[], key: string, now: Date): Stop<I>[] {
  const today = key === dayKey(now);
  const anytime: Stop<I>[] = [];
  const timed: Stop<I>[] = [];
  for (const idea of ideas) {
    if (!idea.planned_for) continue;
    const covers = daysOf(idea);
    const day = covers.indexOf(key);
    if (day === -1) continue;
    const of = spanLength(idea.planned_for, idea.planned_until);
    const span = of > 1 ? { day: day + 1, of } : null;
    const place = placeOf(idea.place);
    // Only the first day of a plan has its time. From its second day on it is there all day.
    if (day > 0 || startsAnytime(idea.planned_for, idea.planned_until)) {
      anytime.push({ idea, place, at: null, number: null, span, past: false });
      continue;
    }
    const at = minutesOf(new Date(idea.planned_for));
    timed.push({ idea, place, at, number: null, span, past: today && at < minutesOf(now) });
  }
  // Sorting keeps things that are level in the order they came, which is the order the app gives them.
  timed.sort((a, b) => (a.at ?? 0) - (b.at ?? 0) || new Date(a.idea.planned_for ?? 0).getTime() - new Date(b.idea.planned_for ?? 0).getTime());
  let number = 0;
  for (const stop of timed) if (stop.place) stop.number = ++number;
  return [...anytime, ...timed];
}

/** A run of stops with no free time between them: what "Open in Maps" opens as one route, in order of time. */
export type Run<I extends DayIdea = DayIdea> = { stops: Stop<I>[]; part: Part };

/** One line of a day's timetable. */
export type DayRow<I extends DayIdea = DayIdea> =
  /** A heading over a part of the day. `open` is the run that "Open in Maps" beside it opens, for a run that is not the day's last. */
  | { kind: 'part'; key: string; label: string; open: number | null }
  /** A plan. `sub` is the line under its name. */
  | { kind: 'stop'; key: string; stop: Stop<I>; sub: string }
  /** Free time. `before` is the plan it follows, and `part` the part of the day that plan was in. */
  | { kind: 'free'; key: string; label: string; from: number; to: number; before: Stop<I>; part: Part };

/** A stretch of the line that joins a day's stops on the map. It is faint where free time comes between the two. */
export type DayLine = { from: Point; to: Point; faint: boolean };

/** A day, worked out: what its sheet says and what the map draws for it. */
export type DayPlan<I extends DayIdea = DayIdea> = {
  key: string;
  today: boolean;
  /** "Today in Barcelona", "Thursday 10 December". */
  title: string;
  /** "4 plans, in order of time". */
  line: string;
  stops: Stop<I>[];
  rows: DayRow<I>[];
  runs: Run<I>[];
  /** The button at the foot: which run it opens and what it says. Null when no plan of the day has both a time and a place. */
  main: { run: number; label: string } | null;
  lines: DayLine[];
};

/** A day in full: "Today", "Tomorrow", or "Thursday 10 December". */
export function dayTitle(key: string, now: Date): string {
  const day = dayOf(key);
  if (!day) return key;
  const off = daysFromToday(day, now);
  if (off === 0) return 'Today';
  if (off === 1) return 'Tomorrow';
  return longDayLabel(day);
}

/**
 * The place name a day's stops share, such as the city they are all in, or null when they share
 * none: stops in two cities, or places with no area to go by. It is the widest name every one of
 * them has short of the country: the town, not the part of town, so a day spent in one corner of
 * Barcelona is still "in Barcelona". The last part of an area is its country, which is too wide
 * to be worth saying.
 */
export function sharedPlace(places: (Place | null)[]): string | null {
  const parts = places
    .filter((place): place is Place => place !== null && place.area.trim() !== '')
    .map((place) => {
      const all = place.area.split(',').map((part) => part.trim()).filter(Boolean);
      return all.length >= 2 ? all.slice(0, -1) : all;
    });
  if (parts.length === 0) return null;
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  return [...parts[0]].reverse().find((name) => parts.every((other) => other.some((part) => same(part, name)))) ?? null;
}

const takesLabel = (takes: string | null | undefined) => TAKES.find((t) => t.value === takes)?.label ?? null;

/**
 * A day worked out from the group's ideas: its plans in order, its timetable with the parts of
 * the day and the free time between plans, the runs that open together in a maps app, and the
 * line the map draws through its stops. `miles` is whether distances are said in miles.
 */
export function planDay<I extends DayIdea>(ideas: I[], key: string, now: Date, miles: boolean = false): DayPlan<I> {
  const today = key === dayKey(now);
  const stops = dayStops(ideas, key, now);
  const anytime = stops.filter((stop) => stop.at === null);
  const timed = stops.filter((stop): stop is Stop<I> & { at: number } => stop.at !== null);

  // The free time after each plan that has a time, and so where one run ends and the next begins.
  const freeAfter = timed.map((stop, i) => (i + 1 < timed.length ? freeBetween({ at: stop.at, takes: stop.idea.takes }, timed[i + 1]) : null));
  const runOf: number[] = [];
  let run = 0;
  timed.forEach((_, i) => {
    runOf.push(run);
    if (freeAfter[i]) run += 1;
  });
  // A run is only something to open when it has a stop with a place.
  const placedRuns = [...new Set(runOf)].filter((r) => timed.some((stop, i) => runOf[i] === r && stop.place));
  const runs: Run<I>[] = placedRuns.map((r) => {
    const members = timed.filter((stop, i) => runOf[i] === r && stop.place);
    return { stops: members, part: partOf(members[0].at) };
  });
  const last = runs.length - 1;

  const rows: DayRow<I>[] = [];
  if (anytime.length > 0) {
    rows.push({ kind: 'part', key: 'part:anytime', label: partHeading('anytime', today), open: null });
    for (const stop of anytime) rows.push({ kind: 'stop', key: `stop:${stop.idea.id}`, stop, sub: subLine(stop, null, false, miles) });
  }
  let heading: string | null = null;
  timed.forEach((stop, i) => {
    const part = partOf(stop.at);
    // A heading where the part of the day changes, and after free time, where a new run begins.
    const fresh = heading !== part || (i > 0 && freeAfter[i - 1] !== null);
    if (fresh) {
      heading = part;
      // A run's own way in is beside the heading it starts under. The day's last run has the button at the foot instead.
      const startsRun = i === 0 || freeAfter[i - 1] !== null;
      const which = startsRun ? placedRuns.indexOf(runOf[i]) : -1;
      rows.push({ kind: 'part', key: `part:${i}`, label: partHeading(part, today), open: which !== -1 && which !== last ? which : null });
    }
    // The next stop to walk to: the next plan with a place, in the same run and the same part of the day.
    const next = timed.slice(i + 1).find((other, off) => other.place && runOf[i + 1 + off] === runOf[i]);
    const near = next && partOf(next.at) === part && !freeAfter[i] ? next : null;
    rows.push({ kind: 'stop', key: `stop:${stop.idea.id}`, stop, sub: subLine(stop, near?.place ?? null, freeAfter[i] !== null, miles) });
    const free = freeAfter[i];
    if (free) rows.push({ kind: 'free', key: `free:${i}`, label: `Free from ${minutesLabel(free.from)} to ${minutesLabel(free.to)}`, from: free.from, to: free.to, before: stop, part });
  });

  // The line on the map joins the numbered stops in order. It is faint where free time comes between two.
  const numbered = timed.map((stop, i) => ({ stop, i })).filter(({ stop }) => stop.place);
  const lines: DayLine[] = [];
  for (let n = 0; n + 1 < numbered.length; n++) {
    const a = numbered[n];
    const b = numbered[n + 1];
    lines.push({ from: at(a.stop.place), to: at(b.stop.place), faint: runOf[a.i] !== runOf[b.i] });
  }

  const shared = sharedPlace(stops.map((stop) => stop.place));
  const title = dayTitle(key, now);
  return {
    key,
    today,
    title: shared ? `${title} in ${shared}` : title,
    line: stops.length === 1 ? '1 plan' : `${stops.length} plans, in order of time`,
    stops,
    rows,
    runs,
    main: runs.length === 0 ? null : { run: last, label: runs.length === 1 ? 'Open the day in Maps' : `Open ${partWords(runs[last].part, today)} in Maps` },
    lines,
  };
}

const at = (place: Place | null): Point => ({ lat: place?.lat ?? 0, lng: place?.lng ?? 0 });

/**
 * The line under a plan's name in the timetable. A plan with no place says so. Otherwise it is
 * how far the next stop is, in a straight line. The last stop before free time says how long it
 * is taken to last, since that is what the free time is counted from. Any other last stop says
 * where it is. A plan of several days says which day this is, first.
 */
function subLine(stop: Stop, next: Place | null, beforeFree: boolean, miles: boolean): string {
  const day = stop.span ? `Day ${stop.span.day} of ${stop.span.of}` : null;
  let rest: string | null;
  if (!stop.place) rest = 'No place yet';
  else if (next) rest = `${distanceWords(distanceKm(stop.place, next), miles)} to the next stop`;
  else if (beforeFree && takesLabel(stop.idea.takes)) rest = takesLabel(stop.idea.takes);
  else rest = shortArea(stop.place.area).split(',')[0].trim() || takesLabel(stop.idea.takes);
  return [day, rest].filter(Boolean).join(' · ');
}

/** The stops of a run as a maps app wants them: the places, in order of time. */
export function runPlaces(run: Run): Place[] {
  return run.stops.map((stop) => stop.place).filter((place): place is Place => place !== null);
}

// ---------- A day in a few words ----------

/**
 * A day in a few words, for its row on the "All" sheet: "9 AM, then 7 PM to late", "Both in the
 * afternoon", "Anytime". Plans with no free time between them are said together, by when the
 * first and the last of them start, and a last one at 10 PM or after is "late".
 */
export function dayWords(stops: Stop[]): string {
  const timed = stops.filter((stop): stop is Stop & { at: number } => stop.at !== null);
  const loose = stops.length - timed.length;
  if (timed.length === 0) return 'Anytime';
  const groups: (Stop & { at: number })[][] = [[timed[0]]];
  for (let i = 1; i < timed.length; i++) {
    if (freeBetween({ at: timed[i - 1].at, takes: timed[i - 1].idea.takes }, timed[i])) groups.push([timed[i]]);
    else groups[groups.length - 1].push(timed[i]);
  }
  const parts = new Set(timed.map((stop) => partOf(stop.at)));
  let words: string;
  if (groups.length === 1 && timed.length > 1 && parts.size === 1) {
    words = `${timed.length === 2 ? 'Both' : 'All'} in ${partWords(partOf(timed[0].at), false)}`;
  } else {
    words = groups
      .map((group) => {
        const first = minutesLabel(group[0].at);
        const end = group[group.length - 1].at;
        if (group.length === 1 || end === group[0].at) return first;
        return `${first} to ${end >= 22 * 60 ? 'late' : minutesLabel(end)}`;
      })
      .join(', then ');
  }
  return loose > 0 ? `${words}, and ${loose === 1 ? 'one' : loose} at any time` : words;
}

// ---------- Filling free time ----------

/** The most someday ideas offered for a stretch of free time. */
export const MOST_NEARBY = 5;

/** A someday idea near a stop, with how far it is in a straight line. */
export type Nearby<I extends DayIdea = DayIdea> = { idea: I; place: Place; km: number };

/**
 * The someday ideas near a stop, to fill free time with: ideas with no date and a place within a
 * short walk of it, nearest first, five at most. Any idea someone has said "Eh" to is left out,
 * as "Pick for us" leaves it out. `canPlan` says whether an idea is one that can be given a date
 * at all: something on a checklist cannot.
 */
export function nearbySomeday<I extends DayIdea>(stop: Point, ideas: I[], reactions: Reaction[], canPlan: (idea: I) => boolean = () => true, km: number = NEARBY_KM): Nearby<I>[] {
  const found: Nearby<I>[] = [];
  for (const idea of ideas) {
    if (idea.planned_for || !canPlan(idea)) continue;
    const place = placeOf(idea.place);
    if (!place) continue;
    if (reactions.some((r) => r.idea_id === idea.id && r.emoji === '👎')) continue;
    const far = distanceKm(stop, place);
    if (far <= km) found.push({ idea, place, km: far });
  }
  return found.sort((a, b) => a.km - b.km).slice(0, MOST_NEARBY);
}

/** "3 someday ideas are near your morning stop", or null when there are none. */
export function somedayNearWords(count: number, part: Part): string | null {
  if (count === 0) return null;
  return `${count === 1 ? '1 someday idea is' : `${count} someday ideas are`} near your ${part} stop`;
}

/** The line under a nearby idea's name: "0.6 km away · An hour or so · 3 are in". */
export function nearbyLine(found: Nearby, members: Member[], reactions: Reaction[], miles: boolean = false): string {
  const here = new Set(members.map((m) => m.user_id));
  const ups = new Set(reactions.filter((r) => r.idea_id === found.idea.id && r.emoji === '👍' && here.has(r.user_id)).map((r) => r.user_id)).size;
  const everyone = members.length > 1 && ups === members.length;
  const who = everyone ? 'All in' : ups === 0 ? null : ups === 1 ? '1 is in' : `${ups} are in`;
  return [`${distanceWords(found.km, miles)} away`, takesLabel(found.idea.takes), who].filter(Boolean).join(' · ');
}

// ---------- One plan among the others of its day ----------

const ordinal = (n: number) => {
  const tens = n % 100;
  if (tens >= 11 && tens <= 13) return `${n}th`;
  return `${n}${n % 10 === 1 ? 'st' : n % 10 === 2 ? 'nd' : n % 10 === 3 ? 'rd' : 'th'}`;
};

/**
 * Where a plan comes among the plans of its first day: "2nd of 3 plans that day". Null when it
 * is the only one, when it has no time of day, or when the idea has no date.
 */
export function placeInDay<I extends DayIdea>(idea: I, ideas: I[], now: Date): string | null {
  const key = daysOf(idea)[0];
  if (!key) return null;
  const timed = dayStops(ideas, key, now).filter((stop) => stop.at !== null);
  const where = timed.findIndex((stop) => stop.idea.id === idea.id);
  if (where === -1 || timed.length < 2) return null;
  return `${ordinal(where + 1)} of ${timed.length} plans that day`;
}

// ---------- A day on the map ----------

/**
 * The pins for one day. That day's plans with a time are numbered stops, each with its time. A
 * plan of the day with no time of day is a ringed daisy with no number. Every other idea shrinks
 * to a small faded dot in its list's colour, and stays on the map so free time can be filled from
 * it. The ideas in `marked` are the exception: someday ideas offered for a stretch of free time,
 * which are drawn as ringed daisies so they can be found.
 */
export function dayPins<I extends DayIdea & Pick<Idea, 'title'>>(plan: DayPlan<I>, placed: Placed<I>[], lists: { id: string; name?: string | null; icon?: string | null; color?: string | null }[], now: Date, marked: ReadonlySet<string> = new Set()): MapPin[] {
  const stops = new Map(plan.stops.map((stop) => [stop.idea.id, stop]));
  return toPins(placed, lists, now).map((pin) => {
    const stop = stops.get(pin.id);
    if (stop?.number && stop.at !== null) return { ...pin, planned: false, tag: null, kind: 'stop' as const, number: stop.number, time: minutesLabel(stop.at), faded: stop.past };
    if (stop) return { ...pin, planned: true, tag: null };
    if (marked.has(pin.id)) return { ...pin, planned: false, tag: null, marked: true };
    return { ...pin, planned: false, tag: null, kind: 'dot' as const };
  });
}

/** The ids of the pins a day's map is fitted to: its plans, not the dots round them. */
export function dayPinIds(plan: DayPlan): string[] {
  return plan.stops.filter((stop) => stop.place).map((stop) => stop.idea.id);
}
