import {
  atTime,
  CLOCK_HOURS,
  CLOCK_MINUTES,
  clockOf,
  combine,
  fromClock,
  minuteLabel,
  withHalf,
  withHour,
  withMinute,
  dayLabel,
  furthestStart,
  finishable,
  formatSpan,
  formatStart,
  startsAnytime,
  isOver,
  lastDayOf,
  MAX_PLAN_DAYS,
  planDays,
  planPill,
  restOfSpan,
  shortSpan,
  spanLength,
  spanState,
  untilFor,
  dayOptions,
  daysFromToday,
  formatPlan,
  countdown,
  isPast,
  nextPlan,
  nextPlanLine,
  thisSaturday,
  minutesLabel,
  minutesOf,
  plannedIdeas,
  slotFor,
  slotMinutes,
  slotOf,
  TIME_SLOTS,
  timeLabel,
} from '../plans';

// Dates are built from local parts (year, month index, day, hour, minute), so these tests
// give the same result in any time zone. "Now" is Saturday 14 November 2026, 3:30 PM.
const now = new Date(2026, 10, 14, 15, 30);
const slot = (key: string) => TIME_SLOTS.find((s) => s.key === key)!;

describe('picking an exact time', () => {
  it('turns a time into minutes after midnight and back into a moment', () => {
    expect(minutesOf(new Date(2026, 10, 14, 19, 0))).toBe(1140);
    expect(slotMinutes(slot('lunch'))).toBe(750);
    expect(atTime(new Date(2026, 10, 21), 11 * 60 + 30)).toEqual(new Date(2026, 10, 21, 11, 30));
  });

  it('labels a time', () => {
    expect(minutesLabel(11 * 60 + 30)).toBe('11:30 AM');
    expect(minutesLabel(19 * 60)).toBe('7 PM');
    expect(minutesLabel(0)).toBe('12 AM');
  });

  it('reads a time as a clock shows it', () => {
    expect(clockOf(19 * 60 + 30)).toEqual({ hour: 7, minute: 30, pm: true });
    expect(clockOf(9 * 60 + 5)).toEqual({ hour: 9, minute: 5, pm: false });
    // Midnight and noon are both 12.
    expect(clockOf(0)).toEqual({ hour: 12, minute: 0, pm: false });
    expect(clockOf(12 * 60)).toEqual({ hour: 12, minute: 0, pm: true });
    expect(clockOf(23 * 60 + 59)).toEqual({ hour: 11, minute: 59, pm: true });
  });

  it('and turns a clock back into the same time, for every minute of the day', () => {
    for (let minutes = 0; minutes < 24 * 60; minutes++) expect(fromClock(clockOf(minutes))).toBe(minutes);
  });

  it('changes the hour and keeps the minute and the half of the day', () => {
    expect(withHour(19 * 60 + 30, 9)).toBe(21 * 60 + 30);
    expect(withHour(7 * 60 + 15, 11)).toBe(11 * 60 + 15);
    // 12 in the morning is midnight, and 12 in the afternoon is noon.
    expect(withHour(7 * 60 + 15, 12)).toBe(15);
    expect(withHour(19 * 60, 12)).toBe(12 * 60);
  });

  it('changes the minute and keeps the hour', () => {
    expect(withMinute(19 * 60, 45)).toBe(19 * 60 + 45);
    expect(withMinute(19 * 60 + 45, 0)).toBe(19 * 60);
    expect(withMinute(0, 55)).toBe(55);
  });

  it('moves a time to the morning or the afternoon', () => {
    expect(withHalf(19 * 60 + 30, false)).toBe(7 * 60 + 30);
    expect(withHalf(7 * 60 + 30, true)).toBe(19 * 60 + 30);
    expect(withHalf(7 * 60 + 30, false)).toBe(7 * 60 + 30);
    expect(withHalf(12 * 60, false)).toBe(0);
    expect(withHalf(0, true)).toBe(12 * 60);
  });

  it('never leaves the day, whatever is chosen', () => {
    for (const hour of CLOCK_HOURS) {
      for (const minute of CLOCK_MINUTES) {
        for (const pm of [false, true]) {
          const time = withHalf(withMinute(withHour(19 * 60, hour), minute), pm);
          expect(time).toBeGreaterThanOrEqual(0);
          expect(time).toBeLessThan(24 * 60);
          expect(clockOf(time)).toEqual({ hour, minute, pm });
        }
      }
    }
  });

  it('offers every hour of a clock, 12 first, and every fifth minute', () => {
    expect(CLOCK_HOURS).toEqual([12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    expect(CLOCK_MINUTES).toEqual([0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]);
    expect(minuteLabel(0)).toBe(':00');
    expect(minuteLabel(5)).toBe(':05');
    expect(minuteLabel(45)).toBe(':45');
  });

  it('has every shortcut on a minute that can be chosen', () => {
    for (const s of TIME_SLOTS) expect(CLOCK_MINUTES).toContain(s.minute);
  });

  it('knows which part of the day a time is in, whatever the minute', () => {
    expect(slotFor(8 * 60).key).toBe('morning');
    expect(slotFor(11 * 60 + 15).key).toBe('morning');
    expect(slotFor(11 * 60 + 30).key).toBe('lunch');
    expect(slotFor(13 * 60 + 45).key).toBe('lunch');
    expect(slotFor(14 * 60).key).toBe('afternoon');
    expect(slotFor(17 * 60).key).toBe('evening');
    expect(slotFor(20 * 60 + 30).key).toBe('night');
    expect(slotFor(2 * 60).key).toBe('night');
  });

  it('puts each shortcut in its own part of the day', () => {
    for (const s of TIME_SLOTS) expect(slotFor(slotMinutes(s)).key).toBe(s.key);
  });
});

describe('dayOptions', () => {
  it('starts today at midnight and runs forward one day at a time', () => {
    const days = dayOptions(now, 3);
    expect(days).toEqual([new Date(2026, 10, 14), new Date(2026, 10, 15), new Date(2026, 10, 16)]);
  });

  it('offers three weeks by default and rolls over the end of the month', () => {
    const days = dayOptions(now);
    expect(days).toHaveLength(21);
    expect(days[20]).toEqual(new Date(2026, 11, 4));
  });
});

describe('daysFromToday', () => {
  it('counts calendar days, not 24-hour periods', () => {
    expect(daysFromToday(new Date(2026, 10, 14, 23, 59), now)).toBe(0);
    expect(daysFromToday(new Date(2026, 10, 15, 0, 1), now)).toBe(1);
    expect(daysFromToday(new Date(2026, 10, 13, 23, 0), now)).toBe(-1);
  });

  it('is not thrown off by a clock change in between', () => {
    // Clocks change in late March and early November in many time zones.
    expect(daysFromToday(new Date(2026, 3, 5), new Date(2026, 2, 5, 12))).toBe(31);
    expect(daysFromToday(new Date(2026, 10, 5), new Date(2026, 9, 5, 12))).toBe(31);
  });
});

describe('dayLabel', () => {
  it('names today, tomorrow and yesterday', () => {
    expect(dayLabel(new Date(2026, 10, 14), now)).toBe('Today');
    expect(dayLabel(new Date(2026, 10, 15), now)).toBe('Tomorrow');
    expect(dayLabel(new Date(2026, 10, 13), now)).toBe('Yesterday');
  });

  it('gives other days a short date', () => {
    expect(dayLabel(new Date(2026, 10, 21), now)).toBe('Sat 21 Nov');
    expect(dayLabel(new Date(2026, 10, 2), now)).toBe('Mon 2 Nov');
  });

  it('adds the year when it is not this year', () => {
    expect(dayLabel(new Date(2027, 0, 9), now)).toBe('Sat 9 Jan 2027');
  });
});

describe('timeLabel', () => {
  it('uses a 12-hour clock and leaves out :00', () => {
    expect(timeLabel(new Date(2026, 10, 14, 19, 0))).toBe('7 PM');
    expect(timeLabel(new Date(2026, 10, 14, 12, 30))).toBe('12:30 PM');
    expect(timeLabel(new Date(2026, 10, 14, 0, 5))).toBe('12:05 AM');
    expect(timeLabel(new Date(2026, 10, 14, 10, 0))).toBe('10 AM');
  });
});

describe('combine / slotOf / formatPlan', () => {
  it('puts a time of day onto a day', () => {
    expect(combine(new Date(2026, 10, 21), slot('evening'))).toEqual(new Date(2026, 10, 21, 19, 0));
    expect(combine(new Date(2026, 10, 21), slot('lunch'))).toEqual(new Date(2026, 10, 21, 12, 30));
  });

  it('finds the slot of a plan again, so changing a plan starts from its current time', () => {
    for (const s of TIME_SLOTS) {
      expect(slotOf(combine(new Date(2026, 10, 21), s))).toBe(s);
    }
    expect(slotOf(new Date(2026, 10, 21, 8, 15))).toBeNull();
  });

  it('formats a saved plan the way the app shows it', () => {
    const saved = (d: Date) => d.toISOString();
    expect(formatPlan(saved(combine(new Date(2026, 10, 15), slot('evening'))), now)).toBe('Tomorrow, 7 PM');
    expect(formatPlan(saved(combine(new Date(2026, 10, 21), slot('lunch'))), now)).toBe('Sat 21 Nov, 12:30 PM');
  });
});

describe('isPast', () => {
  it('is true only for a moment before now', () => {
    expect(isPast(new Date(2026, 10, 14, 15, 29).toISOString(), now)).toBe(true);
    expect(isPast(new Date(2026, 10, 14, 15, 31).toISOString(), now)).toBe(false);
  });
});

describe('plannedIdeas', () => {
  it('keeps only ideas with a date, soonest first', () => {
    const at = (day: number) => new Date(2026, 10, day, 19, 0).toISOString();
    const ideas = [
      { id: 'later', planned_for: at(28) },
      { id: 'no-date', planned_for: null },
      { id: 'sooner', planned_for: at(16) },
      { id: 'overdue', planned_for: at(10) },
    ];
    expect(plannedIdeas(ideas).map((i) => i.id)).toEqual(['overdue', 'sooner', 'later']);
  });

  it('does not reorder the list it was given', () => {
    const ideas = [
      { id: 'b', planned_for: new Date(2026, 10, 20).toISOString() },
      { id: 'a', planned_for: new Date(2026, 10, 15).toISOString() },
    ];
    plannedIdeas(ideas);
    expect(ideas.map((i) => i.id)).toEqual(['b', 'a']);
  });
});

describe('countdown', () => {
  const now = new Date(2026, 10, 18, 16, 41);
  const at = (...when: [number, number, number, number, number]) => new Date(...when).toISOString();

  it('counts in days when the plan is more than a day away', () => {
    expect(countdown(at(2026, 10, 21, 19, 0), now)).toBe('in 3 days');
    expect(countdown(at(2026, 10, 19, 19, 0), now)).toBe('in 1 day');
  });

  it('counts in hours and minutes under a day', () => {
    expect(countdown(at(2026, 10, 18, 19, 0), now)).toBe('in 2 h 19 m');
    expect(countdown(at(2026, 10, 18, 18, 41), now)).toBe('in 2 h');
    expect(countdown(at(2026, 10, 19, 9, 0), now)).toBe('in 16 h 19 m');
  });

  it('counts in minutes under an hour', () => {
    expect(countdown(at(2026, 10, 18, 17, 0), now)).toBe('in 19 m');
    expect(countdown(new Date(now.getTime() + 20000).toISOString(), now)).toBe('in 1 m');
  });

  it('has nothing to count once the start time has come', () => {
    expect(countdown(now.toISOString(), now)).toBeNull();
    expect(countdown(at(2026, 10, 17, 19, 0), now)).toBeNull();
  });
});

describe('nextPlan', () => {
  const now = new Date(2026, 10, 18, 16, 41);
  const plan = (id: string, ...when: [number, number, number, number, number]) => ({ id, planned_for: new Date(...when).toISOString() });

  it('is the soonest plan still to come', () => {
    const ideas = [plan('later', 2026, 10, 21, 19, 0), plan('overdue', 2026, 10, 17, 19, 0), plan('tonight', 2026, 10, 18, 19, 0), { id: 'no date', planned_for: null }];
    expect(nextPlan(ideas, now)?.id).toBe('tonight');
  });

  it('falls back to the latest plan whose time has passed', () => {
    const ideas = [plan('older', 2026, 10, 10, 19, 0), plan('overdue', 2026, 10, 17, 19, 0)];
    expect(nextPlan(ideas, now)?.id).toBe('overdue');
  });

  it('is nothing when no idea has a date', () => {
    expect(nextPlan([{ id: 'a', planned_for: null }], now)).toBeNull();
    expect(nextPlan([], now)).toBeNull();
  });
});

describe('nextPlanLine', () => {
  const now = new Date(2026, 10, 18, 16, 41);

  it('says today and tomorrow in small letters', () => {
    expect(nextPlanLine('Mini golf', new Date(2026, 10, 18, 19, 0).toISOString(), now)).toBe('Mini golf, today 7 PM');
    expect(nextPlanLine('Brunch', new Date(2026, 10, 19, 10, 30).toISOString(), now)).toBe('Brunch, tomorrow 10:30 AM');
  });

  it('gives the date for anything further off', () => {
    expect(nextPlanLine('Ramen night', new Date(2026, 10, 21, 19, 0).toISOString(), now)).toBe('Ramen night, Sat 21 Nov 7 PM');
  });
});

describe('plans that last more than a day', () => {
  // Friday 4 December 2026 at 7 PM to Thursday 10 December: a week.
  const start = new Date(2026, 11, 4, 19, 0).toISOString();
  const until = new Date(2026, 11, 10, 19, 0).toISOString();
  const on = (day: number, hour = 12, minute = 0) => new Date(2026, 11, day, hour, minute);

  it('has a last day only when that is a later day than the start', () => {
    expect(lastDayOf(start, until)).toEqual(new Date(2026, 11, 10));
    expect(lastDayOf(start, null)).toBeNull();
    expect(lastDayOf(start, undefined)).toBeNull();
    // Later the same day is still one day.
    expect(lastDayOf(start, new Date(2026, 11, 4, 23, 30).toISOString())).toBeNull();
    expect(lastDayOf(start, new Date(2026, 11, 1, 19, 0).toISOString())).toBeNull();
  });

  it('counts its days, first and last included', () => {
    expect(spanLength(start, until)).toBe(7);
    expect(spanLength(start, null)).toBe(1);
    expect(spanLength(start, new Date(2026, 11, 5, 9, 0).toISOString())).toBe(2);
    expect(spanLength(start, new Date(2030, 0, 1).toISOString())).toBe(MAX_PLAN_DAYS);
  });

  it('lists every day it covers, each at midnight', () => {
    expect(planDays(start, until)).toEqual([4, 5, 6, 7, 8, 9, 10].map((d) => new Date(2026, 11, d)));
    expect(planDays(start, null)).toEqual([new Date(2026, 11, 4)]);
    // Over the end of a month and of a year.
    expect(planDays(new Date(2026, 11, 30, 10, 0).toISOString(), new Date(2027, 0, 2, 10, 0).toISOString())).toEqual([new Date(2026, 11, 30), new Date(2026, 11, 31), new Date(2027, 0, 1), new Date(2027, 0, 2)]);
  });

  it('works out what to save as the last day: the same time on the last of its days', () => {
    expect(untilFor(new Date(2026, 11, 4, 19, 0), 7)).toEqual(new Date(2026, 11, 10, 19, 0));
    expect(untilFor(new Date(2026, 11, 4, 19, 0), 2)).toEqual(new Date(2026, 11, 5, 19, 0));
    expect(untilFor(new Date(2026, 11, 4, 19, 0), 1)).toBeNull();
    expect(untilFor(new Date(2026, 11, 4, 19, 0), 0)).toBeNull();
    // And back again: what is saved gives the same number of days.
    const saved = untilFor(new Date(2026, 11, 4, 19, 0), 14);
    expect(spanLength(start, saved?.toISOString())).toBe(14);
    expect(spanLength(start, untilFor(new Date(2026, 11, 4, 19, 0), 5000)?.toISOString())).toBe(MAX_PLAN_DAYS);
  });

  it('can have started already, as long as its last day is today or later', () => {
    const now = on(10, 16);
    // Started on a day that has gone, with today as its last day, it is not over.
    const first = new Date(2026, 11, 2, 19, 0);
    const until = untilFor(first, 9);
    expect(lastDayOf(first.toISOString(), until?.toISOString())).toEqual(new Date(2026, 11, 10));
    expect(isOver(first.toISOString(), until?.toISOString(), now)).toBe(false);
    // With yesterday as its last day, it is.
    expect(isOver(first.toISOString(), untilFor(first, 8)?.toISOString(), now)).toBe(true);
  });

  it('reaches back as far as a plan that is still running could have started', () => {
    const now = on(10, 16);
    const far = furthestStart(now);
    expect(daysFromToday(far, now)).toBe(-(MAX_PLAN_DAYS - 1));
    // The longest plan there is, started then, ends today.
    expect(lastDayOf(far.toISOString(), untilFor(far, MAX_PLAN_DAYS)?.toISOString())).toEqual(new Date(2026, 11, 10));
  });

  it('says where a plan stands today', () => {
    expect(spanState(start, until, on(3))).toEqual({ state: 'ahead', day: 1, of: 7 });
    expect(spanState(start, until, on(4, 8))).toEqual({ state: 'on', day: 1, of: 7 });
    expect(spanState(start, until, on(6))).toEqual({ state: 'on', day: 3, of: 7 });
    expect(spanState(start, until, on(10, 23))).toEqual({ state: 'on', day: 7, of: 7 });
    expect(spanState(start, until, on(11, 0))).toEqual({ state: 'over', day: 7, of: 7 });
    expect(spanState(start, null, on(4))).toEqual({ state: 'on', day: 1, of: 1 });
  });

  it('writes its dates in full, and shorter for a card', () => {
    const now = on(1);
    expect(formatSpan(start, until, now)).toBe('Fri 4 Dec, 7 PM to Thu 10 Dec');
    expect(shortSpan(start, until, now)).toBe('Fri 4 Dec to Thu 10 Dec');
    expect(shortSpan(start, until, on(4))).toBe('Today to Thu 10 Dec');
    // A last day that is today or tomorrow comes mid-sentence, so it loses its capital.
    expect(shortSpan(start, until, on(10))).toBe('Fri 4 Dec to today');
    expect(formatSpan(start, until, on(9))).toBe('Fri 4 Dec, 7 PM to tomorrow');
    expect(shortSpan(start, until, on(11))).toBe('Fri 4 Dec to yesterday');
    // A plan of one moment reads as it always has.
    expect(formatSpan(start, null, now)).toBe('Fri 4 Dec, 7 PM');
    expect(shortSpan(start, null, now)).toBe('Fri 4 Dec, 7 PM');
  });

  it('can leave its first day out, for a card that shows that day in a box', () => {
    expect(restOfSpan(start, until, on(1))).toBe('to Thu 10 Dec');
    expect(restOfSpan(start, until, on(9))).toBe('to tomorrow');
    expect(restOfSpan(start, until, on(10))).toBe('to today');
    // A plan of one moment has only its time left to say.
    expect(restOfSpan(start, null, on(1))).toBe('7 PM');
    expect(restOfSpan(start, undefined, on(4))).toBe('7 PM');
  });

  it('counts down on its pill, then says which day it is, then that it has ended', () => {
    expect(planPill(start, until, on(1))).toEqual({ words: 'in 3 days', live: false });
    expect(planPill(start, until, on(4, 17))).toEqual({ words: 'in 2 h', live: false });
    expect(planPill(start, until, on(4, 19))).toEqual({ words: 'Day 1 of 7', live: true });
    expect(planPill(start, until, on(6))).toEqual({ words: 'Day 3 of 7', live: true });
    expect(planPill(start, until, on(10, 23))).toEqual({ words: 'Day 7 of 7', live: true });
    expect(planPill(start, until, on(11))).toEqual({ words: 'Ended', live: true });
    // A plan of one moment still says "Now" from its start.
    expect(planPill(start, null, on(4, 18, 30))).toEqual({ words: 'in 30 m', live: false });
    expect(planPill(start, null, on(5))).toEqual({ words: 'Now', live: true });
  });

  it('offers the filled "We did it!" from the last day, not from the first', () => {
    expect(finishable(start, until, on(6))).toBe(false);
    expect(finishable(start, until, on(10, 0))).toBe(true);
    expect(finishable(start, until, on(12))).toBe(true);
    // A plan of one moment: from its start time.
    expect(finishable(start, null, on(4, 18))).toBe(false);
    expect(finishable(start, null, on(4, 19))).toBe(true);
  });

  it('is behind us once its last day has gone', () => {
    expect(isOver(start, until, on(6))).toBe(false);
    expect(isOver(start, until, on(10, 23))).toBe(false);
    expect(isOver(start, until, on(11, 0))).toBe(true);
    expect(isOver(start, null, on(4, 20))).toBe(true);
    expect(isOver(start, null, on(4, 18))).toBe(false);
  });

  it('is still the group\'s next plan while it runs', () => {
    const ideas = [
      { id: 'battle', planned_for: start, planned_until: until },
      { id: 'tonight', planned_for: new Date(2026, 11, 6, 19, 0).toISOString() },
    ];
    expect(nextPlan(ideas, on(6))?.id).toBe('battle');
    // Once its last day has gone, the next one to come takes over.
    expect(nextPlan([...ideas, { id: 'later', planned_for: new Date(2026, 11, 20, 19, 0).toISOString() }], on(11))?.id).toBe('later');
  });

  it('says which day it is on in the line for Home, once it has started', () => {
    expect(nextPlanLine('Krillion battle', start, on(6), until)).toBe('Krillion battle, day 3 of 7');
    expect(nextPlanLine('Krillion battle', start, on(4, 10), until)).toBe('Krillion battle, today 7 PM');
    expect(nextPlanLine('Krillion battle', start, on(1), until)).toBe('Krillion battle, Fri 4 Dec 7 PM');
    expect(nextPlanLine('Mini golf', start, on(4, 10), null)).toBe('Mini golf, today 7 PM');
  });
});

describe('thisSaturday', () => {
  it('is the Saturday coming, at midnight', () => {
    expect(thisSaturday(new Date(2026, 10, 18, 16, 41))).toEqual(new Date(2026, 10, 21));
    expect(thisSaturday(new Date(2026, 10, 22, 9, 0))).toEqual(new Date(2026, 10, 28));
  });

  it('is today on a Saturday', () => {
    expect(thisSaturday(new Date(2026, 10, 21, 23, 59))).toEqual(new Date(2026, 10, 21));
  });
});

describe('a plan that starts anytime on its first day', () => {
  const now = new Date(2026, 10, 18, 16, 41);
  // Fri 4 Dec to Thu 10 Dec 2026, kept as the very start of the first day.
  const start = new Date(2026, 11, 4, 0, 0).toISOString();
  const until = untilFor(new Date(start), 7)!.toISOString();
  const atSeven = new Date(2026, 11, 4, 19, 0).toISOString();
  const untilSeven = untilFor(new Date(atSeven), 7)!.toISOString();

  it('is a plan of several days that starts as its first day does', () => {
    expect(startsAnytime(start, until)).toBe(true);
    expect(startsAnytime(atSeven, untilSeven)).toBe(false);
    // A minute past is a time like any other.
    expect(startsAnytime(new Date(2026, 11, 4, 0, 5).toISOString(), until)).toBe(false);
  });

  it('is never a plan of one moment, which keeps its time even at 12 AM', () => {
    expect(startsAnytime(start, null)).toBe(false);
    expect(startsAnytime(start, undefined)).toBe(false);
    expect(startsAnytime(start, start)).toBe(false);
    expect(formatSpan(start, null, now)).toBe('Fri 4 Dec, 12 AM');
    expect(formatStart(start, null, now)).toBe('Fri 4 Dec, 12 AM');
  });

  it('keeps the same days as one with a time', () => {
    expect(untilFor(new Date(start), 7)).toEqual(new Date(2026, 11, 10, 0, 0));
    expect(spanLength(start, until)).toBe(7);
    expect(planDays(start, until)).toEqual(planDays(atSeven, untilSeven));
    expect(lastDayOf(start, until)).toEqual(new Date(2026, 11, 10));
  });

  it('leaves the time out wherever its dates are said', () => {
    expect(formatStart(start, until, now)).toBe('Fri 4 Dec');
    expect(formatStart(atSeven, untilSeven, now)).toBe('Fri 4 Dec, 7 PM');
    expect(formatSpan(start, until, now)).toBe('Fri 4 Dec to Thu 10 Dec');
    expect(formatSpan(start, until, new Date(2026, 11, 3, 12, 0))).toBe('Tomorrow to Thu 10 Dec');
    expect(shortSpan(start, until, now)).toBe('Fri 4 Dec to Thu 10 Dec');
    expect(nextPlanLine('Krillion battle', start, now, until)).toBe('Krillion battle, Fri 4 Dec');
    expect(nextPlanLine('Krillion battle', start, new Date(2026, 11, 3, 12, 0), until)).toBe('Krillion battle, tomorrow');
    expect(nextPlanLine('Krillion battle', atSeven, now, untilSeven)).toBe('Krillion battle, Fri 4 Dec 7 PM');
  });

  it('counts down to the start of its first day, and is on day 1 from then', () => {
    expect(planPill(start, until, new Date(2026, 11, 3, 21, 0))).toEqual({ words: 'in 3 h', live: false });
    expect(planPill(start, until, new Date(2026, 11, 4, 0, 0))).toEqual({ words: 'Day 1 of 7', live: true });
    expect(planPill(start, until, new Date(2026, 11, 10, 23, 0))).toEqual({ words: 'Day 7 of 7', live: true });
    expect(nextPlanLine('Krillion battle', start, new Date(2026, 11, 6, 9, 0), until)).toBe('Krillion battle, day 3 of 7');
  });
});
