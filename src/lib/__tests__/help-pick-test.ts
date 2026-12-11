import type { Idea, List } from '../data';
import { dayIdeaLine, HELP_SAYS, HELP_TITLE, HELP_WAYS, helpButton, helpWays, ideasForADay, opensSheet, OTHER_WAYS, PICK_FOR_US, WHICH_IDEA } from '../help-pick';

// A group with everything: polls, finding a day, four people and three ideas a day could be found for.
const FULL = { polls: true, days: true, people: 4, toDate: 3 };

describe('the ways "Help us pick" lists', () => {
  it('lists all three, in order, for a group that can use them all', () => {
    expect(helpWays(FULL)).toEqual(['surprise', 'poll', 'day']);
    expect(HELP_WAYS).toEqual(['surprise', 'poll', 'day']);
  });

  it('always has "Surprise us"', () => {
    expect(helpWays({ polls: false, days: false, people: 1, toDate: 0 })).toEqual(['surprise']);
  });

  it('leaves out "Ask everyone" until the database has polls', () => {
    expect(helpWays({ ...FULL, polls: false })).toEqual(['surprise', 'day']);
  });

  it('leaves out "Find a day" for a group of one, who has nobody to ask', () => {
    expect(helpWays({ ...FULL, people: 1 })).toEqual(['surprise', 'poll']);
    expect(helpWays({ ...FULL, people: 2 })).toContain('day');
  });

  it('leaves out "Find a day" with no idea a day could be found for', () => {
    expect(helpWays({ ...FULL, toDate: 0 })).toEqual(['surprise', 'poll']);
  });

  it('leaves out "Find a day" until the database keeps the days people are free', () => {
    expect(helpWays({ ...FULL, days: false })).toEqual(['surprise', 'poll']);
  });
});

describe('the button at the foot of the page', () => {
  it('says "Help us pick" and opens the sheet once there is more than one way', () => {
    expect(helpButton(['surprise', 'poll'])).toBe('Help us pick');
    expect(helpButton(['surprise', 'day'])).toBe('Help us pick');
    expect(opensSheet(['surprise', 'poll', 'day'])).toBe(true);
  });

  it('keeps its old name and skips the sheet while "Surprise us" is the only way', () => {
    expect(helpButton(['surprise'])).toBe('Pick for us');
    expect(opensSheet(['surprise'])).toBe(false);
  });
});

describe('the words', () => {
  it('names each way and says in one line what it does', () => {
    expect(HELP_SAYS).toEqual({
      surprise: { title: 'Surprise us', about: 'One idea, picked by chance from the ones everyone is in on.' },
      poll: { title: 'Ask everyone', about: 'Start a poll. Everyone votes on a few options.' },
      day: { title: 'Find a day', about: 'See when everyone is free for an idea.' },
    });
  });

  it('are plain, with no long dashes', () => {
    const all = [HELP_TITLE, PICK_FOR_US, WHICH_IDEA, OTHER_WAYS, ...Object.values(HELP_SAYS).flatMap((says) => [says.title, says.about])];
    for (const words of all) expect(words).not.toMatch(/[\u2013\u2014]/);
  });

  it('keep each line short: two lines on most phones', () => {
    for (const says of Object.values(HELP_SAYS)) expect(says.about.length).toBeLessThanOrEqual(64);
  });
});

const list = (id: string, more: Partial<List> = {}): List => ({ id, name: id, position: 0, ...more });
const idea = (id: string, listId: string, more: Partial<Idea> = {}): Idea => ({ id, list_id: listId, title: id, link: null, note: null, added_by: null, planned_for: null, created_at: '2026-12-01T10:00:00.000Z', ...more });

describe('the ideas "Find a day" offers', () => {
  // "Trips" was made before lists had choices, so it gives dates. "Packing" is a checklist and "Band names" is just a list.
  const lists = [list('Trips'), list('Food', { dates: true }), list('Packing', { dates: false, checks: true }), list('Band names', { dates: false })];
  const none = new Set<string>();

  it('are the ones with no date, on a list whose ideas can be given one', () => {
    const ideas = [idea('Seville', 'Trips'), idea('Tapas', 'Food'), idea('Socks', 'Packing'), idea('The Daisies', 'Band names'), idea('Flamenco', 'Trips', { planned_for: '2026-12-18T19:00:00.000Z' })];
    expect(ideasForADay(ideas, lists, none).map((i) => i.id)).toEqual(['Seville', 'Tapas']);
  });

  it('keep the order they were given in', () => {
    const ideas = [idea('c', 'Trips'), idea('a', 'Food'), idea('b', 'Trips')];
    expect(ideasForADay(ideas, lists, none).map((i) => i.id)).toEqual(['c', 'a', 'b']);
  });

  it('start with the ones the group is already finding a day for', () => {
    const ideas = [idea('c', 'Trips'), idea('a', 'Food'), idea('b', 'Trips'), idea('d', 'Food')];
    expect(ideasForADay(ideas, lists, new Set(['b', 'd'])).map((i) => i.id)).toEqual(['b', 'd', 'c', 'a']);
  });

  it('leave out an idea whose list is not among the lists', () => {
    expect(ideasForADay([idea('lost', 'Gone')], lists, none)).toEqual([]);
  });

  it('are none when there is nothing to offer', () => {
    expect(ideasForADay([], lists, none)).toEqual([]);
    expect(ideasForADay([idea('Socks', 'Packing')], lists, new Set(['Socks']))).toEqual([]);
  });
});

describe('the line under an idea on that list', () => {
  it('is its list, while nobody is asking about it', () => {
    expect(dayIdeaLine('Trips', null)).toBe('Trips');
  });

  it('says how far finding a day has got instead, once somebody is asking', () => {
    expect(dayIdeaLine('Trips', 'Finding a day · 2 of 5 answered')).toBe('Finding a day · 2 of 5 answered');
    expect(dayIdeaLine(null, 'Finding a day · 2 of 5 answered')).toBe('Finding a day · 2 of 5 answered');
  });

  it('is left out for an idea with no list to name', () => {
    expect(dayIdeaLine(null, null)).toBeNull();
    expect(dayIdeaLine('', null)).toBeNull();
  });
});
