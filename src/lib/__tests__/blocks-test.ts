import {
  BLOCK_ABOUT,
  BLOCK_QUIET,
  BLOCK_WHERE,
  BLOCKED_ABOUT,
  BLOCKED_TITLE,
  blockAfterReport,
  blockedIds,
  blockedNote,
  blockedPeople,
  blockLabel,
  blockOffer,
  blockTitle,
  canBlock,
  fetchBlockedPeople,
  foldedLine,
  fromOthers,
  hiddenNoteLine,
  NO_BLOCKING,
  NOBODY_BLOCKED,
  refusal,
  setBlocked,
  UNBLOCK_WHERE,
  withBlock,
} from '../blocks';
import { SECTIONS as PRIVACY } from '../privacy';
import { db } from '../supabase';
import { SECTIONS as TERMS } from '../terms';

jest.mock('../supabase', () => ({ db: jest.fn() }));

type Answer = { data?: unknown; error?: { code?: string; message?: string } | null };

/**
 * A stand-in for Supabase. `rpc` answers as the database would, and a query on a table resolves
 * to what is queued for that table, with the calls it was built from kept in `asked`.
 */
function fakeClient(tables: Record<string, Answer> = {}, rpc: (name: string, args?: Record<string, unknown>) => Promise<Answer> = async () => ({ data: null, error: null })) {
  const asked: { table: string; steps: unknown[][] }[] = [];
  const from = (table: string) => {
    const call = { table, steps: [] as unknown[][] };
    asked.push(call);
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'order', 'in', 'eq']) {
      builder[method] = (...args: unknown[]) => {
        call.steps.push([method, ...args]);
        return builder;
      };
    }
    builder.then = (resolve: (answer: Answer) => unknown, reject: (e: unknown) => unknown) => Promise.resolve({ data: null, error: null, ...(tables[table] ?? {}) }).then(resolve, reject);
    return builder;
  };
  const client = { from: jest.fn(from), rpc: jest.fn(rpc) };
  jest.mocked(db).mockReturnValue(client as never);
  return { client, asked };
}

const BO = '11111111-2222-4333-8444-555555555555';

describe('blockedIds', () => {
  it('is the people blocked, ready to ask about', () => {
    const blocked = blockedIds(['bo', 'cy']);
    expect(blocked.has('bo')).toBe(true);
    expect(blocked.has('ann')).toBe(false);
  });

  it('counts a database without blocking as nobody blocked', () => {
    expect(blockedIds(null).size).toBe(0);
    expect(blockedIds(undefined).size).toBe(0);
  });
});

describe('canBlock', () => {
  it('is for somebody else, never yourself', () => {
    expect(canBlock('bo', 'ann', [])).toBe(true);
    expect(canBlock('ann', 'ann', [])).toBe(false);
  });

  it('is still offered for someone already blocked, so that they can be unblocked', () => {
    expect(canBlock('bo', 'ann', ['bo'])).toBe(true);
  });

  it('is not for someone who has left, or for someone who is not signed in', () => {
    expect(canBlock(null, 'ann', [])).toBe(false);
    expect(canBlock(undefined, 'ann', [])).toBe(false);
    expect(canBlock('bo', null, [])).toBe(false);
    expect(canBlock('bo', undefined, [])).toBe(false);
  });

  it('is not offered while blocking is not set up in the database', () => {
    expect(canBlock('bo', 'ann', null)).toBe(false);
    expect(canBlock('bo', 'ann', undefined)).toBe(false);
  });
});

describe('withBlock', () => {
  it('adds someone once, and takes them away', () => {
    expect(withBlock([], 'bo', true)).toEqual(['bo']);
    expect(withBlock(['bo'], 'bo', true)).toEqual(['bo']);
    expect(withBlock(['bo', 'cy'], 'bo', false)).toEqual(['cy']);
    expect(withBlock(['cy'], 'bo', false)).toEqual(['cy']);
  });

  it('leaves what it was given as it was', () => {
    const saved = ['bo'];
    withBlock(saved, 'cy', true);
    expect(saved).toEqual(['bo']);
  });
});

