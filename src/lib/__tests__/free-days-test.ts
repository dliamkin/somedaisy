import type { Member } from '../data';
import {
  addBlock,
  ALL_DAY,
  answeredBy,
  answeredLine,
  answerOf,
  askSummary,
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
  NO_FREE_DAYS,
  realHours,
  resizeBlock,
  sameHours,
  sameTimes,
  saveFreeDays,
  SHADE_FROM,
  SHADE_TO,
  shadeOf,
  SHORTEST,
  snap,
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
  type FreeDays,
  type FreeTime,
} from '../free-days';
import { db } from '../supabase';
import { dark, light } from '../theme';

jest.mock('../supabase', () => ({ db: jest.fn() }));

const member = (id: string): Member => ({ user_id: id, name: id, color: '#fff', photo: null });
const friends = [member('ann'), member('bo'), member('cy'), member('di')];
// A time on the clock as minutes after midnight: at(18) is 6 PM, at(9, 30) is 9:30 AM.
const at = (hour: number, minute: number = 0) => hour * 60 + minute;
const allDay = (day: string): FreeTime => ({ day, ...ALL_DAY });
const between = (day: string, from: number, to: number): FreeTime => ({ day, from, to });
const free = (user: string, ...times: FreeTime[]): FreeDays => ({ idea_id: 'golf', user_id: user, times });
const hours = (from: number, to: number) => ({ from, to });

describe('dayOf', () => {
  it('reads a day back from its name, at midnight on this device', () => {
    expect(dayOf('2026-12-12')).toEqual(new Date(2026, 11, 12));
    expect(dayOf('2028-02-29')).toEqual(new Date(2028, 1, 29));
  });

  it('is nothing for what does not name a day', () => {
    for (const not of ['', 'tomorrow', '2026-12', '2026-13-01', '2026-02-31', '2026-12-12T10:00:00Z', '12/12/2026', undefined, null, 20261212]) {
      expect(dayOf(not)).toBeNull();
    }
  });
});

describe('hours', () => {
  it('are a stretch of one day: whole minutes, the end after the start', () => {
    expect(realHours({ from: 0, to: DAY })).toBe(true);
    expect(realHours({ from: at(18), to: at(22) })).toBe(true);
    for (const not of [{ from: at(22), to: at(18) }, { from: at(18), to: at(18) }, { from: -30, to: at(8) }, { from: at(18), to: DAY + 30 }, { from: 0.5, to: at(8) }, { from: null, to: at(8) }, { from: '0', to: '60' }]) {
      expect(realHours(not)).toBe(false);
    }
  });

  it('are the same when they start and end together', () => {
    expect(sameHours({ from: at(18), to: at(22) }, { from: at(18), to: at(22) })).toBe(true);
    expect(sameHours({ from: at(18), to: at(22) }, { from: at(18), to: at(23) })).toBe(false);
    expect(sameHours(null, null)).toBe(true);
    expect(sameHours(null, ALL_DAY)).toBe(false);
  });

  it('are said in words', () => {
    expect(clockLabel(at(18))).toBe('6 PM');
    expect(clockLabel(at(9, 30))).toBe('9:30 AM');
    expect(clockLabel(at(12))).toBe('12 PM');
    expect(clockLabel(0)).toBe('midnight');
    expect(clockLabel(DAY)).toBe('midnight');
    expect(hoursLabel(ALL_DAY)).toBe('All day');
    expect(hoursLabel(hours(at(18), at(22)))).toBe('6 PM to 10 PM');
    expect(hoursLabel(hours(at(17), DAY))).toBe('5 PM to midnight');
    expect(hoursLabel(hours(0, at(8)))).toBe('Midnight to 8 AM');
  });

  it('go to the nearest half hour, and stay within the day', () => {
    expect(STEP).toBe(30);
    expect(snap(at(18, 10))).toBe(at(18));
    expect(snap(at(18, 20))).toBe(at(18, 30));
    expect(snap(-50)).toBe(0);
    expect(snap(DAY + 200)).toBe(DAY);
  });
});

