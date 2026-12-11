import {
  addedLine,
  addToPollLabel,
  borrowable,
  borrowedIn,
  canStart,
  draftFrom,
  emptyDraft,
  keepKnown,
  leavePicked,
  linksIn,
  pickingFor,
  readLinks,
  roomIn,
  soFar,
  startNeeds,
  startPicking,
  takePicked,
  tidyQuestion,
  toStart,
  withIdeas,
  withNew,
  without,
  worthKeeping,
  type PollDraft,
} from '../poll-draft';
import { OPTIONS_MAX, QUESTION_MAX } from '../polls';

// The name of a page is tidied by the link-preview helper, which sits beside the code that asks
// the database. Nothing here asks it.
jest.mock('../supabase', () => ({ db: jest.fn() }));

const named = (...titles: string[]) => titles.map((title) => ({ title }));

/** A poll being made with this many typed options. */
function draftOf(count: number, question = 'Where do we stay?'): PollDraft {
  const made = withNew({ ...emptyDraft('list-1'), question }, named(...Array.from({ length: count }, (_, at) => `Option ${at + 1}`)));
  return made.draft;
}

describe('a poll being made', () => {
  it('starts with no question and no options, picking one', () => {
    expect(emptyDraft('list-1')).toEqual({ question: '', listId: 'list-1', each: 1, options: [], made: 0 });
    expect(roomIn(emptyDraft(null))).toBe(OPTIONS_MAX);
  });

  it('can start with a question filled in, when the page was opened from one', () => {
    expect(draftFrom('list-1', 'Where do we stay?')).toEqual({ ...emptyDraft('list-1'), question: 'Where do we stay?' });
    expect(draftFrom(null)).toEqual(emptyDraft(null));
    expect(draftFrom('list-1', null)).toEqual(emptyDraft('list-1'));
    expect(draftFrom('list-1', '')).toEqual(emptyDraft('list-1'));
  });

  it('tidies a question that came in the address, and cuts one that is too long', () => {
    expect(draftFrom(null, '  Where   do we\nstay?  ').question).toBe('Where do we stay?');
    const long = draftFrom(null, `${'word '.repeat(40)}end`).question;
    expect(long.length).toBeLessThanOrEqual(QUESTION_MAX);
    expect(long).toBe(long.trim());
    // Something that is not words at all, as a mangled address can hand over.
    expect(draftFrom(null, ['a', 'b'] as unknown as string).question).toBe('');
  });

  it('adds new options in the order given, each with a key of its own', () => {
    const { draft, added, left } = withNew(emptyDraft('list-1'), [
      { title: '  Loft   near the beach ', link: 'https://example.com/loft', image_url: 'https://example.com/loft.jpg' },
      { title: 'Garden flat', note: '  Quiet street  ' },
    ]);
    expect(added).toBe(2);
    expect(left).toBe(0);
    expect(draft.options).toEqual([
      { key: 'new:0', kind: 'new', title: 'Loft near the beach', link: 'https://example.com/loft', note: null, picture: 'https://example.com/loft.jpg' },
      { key: 'new:1', kind: 'new', title: 'Garden flat', link: null, note: 'Quiet street', picture: null },
    ]);
    expect(draft.made).toBe(2);
  });

  it('keeps a picture only with a link', () => {
    const { draft } = withNew(emptyDraft('list-1'), [{ title: 'No link', image_url: 'https://example.com/a.jpg' }]);
    expect(draft.options[0]).toMatchObject({ link: null, picture: null });
  });

  it('does not add an option with no name', () => {
    const { draft, added, left } = withNew(emptyDraft('list-1'), named('   ', 'Real one'));
    expect(added).toBe(1);
    expect(left).toBe(0);
    expect(draft.options).toHaveLength(1);
  });

  it('never reuses a key after an option is removed', () => {
    const two = draftOf(2);
    const one = without(two, 'new:0');
    const again = withNew(one, named('Another')).draft;
    expect(again.options.map((o) => o.key)).toEqual(['new:1', 'new:2']);
  });

  it('takes only as many as fit, and says how many did not', () => {
    const nearly = draftOf(OPTIONS_MAX - 1);
    const { draft, added, left } = withNew(nearly, named('Fits', 'Does not', 'Nor this'));
    expect(added).toBe(1);
    expect(left).toBe(2);
    expect(draft.options).toHaveLength(OPTIONS_MAX);
    expect(roomIn(draft)).toBe(0);
    expect(withNew(draft, named('One more')).added).toBe(0);
  });

  it('borrows each idea once, as many as fit', () => {
    const first = withIdeas(draftOf(1), ['a', 'b', 'a']);
    expect(borrowedIn(first)).toEqual(['a', 'b']);
    const second = withIdeas(first, ['b', 'c']);
    expect(borrowedIn(second)).toEqual(['a', 'b', 'c']);
    expect(second.options.map((o) => o.key)).toEqual(['new:0', 'idea:a', 'idea:b', 'idea:c']);

    const nearly = draftOf(OPTIONS_MAX - 1);
    expect(borrowedIn(withIdeas(nearly, ['a', 'b']))).toEqual(['a']);
  });

  it('removes one option by its key', () => {
    const draft = withIdeas(draftOf(2), ['a']);
    expect(without(draft, 'idea:a').options.map((o) => o.key)).toEqual(['new:0', 'new:1']);
    expect(without(draft, 'nothing').options).toHaveLength(3);
  });

  it('drops a borrowed idea that can no longer be borrowed, and nothing else', () => {
    const draft = withIdeas(draftOf(1), ['a', 'b']);
    expect(keepKnown(draft, new Set(['a', 'b']))).toBe(draft);
    expect(keepKnown(draft, new Set(['b'])).options.map((o) => o.key)).toEqual(['new:0', 'idea:b']);
  });

  it('tidies the question to one line', () => {
    expect(tidyQuestion('  Where   do we\nstay?  ')).toBe('Where do we stay?');
  });

  it('can start with a question, a list and two options', () => {
    expect(canStart(draftOf(2))).toBe(true);
    expect(canStart(draftOf(1))).toBe(false);
    expect(canStart(draftOf(2, '   '))).toBe(false);
    expect(canStart({ ...draftOf(2), listId: null })).toBe(false);
    expect(canStart(draftOf(2, 'x'.repeat(QUESTION_MAX)))).toBe(true);
    expect(canStart(draftOf(2, 'x'.repeat(QUESTION_MAX + 1)))).toBe(false);
    expect(canStart(draftOf(OPTIONS_MAX))).toBe(true);
  });

  it('says what the poll still needs', () => {
    expect(startNeeds(draftOf(0, ''))).toBe('It needs a question and at least two options.');
    expect(startNeeds(draftOf(1))).toBe('It needs at least two options.');
    expect(startNeeds(draftOf(2, ''))).toBe('It needs a question.');
    expect(startNeeds(draftOf(2))).toBeNull();
  });

  it('asks before leaving only once there are options', () => {
    const asked: PollDraft = { ...emptyDraft('list-1'), question: 'Typed a question' };
    expect(worthKeeping(asked)).toBe(false);
    expect(worthKeeping(draftOf(1))).toBe(true);
  });

  it('counts the options so far', () => {
    expect(soFar(0)).toBe('None yet');
    expect(soFar(1)).toBe('1 so far');
    expect(soFar(3)).toBe('3 so far');
  });

  it('sends new options and borrowed ideas apart, each in the order added', () => {
    let draft = withNew(emptyDraft('list-1'), [{ title: 'Loft', link: 'https://example.com/loft', image_url: 'https://example.com/loft.jpg' }]).draft;
    draft = withIdeas(draft, ['b']);
    draft = withNew(draft, [{ title: 'Garden flat', note: 'Quiet' }]).draft;
    draft = withIdeas(draft, ['a']);
    expect(toStart(draft)).toEqual({
      fresh: [
        { title: 'Loft', link: 'https://example.com/loft', note: null, image_url: 'https://example.com/loft.jpg' },
        { title: 'Garden flat', link: null, note: 'Quiet', image_url: null },
      ],
      borrowed: ['b', 'a'],
    });
  });
});