describe('fromOthers', () => {
  const rows = [
    { id: 'c1', user_id: 'ann' },
    { id: 'c2', user_id: 'bo' },
    { id: 'c3', user_id: 'cy' },
    { id: 'c4', user_id: 'bo' },
  ];

  it('leaves out what a blocked person wrote, and keeps the rest in order', () => {
    expect(fromOthers(rows, blockedIds(['bo'])).map((row) => row.id)).toEqual(['c1', 'c3']);
  });

  it('keeps everything when nobody is blocked', () => {
    expect(fromOthers(rows, blockedIds(null))).toEqual(rows);
    expect(fromOthers(rows, blockedIds([]))).not.toBe(rows);
  });
});

describe('blockAfterReport', () => {
  it('offers the person who was reported', () => {
    expect(blockAfterReport({ kind: 'person', id: 'bo', words: 'Bo' }, 'ann', [])).toEqual({ id: 'bo', name: 'Bo' });
  });

  it('offers whoever wrote the comment, or added the idea', () => {
    expect(blockAfterReport({ kind: 'comment', id: 'c1', words: 'Rude', name: 'Bo', by: 'bo' }, 'ann', [])).toEqual({ id: 'bo', name: 'Bo' });
    expect(blockAfterReport({ kind: 'idea', id: 'i1', words: 'Picnic', name: ' Bo ', by: 'bo' }, 'ann', [])).toEqual({ id: 'bo', name: 'Bo' });
  });

  it('offers nobody when that person has left, or is not known', () => {
    expect(blockAfterReport({ kind: 'comment', id: 'c1', words: 'Rude', name: null, by: 'bo' }, 'ann', [])).toBeNull();
    expect(blockAfterReport({ kind: 'comment', id: 'c1', words: 'Rude', name: 'Bo' }, 'ann', [])).toBeNull();
    expect(blockAfterReport({ kind: 'idea', id: 'i1', words: 'Picnic' }, 'ann', [])).toBeNull();
    expect(blockAfterReport({ kind: 'person', id: 'bo', words: '  ' }, 'ann', [])).toBeNull();
  });

  it('offers nobody who is already blocked, and never the reporter', () => {
    expect(blockAfterReport({ kind: 'person', id: 'bo', words: 'Bo' }, 'ann', ['bo'])).toBeNull();
    expect(blockAfterReport({ kind: 'idea', id: 'i1', words: 'Picnic', name: 'Ann', by: 'ann' }, 'ann', [])).toBeNull();
  });

  it('offers nobody while blocking is not set up, or to someone who is not signed in', () => {
    expect(blockAfterReport({ kind: 'person', id: 'bo', words: 'Bo' }, 'ann', null)).toBeNull();
    expect(blockAfterReport({ kind: 'person', id: 'bo', words: 'Bo' }, null, [])).toBeNull();
  });
});

