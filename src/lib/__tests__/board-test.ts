import {
  boardLine,
  boardOf,
  boardState,
  boardSummary,
  canLog,
  DAILY_KINDS,
  dailyName,
  dailyOf,
  dateOf,
  daysLate,
  entryFor,
  entryWord,
  entryWords,
  formatScore,
  GRACE_DAYS,
  graceLeft,
  lateWords,
  nextRoundTitle,
  parseScore,
  rankWords,
  shortScore,
  standings,
  standingWords,
  toCheckIn,
  todayOn,
  totalWords,
  triesOf,
  type CheckIn,
} from '../board';

// Dates are built from local parts, so these tests give the same result in any time zone.
const iso = (...parts: [number, number, number, number?, number?]) => new Date(...parts).toISOString();

// A week-long battle: Friday 4 December 2026 at 7 PM to Thursday 10 December.
const battle = { id: 'i1', daily: 'score', planned_for: iso(2026, 11, 4, 19, 0), planned_until: iso(2026, 11, 10, 19, 0), done_at: null };
const WEEK = ['2026-12-04', '2026-12-05', '2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'];
const on = (day: number, hour = 12) => new Date(2026, 11, day, hour, 0);
const entry = (user: string, day: string, score: number | null = null, more: Partial<CheckIn> = {}): CheckIn => ({ idea_id: 'i1', user_id: user, day, score, missed: false, note: null, logged_on: day, edited_at: null, ...more });
const miss = (user: string, day: string): CheckIn => entry(user, day, null, { missed: true });

describe('dailyOf', () => {
  it('reads the four kinds of board, and nothing else', () => {
    for (const kind of ['tick', 'score', 'low', 'tries']) expect(dailyOf(kind)).toBe(kind);
    for (const other of [null, undefined, '', 'photo', 1, true]) expect(dailyOf(other)).toBeNull();
  });

  it('has a name for each kind that says what wins, and what it is for', () => {
    expect(DAILY_KINDS.map((kind) => kind.name)).toEqual(['Check-in', 'Highest score wins', 'Lowest score wins', 'Fewest tries']);
    expect(dailyName('tries')).toBe('Fewest tries');
    for (const kind of DAILY_KINDS) expect(kind.about.length).toBeGreaterThan(20);
  });

  it('calls a day\'s entry by the right word for its board', () => {
    expect(entryWord('tick')).toBe('check-in');
    expect(entryWord('score')).toBe('score');
    expect(entryWord('low')).toBe('score');
    expect(entryWord('tries')).toBe('tries');
  });

  it('allows six tries unless the plan says otherwise, from 2 to 20', () => {
    expect(triesOf(null)).toBe(6);
    expect(triesOf(undefined)).toBe(6);
    expect(triesOf(8)).toBe(8);
    for (const odd of [1, 21, 2.5, '8', NaN]) expect(triesOf(odd)).toBe(6);
  });
});

describe('toCheckIn', () => {
  it('turns a score sent as digits into a number, and keeps a tick empty', () => {
    const row = { idea_id: 'i1', user_id: 'ann', note: null, edited_at: null, day: '2026-12-05', logged_on: '2026-12-06' };
    // An entry is a miss only when the database says so. Before update 037 it says nothing.
    expect(toCheckIn({ ...row, score: null }).missed).toBe(false);
    expect(toCheckIn({ ...row, score: null, missed: null }).missed).toBe(false);
    expect(toCheckIn({ ...row, score: null, missed: true }).missed).toBe(true);
    expect(toCheckIn({ ...row, score: '305.50' }).score).toBe(305.5);
    expect(toCheckIn({ ...row, score: 12 }).score).toBe(12);
    expect(toCheckIn({ ...row, score: null }).score).toBeNull();
    expect(toCheckIn({ ...row, score: 'abc' }).score).toBeNull();
  });

  it('keeps only the day of a day', () => {
    const read = toCheckIn({ idea_id: 'i1', user_id: 'ann', note: null, edited_at: null, score: 1, day: '2026-12-05T00:00:00', logged_on: '2026-12-06T00:00:00+00:00' });
    expect([read.day, read.logged_on]).toEqual(['2026-12-05', '2026-12-06']);
  });
});

