import { IDEA_VIEW_LABEL, IDEA_VIEW_SAYS, IDEA_VIEWS, inSays, inWords, rowControl, rowLine, rowSays, thumbSays, tickSays, toIdeaView } from '../idea-view';

describe('the choice between big cards and small rows', () => {
  it('has big cards first, then small rows', () => {
    expect(IDEA_VIEWS).toEqual(['cards', 'rows']);
  });

  it('names each half of the switch, and the switch', () => {
    expect(IDEA_VIEW_SAYS).toEqual({ cards: 'Big cards', rows: 'Small rows' });
    expect(IDEA_VIEW_LABEL).toBe('How ideas are shown');
  });

  it('reads "rows" back as small rows', () => {
    expect(toIdeaView('rows')).toBe('rows');
  });

  it('starts as big cards when nothing is saved', () => {
    expect(toIdeaView(null)).toBe('cards');
    expect(toIdeaView(undefined)).toBe('cards');
  });

  it('takes anything it does not know as big cards', () => {
    expect(toIdeaView('cards')).toBe('cards');
    expect(toIdeaView('ROWS')).toBe('cards');
    expect(toIdeaView('')).toBe('cards');
    expect(toIdeaView(1)).toBe('cards');
    expect(toIdeaView({})).toBe('cards');
  });
});

describe('what is at the right of a small row', () => {
  const plain = { toDo: true, checkable: false, done: false, planned: false };

  it('is "I\'m in" on a list that gives dates', () => {
    expect(rowControl(plain)).toBe('in');
  });

  it('is thumbs on a list that only keeps things', () => {
    expect(rowControl({ ...plain, toDo: false })).toBe('thumbs');
  });

  it('is the tick on a checklist', () => {
    expect(rowControl({ ...plain, toDo: false, checkable: true })).toBe('tick');
  });

  it('is the tick on a checklist that gives dates too', () => {
    expect(rowControl({ ...plain, checkable: true })).toBe('tick');
  });

  it('is the tick on anything that is marked, so the mark can be taken off on any list', () => {
    expect(rowControl({ ...plain, done: true })).toBe('tick');
    expect(rowControl({ ...plain, toDo: false, done: true })).toBe('tick');
    expect(rowControl({ ...plain, checkable: true, done: true, planned: true })).toBe('tick');
  });

  it('is "I\'m in" on a checklist\'s idea that has a date, which is finished from its card', () => {
    expect(rowControl({ toDo: true, checkable: true, done: false, planned: true })).toBe('in');
  });
});

describe('the line under a small row\'s name', () => {
  it('says the list and who added it', () => {
    expect(rowLine({ listName: 'Barcelona', addedBy: 'stef', done: false, doneBy: null })).toBe('Barcelona · stef');
  });

  it('says "you" for the person looking', () => {
    expect(rowLine({ listName: 'Madrid', addedBy: 'you', done: false, doneBy: null })).toBe('Madrid · you');
  });

  it('says who marked it once it is done', () => {
    expect(rowLine({ listName: 'Camping kit', addedBy: 'you', done: true, doneBy: 'Maya' })).toBe('Camping kit · Done by Maya');
  });

  it('says only "Done" when nobody is known to have marked it', () => {
    expect(rowLine({ listName: 'Camping kit', addedBy: 'you', done: true, doneBy: null })).toBe('Camping kit · Done');
  });

  it('leaves the list out when it is not known', () => {
    expect(rowLine({ listName: null, addedBy: 'Leo', done: false, doneBy: null })).toBe('Leo');
    expect(rowLine({ listName: null, addedBy: 'Leo', done: true, doneBy: 'you' })).toBe('Done by you');
  });

  it('has no em dash', () => {
    expect(rowLine({ listName: 'Barcelona', addedBy: 'stef', done: false, doneBy: null })).not.toContain('—');
  });
});

describe('what a screen reader hears for a small row', () => {
  const row = { title: 'Flamenco in Triana', listName: 'Seville', addedBy: 'Syrnik', done: false, doneBy: null, comments: 5 };

  it('says the name, the list, who added it, the comments and what a tap does', () => {
    expect(rowSays(row)).toBe('Flamenco in Triana. Seville, added by Syrnik. 5 comments. Opens the idea.');
  });

  it('says one comment as one', () => {
    expect(rowSays({ ...row, comments: 1 })).toBe('Flamenco in Triana. Seville, added by Syrnik. 1 comment. Opens the idea.');
  });

  it('says nothing about comments when there are none', () => {
    expect(rowSays({ ...row, comments: 0 })).toBe('Flamenco in Triana. Seville, added by Syrnik. Opens the idea.');
  });

  it('says who marked it once it is done', () => {
    expect(rowSays({ ...row, title: 'Book the campsite', listName: 'Camping kit', done: true, doneBy: 'Maya', comments: 0 })).toBe('Book the campsite. Camping kit, done by Maya. Opens the idea.');
    expect(rowSays({ ...row, done: true, doneBy: null, comments: 0 })).toBe('Flamenco in Triana. Seville, done. Opens the idea.');
  });

  it('starts its second sentence with a capital when the list is not known', () => {
    expect(rowSays({ ...row, listName: null, comments: 0 })).toBe('Flamenco in Triana. Added by Syrnik. Opens the idea.');
    expect(rowSays({ ...row, listName: null, done: true, doneBy: 'you', comments: 2 })).toBe('Flamenco in Triana. Done by you. 2 comments. Opens the idea.');
  });
});

describe('the words on a small row\'s buttons', () => {
  it('says "I\'m in" alone until someone is', () => {
    expect(inWords(0)).toBe("I'm in");
  });

  it('says how many are in after that', () => {
    expect(inWords(1)).toBe("I'm in · 1");
    expect(inWords(4)).toBe("I'm in · 4");
  });

  it('tells a screen reader which idea "I\'m in" is for', () => {
    expect(inSays('Flamenco in Triana', 4)).toBe("I'm in for Flamenco in Triana, 4");
    expect(inSays('Pub!', 0)).toBe("I'm in for Pub!, 0");
  });

  it('tells a screen reader which idea a thumb is for, and how many gave it', () => {
    expect(thumbSays('up', 'Moon Unit', 0)).toBe('Thumbs up for Moon Unit');
    expect(thumbSays('up', 'Moon Unit', 1)).toBe('Thumbs up for Moon Unit, 1 person');
    expect(thumbSays('down', 'Moon Unit', 3)).toBe('Thumbs down for Moon Unit, 3 people');
  });

  it('gives the tick the words the button on a card has', () => {
    expect(tickSays('Pack the tent', false)).toBe('Mark Pack the tent as done');
    expect(tickSays('Pack the tent', true)).toBe('Undo: Pack the tent is not done');
  });
});
