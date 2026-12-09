import { ALL_ON, CHECKLIST, formShows, isChecklist, isToDo, KIND_NAMES, kindOf, NAME_ONLY, optionsLine, optionsOf, sameOptions, showsPlaces, withKind, type ListOptions } from '../list-options';

/** A list's choices, said in full: not a checklist unless `checks` says so. */
const options = (dates: boolean, links: boolean, notes: boolean, checks = false): ListOptions => ({ dates, checks, links, notes });

describe('optionsOf', () => {
  it('turns dates, links and notes on for a list that says nothing, and leaves it not a checklist', () => {
    expect(optionsOf({})).toEqual(ALL_ON);
    expect(optionsOf(null)).toEqual(ALL_ON);
    expect(optionsOf(undefined)).toEqual(ALL_ON);
    expect(optionsOf({ dates: null, checks: null, links: null, notes: null })).toEqual(ALL_ON);
    expect(ALL_ON.checks).toBe(false);
  });

  it('keeps what a list has turned off', () => {
    expect(optionsOf({ dates: false, links: true, notes: false })).toEqual(options(false, true, false));
    expect(optionsOf({ links: false })).toEqual(options(true, false, true));
  });

  it('is a checklist only when the list says so', () => {
    expect(optionsOf({ dates: false, checks: true, links: false, notes: false })).toEqual(CHECKLIST);
    expect(optionsOf({ dates: false, checks: false }).checks).toBe(false);
    // A list from a database without update 033 says nothing about it.
    expect(optionsOf({ dates: false }).checks).toBe(false);
  });

  it('is never a checklist while the list gives dates', () => {
    // An older copy of the app can turn dates back on without knowing about the checklist.
    expect(optionsOf({ dates: true, checks: true })).toEqual(ALL_ON);
    expect(optionsOf({ checks: true }).checks).toBe(false);
  });
});

describe('sameOptions', () => {
  it('compares all four', () => {
    expect(sameOptions(ALL_ON, options(true, true, true))).toBe(true);
    expect(sameOptions(ALL_ON, { ...ALL_ON, dates: false })).toBe(false);
    expect(sameOptions(ALL_ON, { ...ALL_ON, links: false })).toBe(false);
    expect(sameOptions(ALL_ON, { ...ALL_ON, notes: false })).toBe(false);
    expect(sameOptions(NAME_ONLY, CHECKLIST)).toBe(false);
    expect(sameOptions(CHECKLIST, options(false, false, false, true))).toBe(true);
  });
});

describe('formShows', () => {
  const empty = { link: false, note: false };

  it('shows every box for an ordinary list', () => {
    expect(formShows({}, empty)).toEqual({ link: true, note: true, place: true, tags: true, countMeIn: true });
  });

  it('leaves out what the list has turned off', () => {
    expect(formShows({ dates: false, links: false, notes: false }, empty)).toEqual({ link: false, note: false, place: false, tags: false, countMeIn: false });
    expect(formShows({ notes: false }, empty)).toEqual({ link: true, note: false, place: true, tags: true, countMeIn: true });
  });

  it('still shows a box that has something in it', () => {
    const nameOnly = { dates: false, links: false, notes: false };
    expect(formShows(nameOnly, { link: true, note: false })).toEqual({ link: true, note: false, place: false, tags: false, countMeIn: false });
    expect(formShows(nameOnly, { link: false, note: true })).toEqual({ link: false, note: true, place: false, tags: false, countMeIn: false });
    expect(formShows(nameOnly, { link: false, note: false, place: true })).toEqual({ link: false, note: false, place: true, tags: false, countMeIn: false });
  });

  it('shows the tags only where ideas can have dates', () => {
    expect(formShows({ dates: false }, empty).tags).toBe(false);
    expect(formShows({ dates: true }, empty).tags).toBe(true);
  });

  it('offers "Count me in" only where ideas can have dates', () => {
    expect(formShows({ dates: false }, empty).countMeIn).toBe(false);
    expect(formShows({ dates: true, links: false, notes: false }, empty).countMeIn).toBe(true);
  });

  it('treats a checklist like any other list without dates', () => {
    expect(formShows({ dates: false, checks: true, links: false, notes: true }, empty)).toEqual({ link: false, note: true, place: false, tags: false, countMeIn: false });
  });

  it('shows the place box where the list says to, whatever its kind', () => {
    expect(formShows({ dates: false, places: true }, empty).place).toBe(true);
    expect(formShows({ dates: true, places: false }, empty).place).toBe(false);
    expect(formShows({ dates: true, places: false }, { ...empty, place: true }).place).toBe(true);
  });
});