describe('boardOf', () => {
  it('gives what the plan asks for, and each of its days', () => {
    expect(boardOf(battle)).toEqual({ daily: 'score', days: WEEK, tries: 6 });
    expect(boardOf({ ...battle, daily: 'tick' })?.daily).toBe('tick');
    expect(boardOf({ ...battle, daily: 'tries', daily_max: 8 })).toEqual({ daily: 'tries', days: WEEK, tries: 8 });
  });

  it('is nothing for a plan that asks for nothing, has no date, or lasts one day', () => {
    expect(boardOf({ ...battle, daily: null })).toBeNull();
    expect(boardOf({ ...battle, daily: undefined })).toBeNull();
    expect(boardOf({ ...battle, planned_for: null })).toBeNull();
    expect(boardOf({ ...battle, planned_until: null })).toBeNull();
    expect(boardOf({ ...battle, planned_until: iso(2026, 11, 4, 23, 0) })).toBeNull();
  });
});

describe('dateOf', () => {
  it('is that day at midnight here', () => {
    expect(dateOf('2026-12-05')).toEqual(new Date(2026, 11, 5));
  });
});

describe('boardState', () => {
  it('is ahead before the first day, and running from the first day to the last', () => {
    expect(boardState(WEEK, on(3), false)).toBe('ahead');
    // From the start of the first day, whatever time the plan itself starts.
    expect(boardState(WEEK, on(4, 8), false)).toBe('running');
    expect(boardState(WEEK, on(10, 23), false)).toBe('running');
  });

  it('takes late entries for two days after the last, then closes', () => {
    expect(GRACE_DAYS).toBe(2);
    expect(boardState(WEEK, on(11), false)).toBe('late');
    expect(boardState(WEEK, on(12, 23), false)).toBe('late');
    expect(boardState(WEEK, on(13, 0), false)).toBe('closed');
  });

  it('is closed as soon as the plan is marked as done', () => {
    expect(boardState(WEEK, on(6), true)).toBe('closed');
    expect(boardState([], on(6), false)).toBe('closed');
  });

  it('counts the days late entries are still taken, today included', () => {
    expect(graceLeft(WEEK, on(11))).toBe(2);
    expect(graceLeft(WEEK, on(12))).toBe(1);
    expect(graceLeft(WEEK, on(13))).toBe(0);
  });
});

describe('canLog', () => {
  it('takes today and any day before it, and never a day still to come', () => {
    const now = on(6);
    expect(canLog('2026-12-06', WEEK, now, false)).toBe(true);
    expect(canLog('2026-12-04', WEEK, now, false)).toBe(true);
    expect(canLog('2026-12-07', WEEK, now, false)).toBe(false);
  });

  it('takes a missed day after the last one, until the board closes', () => {
    expect(canLog('2026-12-10', WEEK, on(12), false)).toBe(true);
    expect(canLog('2026-12-05', WEEK, on(12), false)).toBe(true);
    expect(canLog('2026-12-10', WEEK, on(13), false)).toBe(false);
  });

  it('takes nothing before it starts, once it is done, or for a day it does not cover', () => {
    expect(canLog('2026-12-04', WEEK, on(3), false)).toBe(false);
    expect(canLog('2026-12-05', WEEK, on(6), true)).toBe(false);
    expect(canLog('2026-12-03', WEEK, on(6), false)).toBe(false);
  });

  it('says whether today is one of its days', () => {
    expect(todayOn(WEEK, on(6))).toBe('2026-12-06');
    expect(todayOn(WEEK, on(11))).toBeNull();
    expect(todayOn(WEEK, on(3))).toBeNull();
  });
});