describe('the stretches of one day', () => {
  const lunch = hours(at(13), at(15));
  const evening = hours(at(18), at(22));

  it('are put in order, and ones that overlap or touch become one', () => {
    expect(tidyBlocks([evening, lunch])).toEqual([lunch, evening]);
    expect(tidyBlocks([hours(at(13), at(16)), hours(at(15), at(18)), evening])).toEqual([hours(at(13), at(22))]);
    expect(tidyBlocks([lunch, hours(at(22), at(18)), lunch])).toEqual([lunch]);
    expect(tidyBlocks([])).toEqual([]);
  });

  it('are the whole day when they add up to it', () => {
    expect(isAllDay([ALL_DAY])).toBe(true);
    expect(isAllDay([hours(0, at(12)), hours(at(12), DAY)])).toBe(true);
    expect(isAllDay([evening])).toBe(false);
    expect(isAllDay([])).toBe(false);
  });

  it('are said in words', () => {
    expect(blocksLabel([ALL_DAY])).toBe('All day');
    expect(blocksLabel([evening])).toBe('6 PM to 10 PM');
    expect(blocksLabel([evening, lunch])).toBe('1 PM to 3 PM and 6 PM to 10 PM');
    expect(blocksLabel([hours(0, at(8)), lunch, evening])).toBe('Midnight to 8 AM, 1 PM to 3 PM and 6 PM to 10 PM');
    expect(blocksLabel([])).toBe('Not free');
  });

  it('gain one of two hours where a time is tapped', () => {
    expect(addBlock([], at(18))).toEqual([hours(at(18), at(20))]);
    expect(addBlock([evening], at(9))).toEqual([hours(at(9), at(11)), evening]);
  });

  it('give a new one only the room there is, and join it to one it touches', () => {
    // An hour and a half before the evening: the new stretch runs up to it and they become one.
    expect(addBlock([evening], at(16, 30))).toEqual([hours(at(16, 30), at(22))]);
    expect(addBlock([lunch, evening], at(15))).toEqual([hours(at(13), at(17)), evening]);
    // At the end of the day there is room for one hour only.
    expect(addBlock([], at(23))).toEqual([hours(at(23), DAY)]);
    // Half an hour before the end: it starts earlier, to make the hour.
    expect(addBlock([], at(23, 30))).toEqual([hours(at(23), DAY)]);
  });

  it('gain nothing where the time is taken already, or there is no room for an hour', () => {
    expect(addBlock([evening], at(19))).toBeNull();
    expect(addBlock([ALL_DAY], at(9))).toBeNull();
    expect(addBlock([hours(at(13), at(15)), hours(at(15, 30), at(18))], at(15))).toBeNull();
  });

  it('have an end moved, to the nearest half hour', () => {
    expect(resizeBlock([lunch, evening], 1, 'from', at(16, 40))).toEqual([lunch, hours(at(16, 30), at(22))]);
    expect(resizeBlock([lunch, evening], 0, 'to', at(16, 10))).toEqual([hours(at(13), at(16)), evening]);
  });

  it('never let the two ends of one come closer than an hour', () => {
    expect(resizeBlock([evening], 0, 'from', at(23))).toEqual([hours(at(21), at(22))]);
    expect(resizeBlock([evening], 0, 'to', at(9))).toEqual([hours(at(18), at(19))]);
    expect(SHORTEST).toBe(60);
  });

  it('stop an end at the stretch beside it and at the ends of the day', () => {
    expect(resizeBlock([lunch, evening], 1, 'from', at(11))).toEqual([lunch, hours(at(15), at(22))]);
    expect(resizeBlock([lunch, evening], 0, 'to', at(20))).toEqual([hours(at(13), at(18)), evening]);
    expect(resizeBlock([evening], 0, 'to', DAY + 300)).toEqual([hours(at(18), DAY)]);
    expect(resizeBlock([evening], 0, 'from', -300)).toEqual([hours(0, at(22))]);
  });

  it('do not let a start be dragged above the first time on show, unless it is there already', () => {
    expect(resizeBlock([evening], 0, 'from', at(3), at(7))).toEqual([hours(at(7), at(22))]);
    expect(resizeBlock([hours(at(5), at(9))], 0, 'from', at(3), at(7))).toEqual([hours(at(5), at(9))]);
    expect(resizeBlock([hours(at(5), at(9))], 0, 'from', at(6), at(7))).toEqual([hours(at(6), at(9))]);
  });

  it('leave everything as it is for a stretch that is not there', () => {
    expect(resizeBlock([evening], 3, 'to', at(23))).toEqual([evening]);
  });
});