describe('the place box', () => {
  it('follows the kind of list until someone chooses: on for things to do, off for the other two', () => {
    expect(showsPlaces(ALL_ON)).toBe(true);
    expect(showsPlaces(CHECKLIST)).toBe(false);
    expect(showsPlaces(NAME_ONLY)).toBe(false);
    expect(showsPlaces(optionsOf({}))).toBe(true);
    expect(showsPlaces(optionsOf({ dates: false, places: null }))).toBe(false);
    expect(showsPlaces(optionsOf(null))).toBe(true);
  });

  it('is what the list says once someone has chosen', () => {
    expect(showsPlaces(optionsOf({ dates: false, places: true }))).toBe(true);
    expect(showsPlaces(optionsOf({ dates: true, places: false }))).toBe(false);
    expect(showsPlaces(optionsOf({ dates: false, checks: true, places: true }))).toBe(true);
  });

  it("is only said in a list's choices when the list says it", () => {
    expect(optionsOf({})).not.toHaveProperty('places');
    expect(optionsOf({ places: null })).not.toHaveProperty('places');
    expect(optionsOf({ places: false })).toHaveProperty('places', false);
    expect(optionsOf({ places: true })).toEqual({ ...ALL_ON, places: true });
  });

  it('counts when two sets of choices are compared', () => {
    expect(sameOptions(ALL_ON, { ...ALL_ON, places: true })).toBe(false);
    expect(sameOptions({ ...ALL_ON, places: false }, { ...ALL_ON, places: true })).toBe(false);
    expect(sameOptions({ ...ALL_ON, places: true }, { ...ALL_ON, places: true })).toBe(true);
  });

  it('goes with the kind when a list that follows its kind changes kind', () => {
    expect(showsPlaces(withKind(ALL_ON, 'keep', false))).toBe(false);
    expect(showsPlaces(withKind(optionsOf({ dates: false }), 'todo', false))).toBe(true);
    expect(showsPlaces(withKind(ALL_ON, 'check', true))).toBe(false);
  });

  it('stays as it was switched by hand when a list that exists changes kind, and starts again on one being made', () => {
    const on = optionsOf({ dates: false, places: true });
    expect(withKind(on, 'todo', false).places).toBe(true);
    expect(showsPlaces(withKind(optionsOf({ dates: true, places: false }), 'keep', false))).toBe(false);
    expect(showsPlaces(withKind(optionsOf({ dates: true, places: false }), 'check', false))).toBe(false);
    expect(withKind(optionsOf({ dates: true, places: false }), 'keep', true)).toEqual(NAME_ONLY);
    expect(withKind(on, 'todo', true)).toEqual(ALL_ON);
  });
});

describe('isToDo', () => {
  it('is true for an idea on a list that gives dates, and on a list that says nothing', () => {
    expect(isToDo({ dates: true }, null)).toBe(true);
    expect(isToDo({}, null)).toBe(true);
    expect(isToDo(null)).toBe(true);
  });

  it('is false for an idea that is only kept, such as a name for a band', () => {
    expect(isToDo({ dates: false }, null)).toBe(false);
    expect(isToDo({ dates: false, links: true, notes: true })).toBe(false);
  });

  it('is false for an idea on a checklist, which is marked as done and never planned', () => {
    expect(isToDo({ dates: false, checks: true }, null)).toBe(false);
  });

  it('stays true for an idea that already has a date, even after its list stopped giving them', () => {
    expect(isToDo({ dates: false }, '2026-11-20T21:30:00Z')).toBe(true);
    expect(isToDo({ dates: false, checks: true }, '2026-11-20T21:30:00Z')).toBe(true);
  });
});

