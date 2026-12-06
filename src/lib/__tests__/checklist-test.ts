import { doneLast, doneWords, isChecked, progressLine, withCheck } from '../checklist';

// "5 min ago" comes from the comments' own file, which also talks to the database. Nothing here does.
jest.mock('../supabase', () => ({ db: jest.fn() }));

const idea = (id: string, created: string, checked: string | null = null) => ({ id, created_at: created, checked_at: checked });
const ids = (ideas: { id: string }[]) => ideas.map((i) => i.id);

describe('isChecked', () => {
  it('is true only for an idea with a mark', () => {
    expect(isChecked({ checked_at: '2026-12-04T10:00:00Z' })).toBe(true);
    expect(isChecked({ checked_at: null })).toBe(false);
    // An idea from a database without update 033 has no such thing at all.
    expect(isChecked({})).toBe(false);
  });
});

describe('doneLast', () => {
  // As the group's page hands them over: newest first.
  const ideas = [
    idea('newest', '2026-12-04T09:00:00Z'),
    idea('done-early', '2026-12-03T09:00:00Z', '2026-12-03T12:00:00Z'),
    idea('middle', '2026-12-02T09:00:00Z'),
    idea('done-late', '2026-12-01T09:00:00Z', '2026-12-04T12:00:00Z'),
    idea('oldest', '2026-11-20T09:00:00Z'),
  ];

  it('puts what is done under what is still to do', () => {
    expect(ids(doneLast(ideas, false))).toEqual(['newest', 'middle', 'oldest', 'done-late', 'done-early']);
  });

  it('on a checklist, puts what has waited longest at the top', () => {
    expect(ids(doneLast(ideas, true))).toEqual(['oldest', 'middle', 'newest', 'done-late', 'done-early']);
  });

  it('has the most recently marked first among the done ones, whichever way round the rest are', () => {
    for (const oldestFirst of [false, true]) expect(ids(doneLast(ideas, oldestFirst)).slice(3)).toEqual(['done-late', 'done-early']);
  });

  it('tells times apart however they are written', () => {
    // The database writes "+00:00" and a phone writes "Z". Both are the same clock.
    const mixed = [idea('a', '2026-12-01T00:00:00Z', '2026-12-04T10:00:00.5+00:00'), idea('b', '2026-12-01T00:00:00Z', '2026-12-04T10:00:00.250Z'), idea('c', '2026-12-01T00:00:00Z', '2026-12-04T12:00:00+02:00')];
    expect(ids(doneLast(mixed, true))).toEqual(['a', 'b', 'c']);
  });

  it('keeps ideas added at the same moment in one steady order', () => {
    const twins = [idea('b', '2026-12-01T00:00:00Z'), idea('a', '2026-12-01T00:00:00Z')];
    expect(ids(doneLast(twins, true))).toEqual(['a', 'b']);
    // Newest first is the order they came in, which is left alone.
    expect(ids(doneLast(twins, false))).toEqual(['b', 'a']);
  });

  it('changes nothing when nothing is done, and leaves what it was given alone', () => {
    const open = [idea('x', '2026-12-02T00:00:00Z'), idea('y', '2026-12-01T00:00:00Z')];
    expect(ids(doneLast(open, false))).toEqual(['x', 'y']);
    expect(ids(doneLast(open, true))).toEqual(['y', 'x']);
    expect(ids(open)).toEqual(['x', 'y']);
    expect(doneLast([], true)).toEqual([]);
  });
});

describe('doneWords', () => {
  const now = new Date('2026-12-04T12:00:00Z');

  it('says who marked it and how long ago', () => {
    expect(doneWords('2026-12-04T11:55:00Z', 'Sam', now)).toBe('Done by Sam · 5 min ago');
    expect(doneWords('2026-12-04T11:59:40Z', 'you', now)).toBe('Done by you · just now');
    expect(doneWords('2026-12-04T09:00:00Z', 'Sam', now)).toBe('Done by Sam · 3 hr ago');
  });

  it('leaves the name out when it is not known', () => {
    expect(doneWords('2026-12-04T11:55:00Z', null, now)).toBe('Done · 5 min ago');
  });
});

describe('progressLine', () => {
  const done = { checked_at: '2026-12-04T10:00:00Z' };
  const open = { checked_at: null };

  it('counts what is done out of everything on the list', () => {
    expect(progressLine([open, open, open])).toBe('0 of 3 done');
    expect(progressLine([done, open, done, open, open, open, done])).toBe('3 of 7 done');
  });

  it('says so when everything is done', () => {
    expect(progressLine([done])).toBe('All done');
    expect(progressLine([done, done])).toBe('All done');
  });

  it('has nothing to say about an empty list', () => {
    expect(progressLine([])).toBeNull();
  });
});

describe('withCheck', () => {
  const now = new Date('2026-12-04T12:00:00Z');
  const tent = { id: 't', title: 'Pack the tent', checked_at: null as string | null, checked_by: null as string | null };

  it('marks an idea as done by this person, now', () => {
    expect(withCheck(tent, true, 'ann', now)).toEqual({ ...tent, checked_at: '2026-12-04T12:00:00.000Z', checked_by: 'ann' });
  });

  it('takes the mark off, and the name with it', () => {
    expect(withCheck({ ...tent, checked_at: '2026-12-01T00:00:00Z', checked_by: 'bo' }, false, 'ann', now)).toEqual(tent);
  });

  it('leaves the idea it was given alone', () => {
    withCheck(tent, true, 'ann', now);
    expect(tent.checked_at).toBeNull();
  });
});