describe('the words', () => {
  it('name the person on the button and in the question', () => {
    expect(blockLabel('Bo', false)).toBe('Block Bo');
    expect(blockLabel('Bo', true)).toBe('Unblock Bo');
    expect(blockTitle('Bo')).toBe('Block Bo?');
    expect(blockedNote('Bo', true)).toBe('Bo is blocked.');
    expect(blockedNote('Bo', false)).toBe('Bo is unblocked.');
    expect(blockOffer('Bo')).toBe('You can also block Bo, so that you stop hearing from them.');
    expect(blockOffer(null)).toBe('You can also block this person, so that you stop hearing from them.');
  });

  it('have something to say when the name is not known', () => {
    expect(blockLabel(null, false)).toBe('Block this person');
    expect(blockLabel('  ', true)).toBe('Unblock this person');
    expect(blockTitle(undefined)).toBe('Block this person?');
    expect(blockedNote(null, true)).toBe('That person is blocked.');
    expect(foldedLine(null)).toBe('You blocked this person. Their comment is hidden.');
    expect(hiddenNoteLine(undefined)).toBe('You blocked this person, so the words they added are hidden.');
  });

  it('say whose comment is folded away, and whose words are hidden', () => {
    expect(foldedLine('Bo')).toBe('You blocked Bo. Their comment is hidden.');
    expect(hiddenNoteLine('Bo')).toBe('You blocked Bo, so the words they added are hidden.');
  });

  it('say what blocking does before it is done, and what it does not do', () => {
    expect(BLOCK_ABOUT).toContain('no notifications about what they do');
    expect(BLOCK_ABOUT).toContain('comments are folded away');
    expect(BLOCK_ABOUT).toContain('daily challenge');
    expect(BLOCK_ABOUT).toContain('Their ideas stay');
    expect(BLOCK_QUIET).toContain('They are not told');
    expect(BLOCK_QUIET).toContain('nothing changes for anyone else');
    expect(BLOCK_QUIET).toContain('every group you share');
    expect(BLOCK_QUIET).toContain('unblock them at any time');
  });

  it('say where a block is undone, by the name the page has', () => {
    expect(BLOCKED_TITLE).toBe('Blocked people');
    expect(UNBLOCK_WHERE).toContain(BLOCKED_TITLE);
    expect(UNBLOCK_WHERE).toContain('your account page');
    expect(BLOCK_WHERE).toContain('Group settings');
    expect(BLOCK_WHERE).toContain('three dots');
  });

  it('have no long dashes in anything a person reads', () => {
    const all = [BLOCK_ABOUT, BLOCK_QUIET, BLOCK_WHERE, BLOCKED_ABOUT, BLOCKED_TITLE, UNBLOCK_WHERE, NOBODY_BLOCKED, NO_BLOCKING, foldedLine('Bo'), hiddenNoteLine('Bo'), refusal(null), refusal({ code: 'PGRST202' })].join(' ');
    expect(all).not.toMatch(/[–—]/);
  });

  it('are matched by what the terms and the privacy policy say', () => {
    const terms = TERMS.flatMap((s) => s.blocks.flat()).join('\n');
    expect(terms).toContain('block them');
    expect(terms).toContain('They are not told');
    const privacy = PRIVACY.flatMap((s) => s.blocks.flat()).join('\n');
    expect(privacy).toContain('who you have blocked');
    expect(privacy).toContain('the name they had when you blocked them');
  });
});

describe('refusal', () => {
  it('says when the database does not have blocking yet', () => {
    expect(refusal({ code: 'PGRST202', message: 'Could not find the function public.set_blocked' })).toBe(NO_BLOCKING);
  });

  it('has words for what the database refuses', () => {
    expect(refusal({ message: 'That person is not in one of your groups' })).toBe('That person is no longer in one of your groups.');
    expect(refusal({ message: 'You cannot block yourself' })).toBe('You cannot block yourself.');
  });

  it("never shows the database's own words for something unexpected", () => {
    expect(refusal({ code: '23514', message: 'new row for relation "blocks" violates check constraint' })).toBe('Could not save that. Try again.');
    expect(refusal(null)).toBe('Could not save that. Try again.');
  });
});

describe('setBlocked', () => {
  it('asks the database to block, and to unblock', async () => {
    const { client } = fakeClient();
    await setBlocked(BO, true);
    expect(client.rpc).toHaveBeenLastCalledWith('set_blocked', { p_user: BO, p_blocked: true });
    await setBlocked(BO, false);
    expect(client.rpc).toHaveBeenLastCalledWith('set_blocked', { p_user: BO, p_blocked: false });
  });

  it('says in plain words why it was not saved', async () => {
    fakeClient({}, async () => ({ data: null, error: { code: 'P0001', message: 'That person is not in one of your groups' } }));
    await expect(setBlocked(BO, true)).rejects.toThrow('That person is no longer in one of your groups.');
    fakeClient({}, async () => ({ data: null, error: { code: 'PGRST202', message: 'no such function' } }));
    await expect(setBlocked(BO, true)).rejects.toThrow(NO_BLOCKING);
    fakeClient({}, async () => {
      throw new Error('offline');
    });
    await expect(setBlocked(BO, true)).rejects.toThrow('Could not save that. Try again.');
  });
});