describe('several links at once', () => {
  it('finds one link', () => {
    expect(linksIn(' https://example.com/a ')).toEqual({ links: ['https://example.com/a'], unread: [] });
    expect(linksIn('')).toEqual({ links: [], unread: [] });
  });

  it('finds links on lines of their own, with spaces or commas between, each once', () => {
    const { links, unread } = linksIn('https://example.com/a\nhttps://example.com/b  https://example.com/c,\r\nhttps://example.com/a');
    expect(links).toEqual(['https://example.com/a', 'https://example.com/b', 'https://example.com/c']);
    expect(unread).toEqual([]);
  });

  it('splits two links that ran together when the line break was dropped', () => {
    expect(linksIn('https://example.com/ahttps://example.com/b').links).toEqual(['https://example.com/a', 'https://example.com/b']);
  });

  it('sets aside what is not a web address', () => {
    const { links, unread } = linksIn('see https://example.com/a and https://example.com/b');
    expect(links).toEqual(['https://example.com/a', 'https://example.com/b']);
    expect(unread).toEqual(['see', 'and']);
  });

  it('makes an option of each page that gave a name, in the order given', async () => {
    const pages: Record<string, { picture: string | null; title: string | null }> = {
      'https://example.com/a': { picture: 'https://example.com/a.jpg', title: 'Loft near the beach' },
      'https://example.com/b': { picture: null, title: null },
      'https://example.com/c': { picture: null, title: 'Garden flat' },
    };
    const seen: [number, number][] = [];
    const read = await readLinks(
      ['https://example.com/a', 'https://example.com/b', 'https://example.com/c', 'https://example.com/broken'],
      async (link) => {
        if (!(link in pages)) throw new Error('offline');
        return pages[link];
      },
      (done, of) => seen.push([done, of]),
      2,
    );
    expect(read.options).toEqual([
      { title: 'Loft near the beach', link: 'https://example.com/a', image_url: 'https://example.com/a.jpg' },
      { title: 'Garden flat', link: 'https://example.com/c', image_url: null },
    ]);
    expect(read.unread).toEqual(['https://example.com/b', 'https://example.com/broken']);
    expect(seen).toEqual([
      [1, 4],
      [2, 4],
      [3, 4],
      [4, 4],
    ]);
  });

  it('never asks for more pages at a time than it was told to', async () => {
    let now = 0;
    let most = 0;
    const links = Array.from({ length: 7 }, (_, at) => `https://example.com/${at}`);
    const read = await readLinks(
      links,
      async (link) => {
        now += 1;
        most = Math.max(most, now);
        await new Promise((done) => setTimeout(done, 1));
        now -= 1;
        return { picture: null, title: `Page ${link.slice(-1)}` };
      },
      undefined,
      3,
    );
    expect(most).toBeLessThanOrEqual(3);
    expect(read.options.map((o) => o.title)).toEqual(links.map((l) => `Page ${l.slice(-1)}`));
    expect(read.unread).toEqual([]);
  });

  it('reads nothing when there is nothing to read', async () => {
    expect(await readLinks([], async () => ({ picture: null, title: 'x' }))).toEqual({ options: [], unread: [] });
  });

  it('says how many were added', () => {
    expect(addedLine(1)).toBe('Added 1 option.');
    expect(addedLine(4)).toBe('Added 4 options.');
  });
});