describe('what the database keeps, as an answer', () => {
  it('pairs each day with its times', () => {
    expect(answerOf({ idea_id: 'golf', user_id: 'ann', days: ['2026-12-12', '2026-12-13'], starts: [0, at(18)], ends: [DAY, at(22)] })).toEqual(
      free('ann', allDay('2026-12-12'), between('2026-12-13', at(18), at(22))),
    );
  });

  it('reads a day with no times beside it, or times that make no sense, as any time', () => {
    expect(answerOf({ idea_id: 'golf', user_id: 'ann', days: ['2026-12-12', '2026-12-13'], starts: null, ends: null }).times).toEqual([allDay('2026-12-12'), allDay('2026-12-13')]);
    expect(answerOf({ idea_id: 'golf', user_id: 'ann', days: ['2026-12-12', '2026-12-13'], starts: [at(18)], ends: [at(22)] }).times).toEqual([between('2026-12-12', at(18), at(22)), allDay('2026-12-13')]);
    expect(answerOf({ idea_id: 'golf', user_id: 'ann', days: ['2026-12-12'], starts: [at(22)], ends: [at(18)] }).times).toEqual([allDay('2026-12-12')]);
  });

  it('reads no days at all as an answer with none', () => {
    expect(answerOf({ idea_id: 'golf', user_id: 'ann', days: null, starts: null, ends: null })).toEqual(free('ann'));
  });
});

describe('what someone has marked', () => {
  const evening = between('2026-12-12', at(17), DAY);
  const lunch = between('2026-12-12', at(13), at(15));

  it('says when someone is free on a day, in order', () => {
    expect(blocksOn([evening, lunch, allDay('2026-12-13')], '2026-12-12')).toEqual([hours(at(13), at(15)), hours(at(17), DAY)]);
    expect(blocksOn([evening], '2026-12-13')).toEqual([]);
  });

  it('puts stretches on a day in place of what it had, keeping the days in order', () => {
    expect(withBlocks([evening], ['2026-12-05'], [ALL_DAY])).toEqual([allDay('2026-12-05'), evening]);
    expect(withBlocks([evening, lunch], ['2026-12-12'], [hours(at(9), at(11))])).toEqual([between('2026-12-12', at(9), at(11))]);
  });

  it('clears a day when given no stretches', () => {
    expect(withBlocks([allDay('2026-12-05'), evening, lunch], ['2026-12-12'], [])).toEqual([allDay('2026-12-05')]);
    expect(withBlocks([evening], ['2026-12-13'], [])).toEqual([evening]);
  });

  it('copies the same stretches to several days at once', () => {
    const saturdays = ['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-05'];
    expect(withBlocks([evening, allDay('2026-12-25')], saturdays, [hours(at(18), at(22)), hours(at(13), at(15))])).toEqual([
      between('2026-12-05', at(13), at(15)),
      between('2026-12-05', at(18), at(22)),
      between('2026-12-12', at(13), at(15)),
      between('2026-12-12', at(18), at(22)),
      between('2026-12-19', at(13), at(15)),
      between('2026-12-19', at(18), at(22)),
      allDay('2026-12-25'),
    ]);
  });

  it('sends only real days from today on, soonest first, each day tidied', () => {
    const sent = tidyTimes(
      [
        between('2026-12-12', at(18), at(22)),
        allDay('2026-12-03'),
        allDay('2026-12-02'),
        between('2026-12-12', at(13), at(15)),
        between('2026-12-12', at(21), at(23)),
        allDay('nonsense'),
        allDay('2026-02-31'),
        between('2026-12-20', at(22), at(18)),
      ],
      '2026-12-03',
    );
    expect(sent).toEqual([allDay('2026-12-03'), between('2026-12-12', at(13), at(15)), between('2026-12-12', at(18), at(23))]);
  });

  it('tells whether two lists hold the same stretches on the same days', () => {
    expect(sameTimes([evening, allDay('2026-12-05')], [allDay('2026-12-05'), evening, evening])).toBe(true);
    expect(sameTimes([], [])).toBe(true);
    expect(sameTimes([evening], [])).toBe(false);
    expect(sameTimes([evening], [evening, lunch])).toBe(false);
  });
});