describe('late entries', () => {
  it('counts the days between the day an entry is for and the day it was saved', () => {
    expect(daysLate({ day: '2026-12-05', logged_on: '2026-12-05' })).toBe(0);
    expect(daysLate({ day: '2026-12-05', logged_on: '2026-12-06' })).toBe(1);
    expect(daysLate({ day: '2026-11-30', logged_on: '2026-12-03' })).toBe(3);
    // A phone a day ahead of the one reading is not "early".
    expect(daysLate({ day: '2026-12-05', logged_on: '2026-12-04' })).toBe(0);
  });

  it('says so in words', () => {
    expect(lateWords({ day: '2026-12-05', logged_on: '2026-12-05' })).toBeNull();
    expect(lateWords({ day: '2026-12-05', logged_on: '2026-12-06' })).toBe('a day late');
    expect(lateWords({ day: '2026-12-05', logged_on: '2026-12-08' })).toBe('3 days late');
  });
});

describe('entryFor', () => {
  it("finds one person's entry for one day", () => {
    const entries = [entry('ann', '2026-12-04', 300), entry('bo', '2026-12-04', 305), entry('ann', '2026-12-05', 245)];
    expect(entryFor(entries, 'ann', '2026-12-05')?.score).toBe(245);
    expect(entryFor(entries, 'bo', '2026-12-05')).toBeNull();
  });
});

describe('parseScore', () => {
  it('reads whole numbers, decimals and numbers below nought', () => {
    expect(parseScore('305')).toBe(305);
    expect(parseScore(' 12.5 ')).toBe(12.5);
    expect(parseScore('-4')).toBe(-4);
    expect(parseScore('0')).toBe(0);
    expect(parseScore('.5')).toBe(0.5);
    expect(parseScore('7.')).toBe(7);
  });

  it('reads a comma as the point, or as the gap between thousands', () => {
    expect(parseScore('12,5')).toBe(12.5);
    expect(parseScore('1,250')).toBe(1250);
    expect(parseScore('1,250,000')).toBe(1250000);
    expect(parseScore('1,250.75')).toBe(1250.75);
    expect(parseScore('1 250')).toBe(1250);
  });

  it('keeps two decimal places', () => {
    expect(parseScore('12.345')).toBe(12.35);
    expect(parseScore('0.004')).toBe(0);
  });

  it('is nothing for what is not a number, or is too big to be a score', () => {
    for (const typed of ['', '  ', 'abc', '12abc', '1.2.3', '--4', '1,2,3', '.', '-', '3e5', '5000000000']) expect(parseScore(typed)).toBeNull();
  });
});

describe('formatScore and shortScore', () => {
  it('shows a score with gaps between thousands and no noughts after the point', () => {
    expect(formatScore(305)).toBe('305');
    expect(formatScore(1250)).toBe('1,250');
    expect(formatScore(1250000.5)).toBe('1,250,000.5');
    expect(formatScore(12.5)).toBe('12.5');
    expect(formatScore(-4)).toBe('-4');
    expect(formatScore(0)).toBe('0');
  });

  it('keeps a score short enough for a square', () => {
    expect(shortScore(305)).toBe('305');
    expect(shortScore(1250)).toBe('1250');
    expect(shortScore(12.5)).toBe('12.5');
    expect(shortScore(12500)).toBe('12.5k');
    expect(shortScore(250000)).toBe('250k');
    expect(shortScore(3400000)).toBe('3.4m');
    expect(shortScore(-12500)).toBe('-12.5k');
  });
});

