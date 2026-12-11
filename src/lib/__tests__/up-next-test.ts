import { findingLine, UP_NEXT_ACTIONS, UP_NEXT_BUTTONS, upNext, upNextCount, type UpNextAsk, type UpNextPlan, type UpNextPoll } from '../up-next';

// The words for who has answered are in a file that also talks to the database.
jest.mock('../supabase', () => ({ db: jest.fn() }));

// Wednesday 9 December 2026, at noon. Every date here is in the device's own time zone, as a plan's is.
const NOW = new Date(2026, 11, 9, 12);
const at = (day: number, hour = 0, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

const flamenco: UpNextPlan = { id: 'flamenco', title: 'Flamenco show', planned_for: at(18, 19) };
const tapas: UpNextPlan = { id: 'tapas', title: 'Tapas at El Xampanyet', planned_for: at(9, 11) };
// Three days, starting at no time in particular.
const seville: UpNextPlan = { id: 'seville', title: 'Seville weekend', planned_for: at(12), planned_until: at(14) };
// A week that is running, with a board.
const krillion = (todo: boolean): UpNextPlan => ({ id: 'krillion', title: 'Krillion battle', planned_for: at(4), planned_until: at(10), board: { line: 'Day 6 of 7 · 2 of 4 in today', todo } });
const dinner: UpNextAsk = { id: 'dinner', title: "Dinner at Mom's", answered: 2, of: 5, mine: false };
const brunch: UpNextAsk = { id: 'brunch', title: 'Sunday brunch', answered: 3, of: 5, mine: true };
const poll = (id: string, day: number, voted: boolean): UpNextPoll => ({ id, question: `Where do we stay in ${id}?`, created_at: at(day, 9), voted, votedCount: voted ? 4 : 3, of: 5 });

const one = (things: Parameters<typeof upNext>[0], now = NOW) => upNext(things, now)[0];

describe('a plan under "Up next"', () => {
  it('says its time and how long there is to go, and leaves the day to the box beside it', () => {
    const card = one({ plans: [flamenco] });
    expect(card).toMatchObject({ key: 'plan:flamenco', kind: 'plan', id: 'flamenco', title: 'Flamenco show', line: 'Plan · 7 PM · in 9 days', action: null, buttonSays: null });
    expect(card.day).toEqual(new Date(2026, 11, 18, 19));
  });

  it('tells a screen reader the date in full, and what a tap opens', () => {
    expect(one({ plans: [flamenco] }).says).toBe('Flamenco show. Plan, Fri 18 Dec, 7 PM, in 9 days. Opens the plan.');
  });

  it('counts down in hours on its day', () => {
    expect(one({ plans: [{ ...flamenco, planned_for: at(9, 19) }] }).line).toBe('Plan · 7 PM · in 7 h');
  });

  it('needs the person once its time has come', () => {
    const card = one({ plans: [tapas] });
    expect(card).toMatchObject({ line: 'Plan · 11 AM · Now', action: 'finish', buttonSays: 'We did it! Tapas at El Xampanyet' });
    expect(card.says).toBe('Tapas at El Xampanyet. Plan, Today, 11 AM, Now. Opens the plan.');
  });

  it('still does days later, until someone says it was done', () => {
    expect(one({ plans: [tapas] }, new Date(2026, 11, 12, 8))).toMatchObject({ line: 'Plan · 11 AM · Now', action: 'finish' });
  });

  it('says its last day when it lasts several, and which day it is on once it has started', () => {
    expect(one({ plans: [seville] })).toMatchObject({ line: 'Plan · to Mon 14 Dec · in 3 days', action: null });
    expect(one({ plans: [seville] }).says).toBe('Seville weekend. Plan, Sat 12 Dec to Mon 14 Dec, in 3 days. Opens the plan.');
    expect(one({ plans: [seville] }, new Date(2026, 11, 13, 10))).toMatchObject({ line: 'Plan · to tomorrow · Day 2 of 3', action: null });
  });

  it('can be marked as done from its last day, not from its first', () => {
    expect(one({ plans: [seville] }, new Date(2026, 11, 12, 10)).action).toBeNull();
    expect(one({ plans: [seville] }, new Date(2026, 11, 14, 10))).toMatchObject({ line: 'Plan · to today · Day 3 of 3', action: 'finish' });
    expect(one({ plans: [seville] }, new Date(2026, 11, 16, 10))).toMatchObject({ line: 'Plan · to Mon 14 Dec · Ended', action: 'finish' });
  });
});

describe('a daily challenge under "Up next"', () => {
  it('is its plan, and one card', () => {
    expect(upNext({ plans: [krillion(false)] }, NOW)).toHaveLength(1);
    expect(one({ plans: [krillion(false)] })).toMatchObject({ key: 'plan:krillion', kind: 'plan', line: 'Plan · to tomorrow · Day 6 of 7', action: null });
  });

  it('needs the person until they have added today, and then says how the board stands', () => {
    const card = one({ plans: [krillion(true)] });
    expect(card).toMatchObject({ line: 'Day 6 of 7 · 2 of 4 in today', action: 'board', buttonSays: "Add today's for Krillion battle" });
    expect(card.says).toBe('Krillion battle. Daily challenge, Day 6 of 7, 2 of 4 in today. Opens the plan.');
  });

  it("asks for today's entry before it asks whether the plan was done, on its last day", () => {
    const last = new Date(2026, 11, 10, 20);
    expect(one({ plans: [krillion(true)] }, last).action).toBe('board');
    expect(one({ plans: [krillion(false)] }, last).action).toBe('finish');
  });
});

describe('finding a day under "Up next"', () => {
  it('needs the person until they have answered', () => {
    expect(one({ plans: [], asks: [dinner] })).toMatchObject({ key: 'ask:dinner', kind: 'ask', line: 'Finding a day · 2 of 5 answered', action: 'days', buttonSays: "Add your days for Dinner at Mom's", day: null });
    expect(one({ plans: [], asks: [brunch] })).toMatchObject({ line: 'Finding a day · 3 of 5 answered', action: null, buttonSays: null });
  });

  it('says so when everyone has answered', () => {
    expect(one({ plans: [], asks: [{ ...brunch, answered: 5 }] }).line).toBe('Finding a day · Everyone answered');
  });

  it('hands the same line to the list of ideas "Find a day" opens', () => {
    expect(findingLine(2, 5)).toBe(one({ plans: [], asks: [dinner] }).line);
  });

  it('tells a screen reader what a tap opens', () => {
    expect(one({ plans: [], asks: [dinner] }).says).toBe("Dinner at Mom's. Finding a day, 2 of 5 answered. Opens the days people are free.");
  });
});

describe('a poll under "Up next"', () => {
  it('needs the person until they have voted', () => {
    expect(one({ plans: [], polls: [poll('Barcelona', 8, false)] })).toMatchObject({ key: 'poll:Barcelona', kind: 'poll', title: 'Where do we stay in Barcelona?', line: 'Poll · 3 of 5 voted', action: 'vote', buttonSays: 'Vote: Where do we stay in Barcelona?', day: null });
    expect(one({ plans: [], polls: [poll('Seville', 8, true)] })).toMatchObject({ line: 'Poll · 4 of 5 voted · you voted', action: null, buttonSays: null });
  });

  it('tells a screen reader what a tap opens', () => {
    expect(one({ plans: [], polls: [poll('Seville', 8, true)] }).says).toBe('Where do we stay in Seville? Poll, 4 of 5 voted, you voted. Opens the poll.');
    expect(one({ plans: [], polls: [{ ...poll('Seville', 8, true), question: 'Hotel or flat' }] }).says).toBe('Hotel or flat. Poll, 4 of 5 voted, you voted. Opens the poll.');
  });
});

describe('the order under "Up next"', () => {
  const keys = (things: Parameters<typeof upNext>[0], now = NOW) => upNext(things, now).map((card) => card.key);

  it('puts what needs the person first, kind by kind, then plans, then the rest', () => {
    expect(
      keys({
        plans: [flamenco, krillion(true), seville, tapas],
        asks: [brunch, dinner],
        polls: [poll('Madrid', 1, true), poll('Barcelona', 8, false), poll('Seville', 5, true), poll('Granada', 9, false)],
      }),
    ).toEqual([
      // Polls to vote in, newest first.
      'poll:Granada',
      'poll:Barcelona',
      // A plan whose time has come.
      'plan:tapas',
      // A daily challenge with today still to add.
      'plan:krillion',
      // Finding a day, not answered.
      'ask:dinner',
      // The other plans, soonest first.
      'plan:seville',
      'plan:flamenco',
      // Finding a day, answered.
      'ask:brunch',
      // Polls voted in, newest first.
      'poll:Seville',
      'poll:Madrid',
    ]);
  });

  it('puts plans soonest first whatever order they come in', () => {
    expect(keys({ plans: [flamenco, seville] })).toEqual(['plan:seville', 'plan:flamenco']);
    expect(keys({ plans: [seville, flamenco] })).toEqual(['plan:seville', 'plan:flamenco']);
  });

  it('puts two plans whose time has come soonest first too', () => {
    const late = { ...flamenco, id: 'late', planned_for: at(9, 8) };
    expect(keys({ plans: [tapas, late] })).toEqual(['plan:late', 'plan:tapas']);
  });

  it('keeps the ideas the group is finding a day for in the order given', () => {
    const more = { ...dinner, id: 'more' };
    expect(keys({ plans: [], asks: [dinner, more] })).toEqual(['ask:dinner', 'ask:more']);
    expect(keys({ plans: [], asks: [more, dinner] })).toEqual(['ask:more', 'ask:dinner']);
  });

  it('moves a card as time passes: a plan comes forward when its time comes', () => {
    expect(keys({ plans: [flamenco], asks: [dinner] })).toEqual(['ask:dinner', 'plan:flamenco']);
    expect(keys({ plans: [flamenco], asks: [dinner] }, new Date(2026, 11, 18, 19, 1))).toEqual(['plan:flamenco', 'ask:dinner']);
  });

  it('is empty with nothing under way, and changes nothing it is given', () => {
    expect(upNext({ plans: [] }, NOW)).toEqual([]);
    const plans = [flamenco, seville];
    upNext({ plans }, NOW);
    expect(plans.map((p) => p.id)).toEqual(['flamenco', 'seville']);
  });
});

describe('the words under "Up next"', () => {
  it('has a button for each thing a card can need, named as that button is elsewhere, or shorter', () => {
    expect(UP_NEXT_ACTIONS).toEqual(['vote', 'finish', 'board', 'days']);
    expect(UP_NEXT_BUTTONS).toEqual({ vote: 'Vote', finish: 'We did it!', board: "Add today's", days: 'Add days' });
  });

  it('gives every card a name for a screen reader, and a button its own name only when it has one', () => {
    const cards = upNext({ plans: [flamenco, krillion(true), seville, tapas], asks: [brunch, dinner], polls: [poll('Madrid', 1, true), poll('Granada', 9, false)] }, NOW);
    for (const card of cards) {
      expect(card.says.startsWith(card.title)).toBe(true);
      expect(card.says).toMatch(/\. Opens [a-z ]+\.$/);
      expect(Boolean(card.buttonSays)).toBe(card.action !== null);
      // Dots between the parts are for the eye. A screen reader gets commas.
      expect(card.says).not.toContain('·');
      expect(card.line + card.says + (card.buttonSays ?? '')).not.toMatch(/[\u2013\u2014]/);
    }
  });

  it('counts the cards in words', () => {
    expect(upNextCount(1)).toBe('1 thing');
    expect(upNextCount(4)).toBe('4 things');
  });
});