describe('weekdayKeys', () => {
  // December 2026 starts on a Tuesday. Its Saturdays are the 5th, 12th, 19th and 26th.
  const december = { year: 2026, month: 11 };

  it('gives every one of a weekday in the month', () => {
    expect(weekdayKeys(december, 6, '2026-12-01')).toEqual(['2026-12-05', '2026-12-12', '2026-12-19', '2026-12-26']);
    expect(weekdayKeys(december, 2, '2026-12-01')).toEqual(['2026-12-01', '2026-12-08', '2026-12-15', '2026-12-22', '2026-12-29']);
  });

  it('leaves out the ones that have passed, and keeps today', () => {
    expect(weekdayKeys(december, 6, '2026-12-12')).toEqual(['2026-12-12', '2026-12-19', '2026-12-26']);
    expect(weekdayKeys(december, 6, '2026-12-27')).toEqual([]);
  });
});

describe('who is free together', () => {
  const SAT = '2026-12-12';
  const SUN = '2026-12-13';

  it('counts people free at any time as free together all day, in the order they joined', () => {
    expect(togetherByDay([free('bo', allDay(SAT)), free('ann', allDay(SAT), allDay(SUN))], friends)).toEqual({
      [SAT]: { from: 0, to: DAY, free: ['ann', 'bo'] },
      [SUN]: { from: 0, to: DAY, free: ['ann'] },
    });
  });

  it('finds the stretch of a day that the most people share', () => {
    const answers = [free('ann', allDay(SAT)), free('bo', between(SAT, at(17), DAY)), free('cy', between(SAT, at(18), at(22))), free('di', between(SAT, at(8), at(12)))];
    expect(togetherByDay(answers, friends)[SAT]).toEqual({ from: at(18), to: at(22), free: ['ann', 'bo', 'cy'] });
  });

  it('does not count people whose times only touch, or share less than an hour', () => {
    const touching = [free('ann', between(SAT, at(8), at(12))), free('bo', between(SAT, at(12), at(17)))];
    // One of them alone, and Bo's stretch is the longer.
    expect(togetherByDay(touching, friends)[SAT]).toEqual({ from: at(12), to: at(17), free: ['bo'] });
    const half = [free('ann', between(SAT, at(8), at(12))), free('bo', between(SAT, at(11, 30), at(17)))];
    expect(togetherByDay(half, friends)[SAT].free).toHaveLength(1);
    const hour = [free('ann', between(SAT, at(8), at(12))), free('bo', between(SAT, at(11), at(17)))];
    expect(togetherByDay(hour, friends)[SAT]).toEqual({ from: at(11), to: at(12), free: ['ann', 'bo'] });
    expect(SHORTEST).toBe(60);
  });

  it('between two stretches with as many people, takes the longer, then the earlier', () => {
    const answers = [free('ann', between(SAT, at(8), at(10))), free('bo', between(SAT, at(14), at(20)))];
    expect(togetherByDay(answers, friends)[SAT]).toEqual({ from: at(14), to: at(20), free: ['bo'] });
    const even = [free('ann', between(SAT, at(8), at(10))), free('bo', between(SAT, at(14), at(16)))];
    expect(togetherByDay(even, friends)[SAT]).toEqual({ from: at(8), to: at(10), free: ['ann'] });
  });

  it('leaves out someone who is no longer in the group, and counts nobody twice', () => {
    const answers = [free('ann', allDay(SAT)), free('bo', between(SAT, at(8), at(12)), between(SAT, at(10), at(14))), free('zed', allDay(SAT))];
    expect(togetherByDay(answers, friends)[SAT]).toEqual({ from: at(8), to: at(14), free: ['ann', 'bo'] });
  });

  it('shows what is on a person\'s screen in place of what they saved', () => {
    const answers = [free('ann', allDay(SAT), allDay(SUN)), free('bo', allDay(SAT)), { idea_id: 'ramen', user_id: 'di', times: [allDay('2026-12-20')] }];
    const shown = withMine(answers, 'golf', 'bo', [between(SUN, at(18), at(22))]);
    expect(togetherByDay(shown, friends)).toEqual({
      [SAT]: { from: 0, to: DAY, free: ['ann'] },
      [SUN]: { from: at(18), to: at(22), free: ['ann', 'bo'] },
    });
  });

  it('lays a day out as stretches with the same number of people free, leaving out the empty ones', () => {
    const answers = [free('ann', between(SAT, at(8), at(12))), free('bo', between(SAT, at(10), at(14))), free('cy', between(SAT, at(18), at(22))), free('zed', allDay(SAT))];
    expect(hoursOfDay(answers, friends, SAT)).toEqual([
      { from: at(8), to: at(10), free: 1 },
      { from: at(10), to: at(12), free: 2 },
      { from: at(12), to: at(14), free: 1 },
      { from: at(18), to: at(22), free: 1 },
    ]);
    expect(hoursOfDay(answers, friends, SUN)).toEqual([]);
    expect(hoursOfDay([free('ann', allDay(SAT)), free('bo', allDay(SAT))], friends, SAT)).toEqual([{ from: 0, to: DAY, free: 2 }]);
  });

  it('knows who has answered and who has not, and that no days is an answer', () => {
    const answers = [free('ann', allDay(SAT)), free('bo', allDay(SAT)), free('cy')];
    expect(answeredBy(answers, friends).map((m) => m.user_id)).toEqual(['ann', 'bo', 'cy']);
    expect(waitingOn(answers, friends).map((m) => m.user_id)).toEqual(['di']);
  });

  it('says it in words', () => {
    expect(answeredLine(2, 4)).toBe('2 of 4 answered');
    expect(answeredLine(0, 4)).toBe('0 of 4 answered');
    expect(answeredLine(4, 4)).toBe('Everyone answered');
    expect(answeredLine(2, 2)).toBe('Both answered');
    expect(freeLine(3, 4)).toBe('3 of 4 free');
    expect(freeLine(4, 4)).toBe('Everyone is free');
    expect(freeLine(2, 2)).toBe('Both free');
    expect(freeLine(1, 1)).toBe('1 of 1 free');
  });
});