describe('standings', () => {
  const entries = [
    entry('ann', '2026-12-04', 300),
    entry('ann', '2026-12-05', 245),
    entry('ann', '2026-12-06', 310),
    entry('bo', '2026-12-04', 305),
    entry('bo', '2026-12-06', 290),
    // Not counted: a day the board does not cover, and someone who is not in the group.
    entry('bo', '2026-11-30', 9000),
    entry('zed', '2026-12-04', 9000),
  ];

  it('adds up each person\'s scores, with whoever has the most first', () => {
    expect(standings('score', ['bo', 'ann', 'cy'], WEEK, entries)).toEqual([
      { userId: 'ann', total: 855, best: 310, days: 3, misses: 0, place: 1 },
      { userId: 'bo', total: 595, best: 305, days: 2, misses: 0, place: 2 },
      { userId: 'cy', total: 0, best: null, days: 0, misses: 0, place: 3 },
    ]);
  });

  it('counts days for ticks, and has no best day', () => {
    const ticks = [entry('ann', '2026-12-04'), entry('bo', '2026-12-04'), entry('bo', '2026-12-05')];
    expect(standings('tick', ['ann', 'bo'], WEEK, ticks)).toEqual([
      { userId: 'bo', total: 2, best: null, days: 2, misses: 0, place: 1 },
      { userId: 'ann', total: 1, best: null, days: 1, misses: 0, place: 2 },
    ]);
  });

  it('gives people who are level the same place, in the order they were given', () => {
    const level = [entry('ann', '2026-12-04', 100), entry('bo', '2026-12-04', 100), entry('cy', '2026-12-04', 50)];
    expect(standings('score', ['bo', 'ann', 'cy'], WEEK, level).map((s) => [s.userId, s.place])).toEqual([['bo', 1], ['ann', 1], ['cy', 3]]);
  });

  it('puts the one with more days first when totals are the same', () => {
    const same = [entry('ann', '2026-12-04', 100), entry('bo', '2026-12-04', 60), entry('bo', '2026-12-05', 40)];
    expect(standings('score', ['ann', 'bo'], WEEK, same).map((s) => [s.userId, s.place])).toEqual([['bo', 1], ['ann', 2]]);
  });

  it('adds decimals without the stray digits a computer leaves', () => {
    const cents = [entry('ann', '2026-12-04', 0.1), entry('ann', '2026-12-05', 0.2)];
    expect(standings('score', ['ann'], WEEK, cents)[0].total).toBe(0.3);
  });

  it('says a total in words', () => {
    expect(totalWords('score', { total: 1855, days: 3 }, 7)).toBe('1,855');
    expect(totalWords('low', { total: 216, days: 3 }, 7)).toBe('216');
    expect(totalWords('tries', { total: 19, days: 5 }, 7)).toBe('19');
    expect(totalWords('tick', { total: 3, days: 3 }, 7)).toBe('3 of 7');
  });
});

describe('standings where the lowest wins', () => {
  // Golf: Ann has played three days, Bo two with better scores, Cy none.
  const rounds = [entry('ann', '2026-12-04', 80), entry('ann', '2026-12-05', 78), entry('ann', '2026-12-06', 82), entry('bo', '2026-12-04', 70), entry('bo', '2026-12-05', 71)];

  it('puts whoever has entered the most days first, so a day not played is never the best score', () => {
    expect(standings('low', ['cy', 'bo', 'ann'], WEEK, rounds)).toEqual([
      { userId: 'ann', total: 240, best: 78, days: 3, misses: 0, place: 1 },
      { userId: 'bo', total: 141, best: 70, days: 2, misses: 0, place: 2 },
      { userId: 'cy', total: 0, best: null, days: 0, misses: 0, place: 3 },
    ]);
  });

  it('then the lowest total, and the best day is the lowest one', () => {
    const level = [...rounds, entry('bo', '2026-12-06', 72)];
    expect(standings('low', ['ann', 'bo'], WEEK, level).map((s) => [s.userId, s.total, s.best, s.place])).toEqual([['bo', 213, 70, 1], ['ann', 240, 78, 2]]);
  });

  it('gives people with the same days and the same total the same place', () => {
    const same = [entry('ann', '2026-12-04', 75), entry('bo', '2026-12-04', 75)];
    expect(standings('low', ['ann', 'bo'], WEEK, same).map((s) => s.place)).toEqual([1, 1]);
  });
});

