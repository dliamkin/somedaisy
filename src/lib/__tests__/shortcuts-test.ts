import { SHORTCUT_KEYS, shortcutsFor } from '../shortcuts';
import { MAP_BUTTONS } from '../tour-map';
import { PRACTICE_BUTTONS } from '../tour';

type Group = Parameters<typeof shortcutsFor>[0];
// A group with nothing in it, in a database without polls.
const BARE: Group = { ideas: false, places: false, polls: false };
// A group with everything.
const FULL: Group = { ideas: true, places: true, polls: true };
const keys = (group: Partial<Group>) => shortcutsFor({ ...BARE, ...group }).map((shortcut) => shortcut.key);
const polls = (toVote?: number) => shortcutsFor({ ...FULL, toVote }).find((shortcut) => shortcut.key === 'polls');

describe('the shortcuts on a group page', () => {
  it('always has the calendar and the things the group did', () => {
    expect(keys({})).toEqual(['calendar', 'done']);
  });

  it('has the garden once the group has an idea', () => {
    expect(keys({ ideas: true })).toEqual(['garden', 'calendar', 'done']);
  });

  it('has the map once an idea has a place', () => {
    expect(keys({ ideas: true, places: true })).toEqual(['garden', 'calendar', 'map', 'done']);
  });

  it('has the polls once the database has them, even before the first poll', () => {
    expect(keys({ polls: true })).toEqual(['calendar', 'polls', 'done']);
    expect(keys({ polls: true, toVote: 0 })).toEqual(['calendar', 'polls', 'done']);
    expect(keys({ polls: false, toVote: 3 })).toEqual(['calendar', 'done']);
  });

  it('puts them in one order: garden, calendar, polls, map, done', () => {
    expect(keys(FULL)).toEqual(['garden', 'calendar', 'polls', 'map', 'done']);
    expect(SHORTCUT_KEYS).toEqual(['garden', 'calendar', 'polls', 'map', 'done']);
  });

  it('keeps that order whatever is shown', () => {
    for (const ideas of [true, false]) {
      for (const places of [true, false]) {
        for (const withPolls of [true, false]) {
          const shown = keys({ ideas, places, polls: withPolls });
          expect(shown).toEqual(SHORTCUT_KEYS.filter((key) => shown.includes(key)));
        }
      }
    }
  });

  it('says one word on each chip', () => {
    const all = shortcutsFor(FULL);
    expect(all.map((shortcut) => shortcut.label)).toEqual(['Garden', 'Calendar', 'Polls', 'Map', 'Done']);
    for (const shortcut of all) expect(shortcut.label).not.toMatch(/\s/);
  });

  it('reads "Done" out in full, and the others by a name that holds their word', () => {
    const all = shortcutsFor(FULL);
    expect(all.find((shortcut) => shortcut.key === 'done')?.says).toBe('Things we did');
    for (const shortcut of all.filter((one) => one.key !== 'done')) expect(shortcut.says).toContain(shortcut.label);
  });

  it('uses the words the practice rounds teach', () => {
    const all = shortcutsFor(FULL);
    expect(all.find((shortcut) => shortcut.key === 'garden')?.label).toBe(PRACTICE_BUTTONS.garden);
    expect(all.find((shortcut) => shortcut.key === 'map')?.label).toBe(MAP_BUTTONS.shortcut);
  });
});

describe('the count on a shortcut', () => {
  it('is on "Polls" when open polls are waiting for this person, and says so', () => {
    expect(polls(1)).toEqual({ key: 'polls', label: 'Polls', says: 'Polls. 1 waiting for your vote.', count: 1 });
    expect(polls(3)).toEqual({ key: 'polls', label: 'Polls', says: 'Polls. 3 waiting for your vote.', count: 3 });
  });

  it('is left out when none is waiting', () => {
    expect(polls(0)).toEqual({ key: 'polls', label: 'Polls', says: 'Polls' });
    expect(polls()).toEqual({ key: 'polls', label: 'Polls', says: 'Polls' });
    expect(polls(-2)).toEqual({ key: 'polls', label: 'Polls', says: 'Polls' });
  });

  it('is on no other chip', () => {
    for (const shortcut of shortcutsFor({ ...FULL, toVote: 4 })) {
      if (shortcut.key !== 'polls') expect(shortcut.count).toBeUndefined();
    }
  });
});