describe('picking from the ideas a group has', () => {
  const idea = (id: string, more: Partial<{ planned_for: string | null; checked_at: string | null; poll_id: string | null }> = {}) => ({ id, list_id: 'list-1', planned_for: null, ...more });

  it('offers an idea with no date, and says why another cannot be picked', () => {
    const rows = borrowable([idea('free'), idea('dated', { planned_for: '2027-01-05' }), idea('asked')], [idea('lent', { poll_id: 'poll-1' })], new Set(['asked']));
    expect(rows.map((row) => [row.idea.id, row.why])).toEqual([
      ['free', null],
      ['dated', 'Has a date already'],
      ['asked', 'Finding a day'],
      ['lent', 'In another poll'],
    ]);
  });

  it('puts the ideas that can be picked first, each kind in the order given', () => {
    const rows = borrowable([idea('dated', { planned_for: '2027-01-05' }), idea('one'), idea('two')], [], new Set());
    expect(rows.map((row) => row.idea.id)).toEqual(['one', 'two', 'dated']);
  });

  it('leaves out an idea ticked off on a checklist', () => {
    expect(borrowable([idea('done', { checked_at: '2026-12-01T10:00:00Z' }), idea('open')], [], new Set()).map((row) => row.idea.id)).toEqual(['open']);
  });

  it('names its button after how many are ticked', () => {
    expect(addToPollLabel(0)).toBe('Add to the poll');
    expect(addToPollLabel(1)).toBe('Add 1 to the poll');
    expect(addToPollLabel(2)).toBe('Add 2 to the poll');
  });
});

describe('word left between the two pages', () => {
  it('says what the poll has on the way there, and what was picked on the way back, once', () => {
    expect(pickingFor('g1')).toBeNull();
    startPicking('g1', { already: ['a'], room: 5 });
    expect(pickingFor('g1')).toEqual({ already: ['a'], room: 5 });
    expect(pickingFor('g2')).toBeNull();

    leavePicked('g1', ['b', 'c']);
    expect(takePicked('g1')).toEqual(['b', 'c']);
    expect(takePicked('g1')).toEqual([]);
    expect(pickingFor('g1')).toBeNull();
  });

  it('forgets what was picked last time when picking starts again', () => {
    leavePicked('g3', ['old']);
    startPicking('g3', { already: [], room: 30 });
    expect(takePicked('g3')).toEqual([]);
  });
});