describe('standings by fewest tries', () => {
  // Wordle, on its fifth day (Tuesday 8 December): four days have gone.
  const today = '2026-12-08';
  const played = [
    entry('ann', '2026-12-04', 3), entry('ann', '2026-12-05', 4), entry('ann', '2026-12-06', 2), miss('ann', '2026-12-07'), entry('ann', '2026-12-08', 3),
    entry('bo', '2026-12-04', 4), entry('bo', '2026-12-05', 4), entry('bo', '2026-12-06', 3), entry('bo', '2026-12-07', 5),
    entry('cy', '2026-12-04', 2),
  ];

  it('adds up the tries, with a miss counted as one more than the most tries', () => {
    const [first, second] = standings('tries', ['bo', 'ann'], WEEK, played, { today });
    // Ann: 3 + 4 + 2 + a miss (7) + 3.
    expect(first).toEqual({ userId: 'ann', total: 19, best: 2, days: 5, misses: 1, place: 1 });
    // Bo: 4 + 4 + 3 + 5, and today not played yet (7).
    expect(second).toEqual({ userId: 'bo', total: 23, best: 3, days: 4, misses: 1, place: 2 });
  });

  it('compares everyone over the same days, so whoever has not played today is behind until they do', () => {
    expect(standings('tries', ['bo', 'ann'], WEEK, played, { today }).map((s) => [s.userId, s.total])).toEqual([['ann', 19], ['bo', 23]]);
    // Bo plays today's in 2, and is ahead.
    const caughtUp = [...played, entry('bo', '2026-12-08', 2)];
    expect(standings('tries', ['ann', 'bo'], WEEK, caughtUp, { today }).map((s) => [s.userId, s.total])).toEqual([['bo', 18], ['ann', 19]]);
  });

  it('counts a day with nothing entered as a miss too', () => {
    const [cy] = standings('tries', ['cy'], WEEK, played, { today });
    // One day played in 2, and four days with nothing: 2 + 4 x 7.
    expect(cy).toEqual({ userId: 'cy', total: 30, best: 2, days: 1, misses: 4, place: 1 });
    // After the last day, every day not played counts.
    expect(standings('tries', ['cy'], WEEK, played, { today: '2026-12-12' })[0]).toEqual({ userId: 'cy', total: 44, best: 2, days: 1, misses: 6, place: 1 });
  });

  it('goes by the most tries the board allows', () => {
    const eight = standings('tries', ['ann'], WEEK, played, { today, tries: 8 })[0];
    expect(eight.total).toBe(21);
  });

  it('holds nothing against anyone before the first day', () => {
    expect(standings('tries', ['ann', 'bo'], WEEK, [], { today: '2026-12-03' }).map((s) => [s.total, s.misses, s.place])).toEqual([[0, 0, 1], [0, 0, 1]]);
    // Nor when it is not said which day it is.
    expect(standings('tries', ['ann'], WEEK, [], {})[0].total).toBe(0);
  });
});

describe('what a board says about an entry and a person', () => {
  it('writes an entry out, and short enough for a square', () => {
    expect(entryWords('tick', entry('ann', '2026-12-04'))).toBe('done');
    expect(entryWords('score', entry('ann', '2026-12-04', 12500))).toBe('12,500');
    expect(entryWords('score', entry('ann', '2026-12-04', 12500), true)).toBe('12.5k');
    expect(entryWords('tries', entry('ann', '2026-12-04', 3), true)).toBe('3');
    expect(entryWords('tries', miss('ann', '2026-12-04'))).toBe('missed');
    expect(entryWords('tries', miss('ann', '2026-12-04'), true)).toBe('X');
  });

  it('says how many days a person has, their best, and their misses', () => {
    expect(standingWords('tick', { days: 7, best: null, misses: 0 }, 7)).toBe('Every day');
    expect(standingWords('tick', { days: 5, best: null, misses: 0 }, 7)).toBe('2 to go');
    expect(standingWords('score', { days: 3, best: 310, misses: 0 }, 7)).toBe('3 of 7 days · best 310');
    expect(standingWords('low', { days: 0, best: null, misses: 0 }, 7)).toBe('0 of 7 days');
    expect(standingWords('tries', { days: 5, best: 2, misses: 1 }, 7)).toBe('5 of 7 days · best 2 · 1 miss');
    expect(standingWords('tries', { days: 1, best: 2, misses: 3 }, 7)).toBe('1 of 7 days · best 2 · 3 misses');
  });

  it('says how each kind decides who is ahead', () => {
    expect(rankWords('tick')).toBe('Whoever has the most days is ahead.');
    expect(rankWords('score')).toBe('The highest total is ahead.');
    expect(rankWords('low')).toContain('the most days is ahead, then the lowest total');
    expect(rankWords('tries')).toContain('counts as 7');
    expect(rankWords('tries', 8)).toContain('counts as 9');
  });
});