describe('blockedPeople', () => {
  it('shows someone still in one of your groups as they are now', () => {
    expect(blockedPeople([{ blocked_id: 'bo', name: 'Bo' }], [{ id: 'bo', name: 'Robert', color: '#123456', photo_url: 'https://example.com/bo.jpg' }])).toEqual([
      { id: 'bo', name: 'Robert', color: '#123456', photo: 'https://example.com/bo.jpg' },
    ]);
  });

  it('shows someone who is not by the name they had when they were blocked, with no picture', () => {
    expect(blockedPeople([{ blocked_id: 'bo', name: 'Bo' }], [])).toEqual([{ id: 'bo', name: 'Bo', color: null, photo: null }]);
  });

  it('keeps the order the blocks came in, whatever order the profiles did', () => {
    const people = blockedPeople(
      [
        { blocked_id: 'cy', name: 'Cy' },
        { blocked_id: 'bo', name: 'Bo' },
      ],
      [
        { id: 'bo', name: 'Bo', color: '#111111' },
        { id: 'cy', name: '  ', color: '#222222' },
      ],
    );
    expect(people.map((p) => p.name)).toEqual(['Cy', 'Bo']);
    expect(people.map((p) => p.color)).toEqual(['#222222', '#111111']);
  });
});

describe('fetchBlockedPeople', () => {
  it('reads this person\'s blocks, newest first, and whoever of them can still be seen', async () => {
    const { asked } = fakeClient({
      blocks: { data: [{ blocked_id: 'cy', name: 'Cy', created_at: '2026-12-09T10:00:00Z' }, { blocked_id: 'bo', name: 'Bo', created_at: '2026-12-01T10:00:00Z' }] },
      profiles: { data: [{ id: 'bo', name: 'Robert', color: '#123456', photo_url: null }] },
    });
    expect(await fetchBlockedPeople()).toEqual([
      { id: 'cy', name: 'Cy', color: null, photo: null },
      { id: 'bo', name: 'Robert', color: '#123456', photo: null },
    ]);
    expect(asked[0]).toEqual({ table: 'blocks', steps: [['select', 'blocked_id, name, created_at'], ['order', 'created_at', { ascending: false }], ['order', 'blocked_id']] });
    expect(asked[1]).toEqual({ table: 'profiles', steps: [['select', 'id, name, color, photo_url'], ['in', 'id', ['cy', 'bo']]] });
  });

  it('asks for no profiles when nobody is blocked', async () => {
    const { asked } = fakeClient({ blocks: { data: [] } });
    expect(await fetchBlockedPeople()).toEqual([]);
    expect(asked.map((call) => call.table)).toEqual(['blocks']);
  });

  it('still lists everyone when the profiles cannot be read', async () => {
    fakeClient({ blocks: { data: [{ blocked_id: 'bo', name: 'Bo' }] }, profiles: { error: { message: 'offline' } } });
    expect(await fetchBlockedPeople()).toEqual([{ id: 'bo', name: 'Bo', color: null, photo: null }]);
  });

  it('is null when blocking is not set up in the database', async () => {
    fakeClient({ blocks: { error: { code: '42P01', message: 'relation "blocks" does not exist' } } });
    expect(await fetchBlockedPeople()).toBeNull();
    fakeClient({ blocks: { error: { code: 'PGRST205', message: "Could not find the table 'public.blocks' in the schema cache" } } });
    expect(await fetchBlockedPeople()).toBeNull();
  });

  it('fails in plain words when the list cannot be read for another reason', async () => {
    fakeClient({ blocks: { error: { code: '08006', message: 'connection failure' } } });
    await expect(fetchBlockedPeople()).rejects.toThrow('Could not load the people you have blocked.');
  });
});