describe('markedFor', () => {
  const now = new Date(2026, 11, 3, 15, 0);

  it('gathers the days that share the same stretches, soonest first, and says days in a row as one', () => {
    const times = [
      between('2026-12-14', at(18), at(22)),
      allDay('2026-12-12'),
      between('2026-12-15', at(18), at(22)),
      allDay('2026-12-13'),
      between('2026-12-16', at(18), at(22)),
      between('2026-12-21', at(18), at(22)),
      between('2026-12-21', at(13), at(15)),
      between('2026-12-22', at(18), at(22)),
      allDay('2026-12-26'),
    ];
    expect(markedFor(times, now)).toEqual([
      { blocks: [ALL_DAY], days: ['Sat 12 Dec to Sun 13 Dec', 'Sat 26 Dec'], count: 3, first: '2026-12-12' },
      { blocks: [hours(at(18), at(22))], days: ['Mon 14 Dec to Wed 16 Dec', 'Tue 22 Dec'], count: 4, first: '2026-12-14' },
      { blocks: [hours(at(13), at(15)), hours(at(18), at(22))], days: ['Mon 21 Dec'], count: 1, first: '2026-12-21' },
    ]);
  });

  it('says today and tomorrow by name, and carries a run over the end of a month', () => {
    expect(markedFor([allDay('2026-12-03'), allDay('2026-12-04'), allDay('2026-12-31'), allDay('2027-01-01')], now)).toEqual([
      { blocks: [ALL_DAY], days: ['Today to Tomorrow', 'Thu 31 Dec to Fri 1 Jan 2027'], count: 4, first: '2026-12-03' },
    ]);
    expect(markedFor([], now)).toEqual([]);
  });
});

