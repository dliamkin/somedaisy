import { followed, mutedIds, mutedLast, mutedLine, withMute } from '../list-mutes';

const lists = [
  { id: 'bcn', name: 'Barcelona' },
  { id: 'sev', name: 'Seville' },
  { id: 'mad', name: 'Madrid' },
];
const ideas = [
  { id: 1, list_id: 'bcn' },
  { id: 2, list_id: 'sev' },
  { id: 3, list_id: 'bcn' },
  { id: 4, list_id: 'mad' },
];

describe('mutedIds', () => {
  it('is what was saved', () => {
    expect([...mutedIds(['bcn', 'mad'])]).toEqual(['bcn', 'mad']);
  });

  it('is nothing when muting is not set up yet', () => {
    expect(mutedIds(null).size).toBe(0);
    expect(mutedIds(undefined).size).toBe(0);
  });
});

describe('mutedLast', () => {
  it('puts the muted lists after the rest, each half in its own order', () => {
    expect(mutedLast(lists, mutedIds(['bcn'])).map((l) => l.id)).toEqual(['sev', 'mad', 'bcn']);
    expect(mutedLast(lists, mutedIds(['mad', 'bcn'])).map((l) => l.id)).toEqual(['sev', 'bcn', 'mad']);
  });

  it('leaves the lists alone when nothing is muted', () => {
    expect(mutedLast(lists, mutedIds([]))).toEqual(lists);
  });

  it('does not change the lists it was given', () => {
    const given = [...lists];
    mutedLast(given, mutedIds(['bcn']));
    expect(given).toEqual(lists);
  });
});

describe('followed', () => {
  it('leaves out what is on a muted list', () => {
    expect(followed(ideas, mutedIds(['bcn'])).map((i) => i.id)).toEqual([2, 4]);
  });

  it('keeps the ideas of the list being looked at, muted or not', () => {
    expect(followed(ideas, mutedIds(['bcn', 'mad']), 'bcn').map((i) => i.id)).toEqual([1, 2, 3]);
  });

  it('is every idea when nothing is muted', () => {
    expect(followed(ideas, mutedIds(null))).toEqual(ideas);
  });
});

describe('withMute', () => {
  it('adds a list, once', () => {
    expect(withMute(['sev'], 'bcn', true)).toEqual(['sev', 'bcn']);
    expect(withMute(['sev', 'bcn'], 'bcn', true)).toEqual(['sev', 'bcn']);
  });

  it('takes a list off', () => {
    expect(withMute(['sev', 'bcn'], 'sev', false)).toEqual(['bcn']);
    expect(withMute(['bcn'], 'sev', false)).toEqual(['bcn']);
  });
});

describe('mutedLine', () => {
  it('names the one list that is muted, and how much it holds', () => {
    expect(mutedLine(lists, ideas, mutedIds(['bcn']))).toBe('2 ideas in Barcelona are not shown here. You muted that list.');
    expect(mutedLine(lists, ideas, mutedIds(['sev']))).toBe('1 idea in Seville is not shown here. You muted that list.');
  });

  it('counts several lists together', () => {
    expect(mutedLine(lists, ideas, mutedIds(['bcn', 'mad']))).toBe('3 ideas in 2 lists are not shown here. You muted those lists.');
  });

  it('only counts the muted lists that hold something', () => {
    const more = [...lists, { id: 'gra', name: 'Granada' }];
    expect(mutedLine(more, ideas, mutedIds(['sev', 'gra']))).toBe('1 idea in Seville is not shown here. You muted that list.');
  });

  it('says nothing when nothing is left out', () => {
    expect(mutedLine(lists, ideas, mutedIds([]))).toBeNull();
    expect(mutedLine([...lists, { id: 'gra', name: 'Granada' }], ideas, mutedIds(['gra']))).toBeNull();
  });
});
