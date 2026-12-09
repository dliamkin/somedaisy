import cases from '../../../supabase/tests/poll-cases.json';
import {
  canReopen,
  closedPolls,
  eachOf,
  firstsWords,
  hasVoted,
  isHeld,
  isTie,
  leaders,
  marksAmong,
  marksFrom,
  marksLine,
  markOf,
  namesLine,
  NO_MARKS,
  openPolls,
  optionsLine,
  optionsOf,
  picksOf,
  pollHolding,
  pollWonBy,
  pointsFor,
  ruleWords,
  sameMarks,
  scoreWords,
  standing,
  tapHint,
  tapMark,
  votedCount,
  votedLine,
  waitingOn,
  winnerOf,
  type Each,
  type PollPick,
} from '../polls';

type Case = { name: string; picks: number; options: string[]; votes: string[][]; standing: [string, number, number, number][]; leaders: string[] };

// Each voter's choices as picks: the first is their first choice, the second their second.
const asPicks = (votes: string[][]): PollPick[] =>
  votes.flatMap((chosen, voter) => chosen.map((idea_id, at) => ({ poll_id: 'poll', user_id: `voter-${voter}`, idea_id, place: at + 1 })));

describe('standing, against the cases the database is checked with too', () => {
  for (const c of cases as Case[]) {
    it(c.name, () => {
      const rows = standing(c.options, asPicks(c.votes), c.picks as Each);
      expect(rows.map((row) => [row.ideaId, row.score, row.firsts, row.place])).toEqual(c.standing);
      expect(leaders(rows).map((row) => row.ideaId)).toEqual(c.leaders);
      expect(isTie(rows)).toBe(c.leaders.length > 1);
      expect(winnerOf(rows)?.ideaId ?? null).toBe(c.leaders.length === 1 ? c.leaders[0] : null);
    });
  }
});

describe('standing', () => {
  it('keeps the order the options came in where nothing else decides', () => {
    expect(standing(['c', 'a', 'b'], [], 1).map((row) => row.ideaId)).toEqual(['c', 'a', 'b']);
  });

  it('says who picked each option, first choices before second ones', () => {
    const rows = standing(['a', 'b'], asPicks([['b', 'a'], ['a', 'b'], ['a']]), 2);
    expect(rows[0].pickers).toEqual([
      { userId: 'voter-1', place: 1 },
      { userId: 'voter-2', place: 1 },
      { userId: 'voter-0', place: 2 },
    ]);
  });

  it('leaves out a pick of something that is not an option', () => {
    const rows = standing(['a'], [{ user_id: 'ann', idea_id: 'gone', place: 1 }], 1);
    expect(rows).toEqual([{ ideaId: 'a', score: 0, firsts: 0, place: 1, pickers: [] }]);
  });

  it('counts a first choice as 2 only where the poll asks for two', () => {
    expect(pointsFor(1, 2)).toBe(2);
    expect(pointsFor(2, 2)).toBe(1);
    expect(pointsFor(1, 1)).toBe(1);
  });

  it('reads a poll that asks for anything but two as asking for one', () => {
    expect(eachOf({ picks: 2 })).toBe(2);
    expect(eachOf({ picks: 1 })).toBe(1);
    expect(eachOf({ picks: 7 })).toBe(1);
  });
});

describe('words', () => {
  it('says votes with one pick each and points with two', () => {
    expect(scoreWords(3, 1)).toBe('3 votes');
    expect(scoreWords(1, 1)).toBe('1 vote');
    expect(scoreWords(0, 1)).toBe('0 votes');
    expect(scoreWords(8, 2)).toBe('8 points');
    expect(scoreWords(1, 2)).toBe('1 point');
  });

  it('says how many first choices', () => {
    expect(firstsWords(1)).toBe('1 first choice');
    expect(firstsWords(3)).toBe('3 first choices');
  });

  it('says what a poll asks of each person', () => {
    expect(ruleWords(1)).toBe('Pick one');
    expect(ruleWords(2)).toBe('Pick your top two');
    expect(optionsLine(25, 2)).toBe('25 options · pick your top two');
    expect(optionsLine(1, 1)).toBe('1 option · pick one');
    expect(tapHint(2)).toBe('Tap your first choice, then your second.');
    expect(tapHint(1)).toBe('Tap your choice.');
    expect(votedLine(3, 5)).toBe('3 of 5 voted');
  });

  it('lists names the way a sentence would', () => {
    expect(namesLine([])).toBe('');
    expect(namesLine(['Mom'])).toBe('Mom');
    expect(namesLine(['Mom', 'Dad'])).toBe('Mom and Dad');
    expect(namesLine(['Mom', 'Dad', 'Ana'])).toBe('Mom, Dad and Ana');
    expect(namesLine(['Mom', 'Dad', 'Ana', 'Bo'])).toBe('Mom, Dad and 2 more');
  });

  it('has no em dash in anything a person reads', () => {
    const said = [scoreWords(2, 1), scoreWords(2, 2), ruleWords(2), optionsLine(3, 2), tapHint(2), votedLine(1, 2), namesLine(['a', 'b', 'c', 'd'])];
    for (const words of said) expect(words).not.toMatch(/[—–]/);
  });
});