describe('nextRoundTitle', () => {
  it('counts on from a number at the end of the name', () => {
    expect(nextRoundTitle('Krillion.io 7 day Battle! | WEEK 1')).toBe('Krillion.io 7 day Battle! | WEEK 2');
    expect(nextRoundTitle('Wordle week 9')).toBe('Wordle week 10');
    expect(nextRoundTitle('Round 3!')).toBe('Round 4!');
    expect(nextRoundTitle('Steps (2)')).toBe('Steps (3)');
  });

  it('adds a 2 to a name that does not end in a number, whatever numbers are inside it', () => {
    expect(nextRoundTitle('Krillion 7 day battle')).toBe('Krillion 7 day battle 2');
    expect(nextRoundTitle('  10,000 steps a day  ')).toBe('10,000 steps a day 2');
  });

  it('keeps a name that has no room left for it', () => {
    const long = 'x'.repeat(120);
    expect(nextRoundTitle(long)).toBe(long);
    expect(nextRoundTitle(`${'x'.repeat(117)} 99`)).toBe(`${'x'.repeat(117)} 99`);
    expect(nextRoundTitle(`${'x'.repeat(117)} 9`)).toBe(`${'x'.repeat(117)} 10`);
  });
});

describe('boardLine', () => {
  const people = ['ann', 'bo'];

  it('counts down to the first day', () => {
    expect(boardLine(WEEK, [], people, on(3), false)).toBe('Starts tomorrow');
    expect(boardLine(WEEK, [], people, on(1), false)).toBe('Starts in 3 days');
  });

  it('says which day it is, and how many people are in today', () => {
    const entries = [entry('ann', '2026-12-06', 310), entry('ann', '2026-12-05', 245), entry('zed', '2026-12-06', 1)];
    expect(boardLine(WEEK, entries, people, on(6), false)).toBe('Day 3 of 7 · 1 of 2 in today');
    expect(boardLine(WEEK, [], people, on(4), false)).toBe('Day 1 of 7 · 0 of 2 in today');
  });

  it('says how long missed days can still be filled in, and then that it is closed', () => {
    expect(boardLine(WEEK, [], people, on(11), false)).toBe('Ended. Missed days can be filled in for 2 more days');
    expect(boardLine(WEEK, [], people, on(12), false)).toBe('Ended. Missed days can be filled in today');
    expect(boardLine(WEEK, [], people, on(13), false)).toBe('Closed');
    expect(boardLine(WEEK, [], people, on(6), true)).toBe('Closed');
  });
});

describe('boardSummary', () => {
  const people = ['ann', 'bo'];

  it('says where the board stands, and whether this person still has today to add', () => {
    const entries = [entry('ann', '2026-12-06', 310), entry('bo', '2026-12-06', 1, { idea_id: 'another' })];
    expect(boardSummary(battle, entries, people, 'bo', on(6))).toEqual({ line: 'Day 3 of 7 · 1 of 2 in today', todo: true });
    expect(boardSummary(battle, entries, people, 'ann', on(6))).toEqual({ line: 'Day 3 of 7 · 1 of 2 in today', todo: false });
  });

  it('has nothing left to add before it starts, after its last day, or once it is done', () => {
    expect(boardSummary(battle, [], people, 'ann', on(3))?.todo).toBe(false);
    expect(boardSummary(battle, [], people, 'ann', on(11))?.todo).toBe(false);
    expect(boardSummary({ ...battle, done_at: iso(2026, 11, 6) }, [], people, 'ann', on(6))).toEqual({ line: 'Closed', todo: false });
  });

  it('is nothing for an idea with no board, or a database that keeps none', () => {
    expect(boardSummary({ ...battle, daily: null }, [], people, 'ann', on(6))).toBeNull();
    expect(boardSummary(battle, null, people, 'ann', on(6))).toBeNull();
  });
});