describe('bestDays', () => {
  const all = (...users: string[]) => ({ from: 0, to: DAY, free: users });
  const byDay = {
    '2026-12-01': all('ann', 'bo', 'cy', 'di'),
    '2026-12-19': all('ann', 'bo'),
    '2026-12-12': { from: at(18), to: at(22), free: ['ann', 'bo', 'cy'] },
    '2026-12-13': all('ann', 'bo', 'cy'),
    '2026-12-20': all('ann'),
  };

  it('puts the days most people can make first, and the sooner of two as good as each other', () => {
    expect(bestDays(byDay, '2026-12-03').map((d) => d.key)).toEqual(['2026-12-12', '2026-12-13', '2026-12-19']);
  });

  it('leaves out days that have passed', () => {
    expect(bestDays(byDay, '2026-12-03', 10).map((d) => d.key)).toEqual(['2026-12-12', '2026-12-13', '2026-12-19', '2026-12-20']);
    expect(bestDays({}, '2026-12-03')).toEqual([]);
  });

  it('says who is free on each, and from when to when', () => {
    expect(bestDays(byDay, '2026-12-03', 1)).toEqual([{ key: '2026-12-12', from: at(18), to: at(22), free: ['ann', 'bo', 'cy'] }]);
  });

  it('starts the date page at 7 PM when that suits, and otherwise when people are first free', () => {
    expect(timeToStart(ALL_DAY)).toBe(at(19));
    expect(timeToStart({ from: at(18), to: at(22) })).toBe(at(19));
    expect(timeToStart({ from: at(20), to: DAY })).toBe(at(20));
    expect(timeToStart({ from: at(8), to: at(12) })).toBe(at(8));
    // An hour from 7 PM would run past when they are free.
    expect(timeToStart({ from: at(17), to: at(19, 30) })).toBe(at(17));
  });
});

describe('monthToOpen', () => {
  const now = new Date(2026, 11, 3, 15, 0);

  it('opens on the month of the soonest day anyone is free', () => {
    expect(monthToOpen({ '2027-02-06': 1, '2027-01-09': 1, '2026-11-28': 1 }, now)).toEqual({ year: 2027, month: 0 });
  });

  it('opens on this month when nobody has marked a day still to come', () => {
    expect(monthToOpen({}, now)).toEqual({ year: 2026, month: 11 });
    expect(monthToOpen({ '2026-11-28': 1 }, now)).toEqual({ year: 2026, month: 11 });
  });
});

describe('askSummary', () => {
  const asks = [{ idea_id: 'golf', asked_by: 'ann', created_at: '2026-12-01T10:00:00Z' }];
  const answers = [free('ann', allDay('2026-12-12')), free('bo'), free('zed', allDay('2026-12-12')), { idea_id: 'ramen', user_id: 'cy', times: [] }];

  it('counts the members who have answered about that idea, and says whether this person has', () => {
    expect(askSummary(asks, answers, 'golf', friends, 'bo')).toEqual({ answered: 2, of: 4, mine: true });
    expect(askSummary(asks, answers, 'golf', friends, 'cy')).toEqual({ answered: 2, of: 4, mine: false });
  });

  it('is nothing for an idea nobody is asking about, or where asking is not set up', () => {
    expect(askSummary(asks, answers, 'ramen', friends, 'cy')).toBeNull();
    expect(askSummary(null, answers, 'golf', friends, 'bo')).toBeNull();
  });
});