describe('marking a vote', () => {
  it('gives the next free mark: first, then second', () => {
    const one = tapMark(NO_MARKS, 'a', 2);
    expect(one).toEqual({ first: 'a', second: null });
    const two = tapMark(one, 'b', 2);
    expect(two).toEqual({ first: 'a', second: 'b' });
    expect(markOf(two, 'a')).toBe(1);
    expect(markOf(two, 'b')).toBe(2);
    expect(markOf(two, 'c')).toBeNull();
  });

  it('clears a mark that is tapped again, and a second choice left behind becomes the first', () => {
    const both = { first: 'a', second: 'b' };
    expect(tapMark(both, 'a', 2)).toEqual({ first: 'b', second: null });
    expect(tapMark(both, 'b', 2)).toEqual({ first: 'a', second: null });
    expect(tapMark({ first: 'a', second: null }, 'a', 2)).toEqual(NO_MARKS);
  });

  it('moves the mark with one pick each', () => {
    expect(tapMark({ first: 'a', second: null }, 'b', 1)).toEqual({ first: 'b', second: null });
    expect(tapMark({ first: 'a', second: null }, 'a', 1)).toEqual(NO_MARKS);
  });

  it('changes the second choice when both marks are given and a third option is tapped', () => {
    expect(tapMark({ first: 'a', second: 'b' }, 'c', 2)).toEqual({ first: 'a', second: 'c' });
  });

  it('reads the marks a person saved, and nobody else', () => {
    const picks = asPicks([['a', 'b'], ['c']]);
    expect(marksFrom(picks, 'voter-0')).toEqual({ first: 'a', second: 'b' });
    expect(marksFrom(picks, 'voter-1')).toEqual({ first: 'c', second: null });
    expect(marksFrom(picks, 'nobody')).toEqual(NO_MARKS);
  });

  it('drops a mark whose option has left the poll', () => {
    expect(marksAmong({ first: 'a', second: 'b' }, ['a', 'b'])).toEqual({ first: 'a', second: 'b' });
    expect(marksAmong({ first: 'a', second: 'b' }, ['a'])).toEqual({ first: 'a', second: null });
    expect(marksAmong({ first: 'a', second: 'b' }, ['b'])).toEqual({ first: 'b', second: null });
    expect(marksAmong({ first: 'a', second: 'b' }, [])).toEqual(NO_MARKS);
  });

  it('tells marks apart', () => {
    expect(sameMarks({ first: 'a', second: 'b' }, { first: 'a', second: 'b' })).toBe(true);
    expect(sameMarks({ first: 'a', second: 'b' }, { first: 'b', second: 'a' })).toBe(false);
    expect(sameMarks(NO_MARKS, { first: null, second: null })).toBe(true);
  });

  it('names the picks so far', () => {
    const titles: Record<string, string> = { a: 'Garden apartment', b: 'Loft' };
    const titleOf = (id: string) => titles[id];
    expect(marksLine({ first: 'a', second: 'b' }, titleOf)).toBe('1st: Garden apartment · 2nd: Loft');
    expect(marksLine({ first: 'a', second: null }, titleOf)).toBe('1st: Garden apartment');
    expect(marksLine(NO_MARKS, titleOf)).toBeNull();
    expect(marksLine({ first: 'gone', second: null }, titleOf)).toBe('1st: An option');
  });
});

describe('who has voted', () => {
  const members = [{ user_id: 'ann' }, { user_id: 'bo' }, { user_id: 'cy' }];
  const votes = [
    { poll_id: 'stay', user_id: 'ann' },
    { poll_id: 'stay', user_id: 'left' },
    { poll_id: 'eat', user_id: 'bo' },
  ];

  it('waits on the members with no vote in that poll', () => {
    expect(waitingOn(members, votes, 'stay').map((m) => m.user_id)).toEqual(['bo', 'cy']);
    expect(waitingOn(members, votes, 'eat').map((m) => m.user_id)).toEqual(['ann', 'cy']);
  });

  it('counts only people who are still in the group', () => {
    expect(votedCount(members, votes, 'stay')).toBe(1);
    expect(votedCount(members, votes, 'nothing')).toBe(0);
  });
});