describe('isChecklist', () => {
  it('is true only for a list without dates that says its ideas can be marked as done', () => {
    expect(isChecklist({ dates: false, checks: true })).toBe(true);
    expect(isChecklist({ dates: false, checks: false })).toBe(false);
    expect(isChecklist({ dates: false })).toBe(false);
    expect(isChecklist({ dates: true, checks: true })).toBe(false);
    expect(isChecklist({})).toBe(false);
    expect(isChecklist(null)).toBe(false);
  });
});

describe('kindOf', () => {
  it('is things to do when the list gives dates', () => {
    expect(kindOf(ALL_ON)).toBe('todo');
    expect(kindOf(options(true, false, false))).toBe('todo');
    // Dates win, should a list ever say both.
    expect(kindOf(options(true, true, true, true))).toBe('todo');
  });

  it('is a checklist when it does not, and its ideas can be marked as done', () => {
    expect(kindOf(CHECKLIST)).toBe('check');
    expect(kindOf(options(false, true, true, true))).toBe('check');
  });

  it('is just a list otherwise', () => {
    expect(kindOf(NAME_ONLY)).toBe('keep');
    expect(kindOf(options(false, true, true))).toBe('keep');
  });

  it('has a name for each kind', () => {
    expect(KIND_NAMES).toEqual({ todo: 'Things to do', check: 'Checklist', keep: 'Just a list' });
  });
});

describe('withKind', () => {
  it('sets everything for a list that is being made', () => {
    expect(withKind(ALL_ON, 'keep', true)).toEqual(NAME_ONLY);
    expect(withKind(NAME_ONLY, 'todo', true)).toEqual(ALL_ON);
    expect(withKind(ALL_ON, 'check', true)).toEqual(CHECKLIST);
    expect(withKind(CHECKLIST, 'keep', true)).toEqual(NAME_ONLY);
    expect(withKind(CHECKLIST, 'todo', true)).toEqual(ALL_ON);
    // Whatever was switched by hand before goes back to what the kind usually wants.
    expect(withKind(options(false, true, false), 'todo', true)).toEqual(ALL_ON);
    expect(withKind(options(false, true, true), 'check', true)).toEqual(CHECKLIST);
  });

  it('changes only the kind for a list that already exists', () => {
    expect(withKind(ALL_ON, 'keep', false)).toEqual(options(false, true, true));
    expect(withKind(options(false, true, false), 'todo', false)).toEqual(options(true, true, false));
    // Its link and note boxes stay as its people left them.
    expect(withKind(ALL_ON, 'check', false)).toEqual(options(false, true, true, true));
    expect(withKind(options(false, false, true), 'check', false)).toEqual(options(false, false, true, true));
    expect(withKind(options(false, false, true, true), 'keep', false)).toEqual(options(false, false, true));
    expect(withKind(options(false, false, true, true), 'todo', false)).toEqual(options(true, false, true));
  });

  it('changes nothing when the kind is the one it already is', () => {
    const keptLink = options(false, true, false);
    expect(withKind(keptLink, 'keep', true)).toBe(keptLink);
    expect(withKind(keptLink, 'keep', false)).toBe(keptLink);
    const noNote = options(true, true, false);
    expect(withKind(noNote, 'todo', true)).toBe(noNote);
    const withNote = options(false, false, true, true);
    expect(withKind(withNote, 'check', true)).toBe(withNote);
  });
});

describe('optionsLine', () => {
  it('names what is on', () => {
    expect(optionsLine(ALL_ON)).toBe('Dates, links, notes, places');
    expect(optionsLine({ ...ALL_ON, places: false })).toBe('Dates, links, notes');
    expect(optionsLine({ ...NAME_ONLY, places: true })).toBe('Places');
    expect(optionsLine(options(false, true, false))).toBe('Links');
    expect(optionsLine(NAME_ONLY)).toBe('Name only');
    expect(optionsLine(CHECKLIST)).toBe('Ticks');
    expect(optionsLine(options(false, false, true, true))).toBe('Ticks, notes');
  });
});