describe('shadeOf', () => {
  it('leaves a day nobody can make unshaded, and gives the whole colour only when everyone can', () => {
    expect(shadeOf(0, 4)).toEqual({ opacity: 0, full: false });
    expect(shadeOf(4, 4)).toEqual({ opacity: 1, full: true });
    expect(shadeOf(5, 4)).toEqual({ opacity: 1, full: true });
    expect(shadeOf(2, 0)).toEqual({ opacity: 0, full: false });
  });

  it('gets deeper with each person who is free, and never as deep as everyone', () => {
    const steps = [1, 2, 3, 4, 5, 6, 7].map((n) => shadeOf(n, 8).opacity);
    for (let i = 1; i < steps.length; i += 1) expect(steps[i]).toBeGreaterThan(steps[i - 1]);
    expect(steps[0]).toBe(SHADE_FROM);
    expect(steps[steps.length - 1]).toBe(SHADE_TO);
    expect(SHADE_TO).toBeLessThan(1);
  });

  it('spreads a small group’s shades as far apart as they go', () => {
    expect([1, 2, 3].map((n) => shadeOf(n, 4).opacity)).toEqual([SHADE_FROM, (SHADE_FROM + SHADE_TO) / 2, SHADE_TO]);
    expect([1, 2].map((n) => shadeOf(n, 3).opacity)).toEqual([SHADE_FROM, SHADE_TO]);
    expect(shadeOf(1, 2)).toEqual({ opacity: (SHADE_FROM + SHADE_TO) / 2, full: false });
  });

  // The same sums as src/lib/__tests__/theme-test.ts, for a colour laid part-way over another.
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const brightness = (rgb: number[]) => {
    const [r, g, b] = rgb.map((c) => {
      const v = c / 255;
      return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const contrast = (a: number[], b: number[]) => {
    const [hi, lo] = [brightness(a), brightness(b)].sort((x, y) => y - x);
    return (hi + 0.05) / (lo + 0.05);
  };
  const laidOver = (top: string, under: string, opacity: number) => channels(top).map((c, i) => c * opacity + channels(under)[i] * (1 - opacity));

  it('keeps the day\'s number readable on every shade, in light and dark mode', () => {
    for (const c of [light, dark]) {
      for (const opacity of [SHADE_FROM, 0.3, 0.45, SHADE_TO]) {
        expect(contrast(channels(c.text), laidOver(c.button, c.card, opacity))).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(channels(c.onButton), channels(c.button))).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps a day everyone can make apart from one nearly everyone can, and the palest shade apart from none', () => {
    for (const c of [light, dark]) {
      expect(contrast(channels(c.button), laidOver(c.button, c.card, SHADE_TO))).toBeGreaterThanOrEqual(1.5);
      expect(contrast(channels(c.card), laidOver(c.button, c.card, shadeOf(1, 4).opacity))).toBeGreaterThanOrEqual(1.2);
    }
  });
});

describe('saving', () => {
  const client = (answer: { error: { message: string; code?: string } | null }) => {
    const eq = jest.fn(() => Promise.resolve(answer));
    const made = { rpc: jest.fn(() => Promise.resolve(answer)), from: jest.fn(() => ({ delete: jest.fn(() => ({ eq })) })), eq };
    jest.mocked(db).mockReturnValue(made as never);
    return made;
  };

  it('hands every stretch to the database\'s own function, as three lists side by side', async () => {
    const made = client({ error: null });
    await saveFreeDays('golf', [allDay('2026-12-12'), between('2026-12-13', at(13), at(15)), between('2026-12-13', at(18), at(22))]);
    expect(made.rpc).toHaveBeenCalledWith('save_free_times', { p_idea: 'golf', p_days: ['2026-12-12', '2026-12-13', '2026-12-13'], p_starts: [0, at(13), at(18)], p_ends: [DAY, at(15), at(22)] });
  });

  it('names the missing update when the database cannot keep days yet', async () => {
    client({ error: { message: 'Could not find the function', code: 'PGRST202' } });
    await expect(saveFreeDays('golf', [])).rejects.toThrow(NO_FREE_DAYS);
  });

  it('passes on any other refusal in the database\'s words', async () => {
    client({ error: { message: 'That idea is already done' } });
    await expect(saveFreeDays('golf', [])).rejects.toThrow('That idea is already done');
  });

  it('stops the asking by removing it, which takes the days with it', async () => {
    const made = client({ error: null });
    await stopAsking('golf');
    expect(made.from).toHaveBeenCalledWith('date_asks');
    expect(made.eq).toHaveBeenCalledWith('idea_id', 'golf');
  });
});