describe('what a poll holds', () => {
  it('holds an idea that names a poll, and no other', () => {
    expect(isHeld({ poll_id: 'p1' })).toBe(true);
    expect(isHeld({ poll_id: null })).toBe(false);
    // An idea read from a database without update 042 says nothing of polls.
    expect(isHeld({})).toBe(false);
  });

  it('finds the poll that holds an idea', () => {
    const polls = [{ id: 'p1' }, { id: 'p2' }];
    expect(pollHolding(polls, { poll_id: 'p2' })).toEqual({ id: 'p2' });
    expect(pollHolding(polls, { poll_id: 'gone' })).toBeNull();
    expect(pollHolding(polls, { poll_id: null })).toBeNull();
    expect(pollHolding(polls, null)).toBeNull();
  });

  it('has a poll\'s options in the order they were added', () => {
    const option = (poll_id: string, idea_id: string, created_at: string) => ({ poll_id, idea_id, made: true, added_by: null, created_at });
    const options = [
      option('p1', 'c', '2026-12-09T10:00:00.000300+00:00'),
      option('p2', 'x', '2026-12-09T09:00:00.000000+00:00'),
      option('p1', 'b', '2026-12-09T10:00:00.000100+00:00'),
      option('p1', 'a', '2026-12-09T10:00:00.000100+00:00'),
    ];
    expect(optionsOf(options, 'p1').map((o) => o.idea_id)).toEqual(['a', 'b', 'c']);
    expect(optionsOf(options, 'none')).toEqual([]);
  });

  it('has the picks of one poll, and whether a person has voted in it', () => {
    const picks = [
      { poll_id: 'p1', user_id: 'ann', idea_id: 'a', place: 1 },
      { poll_id: 'p2', user_id: 'ann', idea_id: 'x', place: 1 },
    ];
    expect(picksOf(picks, 'p1')).toEqual([picks[0]]);
    const votes = [{ poll_id: 'p1', user_id: 'ann' }];
    expect(hasVoted(votes, 'p1', 'ann')).toBe(true);
    expect(hasVoted(votes, 'p2', 'ann')).toBe(false);
    expect(hasVoted(votes, 'p1', 'bo')).toBe(false);
    expect(hasVoted(votes, 'p1', null)).toBe(false);
  });

  it('finds the poll an idea won, the last one closed if it won twice', () => {
    const polls = [
      { id: 'first', closed_at: '2026-12-01T10:00:00Z', winner_idea: 'i1' },
      { id: 'second', closed_at: '2026-12-05T10:00:00Z', winner_idea: 'i1' },
      { id: 'other', closed_at: '2026-12-06T10:00:00Z', winner_idea: 'i2' },
      { id: 'open', closed_at: null, winner_idea: null },
    ];
    expect(pollWonBy(polls, 'i1')?.id).toBe('second');
    expect(pollWonBy(polls, 'i2')?.id).toBe('other');
    expect(pollWonBy(polls, 'i3')).toBeNull();
  });
});

describe('open and closed', () => {
  const polls = [
    { id: 'old', created_at: '2026-12-01T10:00:00Z', closed_at: null },
    { id: 'shut-first', created_at: '2026-12-02T10:00:00Z', closed_at: '2026-12-03T10:00:00Z' },
    { id: 'new', created_at: '2026-12-05T10:00:00Z', closed_at: null },
    { id: 'shut-last', created_at: '2026-12-01T09:00:00Z', closed_at: '2026-12-06T10:00:00Z' },
  ];

  it('has open polls newest first', () => {
    expect(openPolls(polls).map((p) => p.id)).toEqual(['new', 'old']);
  });

  it('has closed polls in the order they were closed, the last one first', () => {
    expect(closedPolls(polls).map((p) => p.id)).toEqual(['shut-last', 'shut-first']);
  });

  it('lets closing be undone for ten minutes', () => {
    const closed = '2026-12-06T10:00:00Z';
    expect(canReopen(closed, new Date('2026-12-06T10:09:59Z'))).toBe(true);
    expect(canReopen(closed, new Date('2026-12-06T10:10:00Z'))).toBe(false);
    expect(canReopen(null, new Date('2026-12-06T10:00:00Z'))).toBe(false);
  });
});
