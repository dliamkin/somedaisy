import { NO_COVERS, type Cover } from '../covers';
import {
  addIdea,
  deleteIdea,
  everyoneIn,
  fetchDone,
  fetchGroup,
  fetchGroups,
  findIdea,
  LIST_HAS_IDEAS,
  LIST_HAS_OPTIONS,
  LIST_HAS_POLL,
  saveCover,
  leaveGroup,
  markChanged,
  openList,
  takeListToOpen,
  keepsChecklists,
  keepsListOptions,
  keepsPlaces,
  listsByName,
  NO_BOARD_KINDS,
  NO_BOARDS,
  NO_CHECKLISTS,
  NO_LIST_OPTIONS,
  NO_LIST_PLACES,
  NO_RANGES,
  fetchCheckIns,
  nameWinner,
  removeCheckIn,
  saveCheckIn,
  markDone,
  newlyAllIn,
  ownerOf,
  planIdea,
  previewGroup,
  joinGroup,
  INVITE_NOT_VALID,
  removeList,
  removeMember,
  renameList,
  setIdeaChecked,
  setListLook,
  setListOptions,
  addList,
  resetInviteCode,
  restoreIdea,
  setReaction,
  takeChanged,
  onLateChange,
  lateChange,
  updateGroup,
  updateIdea,
  type Member,
  type Reaction,
} from '../data';
import { CHECKLIST, NAME_ONLY } from '../list-options';
import { NO_PLACES } from '../places';
import { db } from '../supabase';

jest.mock('../supabase', () => ({ db: jest.fn() }));

type Result = { data?: unknown; error?: { message: string } | null; count?: number };
type Call = { table: string; steps: [method: string, ...args: unknown[]][] };

/**
 * A stand-in for the Supabase client. Every query on a table resolves to the next result queued
 * for that table (or to empty data), and each query's chain of calls is recorded in `calls`.
 */
function fakeClient(results: Record<string, Result[]> = {}) {
  const calls: Call[] = [];
  const next = (key: string): Result => ({ data: null, error: null, ...(results[key]?.shift() ?? {}) });
  const query = (table: string) => {
    const call: Call = { table, steps: [] };
    calls.push(call);
    const builder: Record<string, unknown> = {};
    for (const method of ['select', 'insert', 'update', 'upsert', 'delete', 'eq', 'is', 'not', 'match', 'order', 'limit', 'range', 'single', 'maybeSingle']) {
      builder[method] = (...args: unknown[]) => {
        call.steps.push([method, ...args]);
        return builder;
      };
    }
    builder.then = (resolve: (r: Result) => unknown, reject: (e: unknown) => unknown) =>
      Promise.resolve(next(table)).then(resolve, reject);
    return builder;
  };
  const client = {
    from: jest.fn(query),
    rpc: jest.fn((name: string, _args?: unknown) => Promise.resolve(next(`rpc:${name}`))),
  };
  jest.mocked(db).mockReturnValue(client as never);
  return { client, calls };
}

/** The recorded queries on one table, each reduced to the methods it called, e.g. ['delete', 'match']. */
const stepsFor = (calls: Call[], table: string) => calls.filter((c) => c.table === table).map((c) => c.steps);
const argsOf = (steps: Call['steps'], method: string) => steps.find(([m]) => m === method)?.slice(1);

const member = (id: string): Member => ({ user_id: id, name: id, color: '#fff', photo: null });
const react = (idea: string, user: string, emoji: string): Reaction => ({ idea_id: idea, user_id: user, emoji });

describe('everyoneIn', () => {
  const members = [member('ann'), member('bo')];

  it('is true when every member gave the idea a thumbs up', () => {
    expect(everyoneIn('i1', members, [react('i1', 'ann', '👍'), react('i1', 'bo', '👍')])).toBe(true);
  });

  it('is false while one member has not given a thumbs up', () => {
    expect(everyoneIn('i1', members, [react('i1', 'ann', '👍')])).toBe(false);
  });

  it('does not count other emoji or thumbs on other ideas', () => {
    expect(everyoneIn('i1', members, [react('i1', 'ann', '👍'), react('i1', 'bo', '🎉')])).toBe(false);
    expect(everyoneIn('i1', members, [react('i1', 'ann', '👍'), react('i2', 'bo', '👍')])).toBe(false);
  });

  it('is never true for a group of one', () => {
    expect(everyoneIn('i1', [member('ann')], [react('i1', 'ann', '👍')])).toBe(false);
  });
});

describe('onLateChange / lateChange', () => {
  it('tells the open group page at once, and only that group', () => {
    const heard = jest.fn();
    const stop = onLateChange('late1', heard);
    lateChange('late2');
    expect(heard).not.toHaveBeenCalled();
    lateChange('late1');
    expect(heard).toHaveBeenCalledTimes(1);
    expect(takeChanged('late1')).toBe(false);
    stop();
    expect(takeChanged('late2')).toBe(true);
  });

  it('leaves a mark for later when the group page is not open', () => {
    const heard = jest.fn();
    onLateChange('late3', heard)();
    lateChange('late3');
    expect(heard).not.toHaveBeenCalled();
    expect(takeChanged('late3')).toBe(true);
  });
});

describe('openList / takeListToOpen', () => {
  it('hands over the list to show once, to the group it was left for', () => {
    openList('open1', { id: 'l7' });
    expect(takeListToOpen('open2')).toBeNull();
    expect(takeListToOpen('open1')).toEqual({ id: 'l7' });
    expect(takeListToOpen('open1')).toBeNull();
  });

  it('can ask for "Newest", and for a list that was just made by its name', () => {
    openList('open3', { id: null });
    expect(takeListToOpen('open3')).toEqual({ id: null });
    openList('open3', { name: 'Band names' });
    expect(takeListToOpen('open3')).toEqual({ name: 'Band names' });
  });

  it('keeps only the last word left', () => {
    openList('open4', { id: 'l1' });
    openList('open4', { id: 'l2' });
    expect(takeListToOpen('open4')).toEqual({ id: 'l2' });
  });
});

describe('markChanged / takeChanged', () => {
  it('reports a marked group once, then clears it', () => {
    markChanged('g1');
    expect(takeChanged('g1')).toBe(true);
    expect(takeChanged('g1')).toBe(false);
  });

  it('keeps groups separate', () => {
    markChanged('g2');
    expect(takeChanged('g3')).toBe(false);
    expect(takeChanged('g2')).toBe(true);
  });
});

describe('setReaction', () => {
  it('removes the thumbs down before saving a thumbs up', async () => {
    const { calls } = fakeClient();
    await setReaction('g1', 'i1', 'ann', '👍', true);
    const [remove, save] = stepsFor(calls, 'reactions');
    expect(argsOf(remove, 'match')).toEqual([{ idea_id: 'i1', user_id: 'ann', emoji: '👎' }]);
    expect(argsOf(save, 'upsert')?.[0]).toEqual({ idea_id: 'i1', group_id: 'g1', user_id: 'ann', emoji: '👍' });
  });

  it('leaves an existing reaction alone instead of overwriting it, which the database would refuse', async () => {
    const { calls } = fakeClient();
    await setReaction('g1', 'i1', 'ann', '🎉', true);
    expect(argsOf(stepsFor(calls, 'reactions')[0], 'upsert')?.[1]).toEqual({ onConflict: 'idea_id,user_id,emoji', ignoreDuplicates: true });
  });

  it('removes the thumbs up before saving a thumbs down', async () => {
    const { calls } = fakeClient();
    await setReaction('g1', 'i1', 'ann', '👎', true);
    const [remove] = stepsFor(calls, 'reactions');
    expect(argsOf(remove, 'match')).toEqual([{ idea_id: 'i1', user_id: 'ann', emoji: '👍' }]);
  });

  it('saves other emoji without removing anything', async () => {
    const { calls } = fakeClient();
    await setReaction('g1', 'i1', 'ann', '🎉', true);
    const queries = stepsFor(calls, 'reactions');
    expect(queries).toHaveLength(1);
    expect(argsOf(queries[0], 'upsert')?.[0]).toMatchObject({ emoji: '🎉' });
  });

  it('only deletes that one reaction when turning it off', async () => {
    const { calls } = fakeClient();
    await setReaction('g1', 'i1', 'ann', '👍', false);
    const queries = stepsFor(calls, 'reactions');
    expect(queries).toHaveLength(1);
    expect(queries[0].map(([m]) => m)).toEqual(['delete', 'match']);
    expect(argsOf(queries[0], 'match')).toEqual([{ idea_id: 'i1', user_id: 'ann', emoji: '👍' }]);
  });

  it('throws the database error and does not save when the removal fails', async () => {
    const { calls } = fakeClient({ reactions: [{ error: { message: 'no access' } }] });
    await expect(setReaction('g1', 'i1', 'ann', '👍', true)).rejects.toThrow('no access');
    expect(stepsFor(calls, 'reactions')).toHaveLength(1);
  });
});

describe('addIdea', () => {
  const input = { groupId: 'g1', listId: 'l1', title: 'Picnic', userId: 'ann' };

  it('stores an empty link and note as null', async () => {
    const { calls } = fakeClient({ ideas: [{ data: { id: 'i1' } }] });
    await addIdea({ ...input, link: '', thumbsUp: false });
    const [insert] = stepsFor(calls, 'ideas');
    expect(argsOf(insert, 'insert')).toEqual([
      { group_id: 'g1', list_id: 'l1', title: 'Picnic', link: null, note: null, added_by: 'ann' },
    ]);
    expect(stepsFor(calls, 'reactions')).toHaveLength(0);
  });

  it("gives back the new idea's id", async () => {
    fakeClient({ ideas: [{ data: { id: 'i1' } }] });
    expect(await addIdea({ ...input, thumbsUp: false })).toBe('i1');
  });

  it("adds the author's thumbs up to the new idea when asked", async () => {
    const { calls } = fakeClient({ ideas: [{ data: { id: 'i1' } }] });
    await addIdea({ ...input, link: 'https://example.com', note: 'Bring snacks', thumbsUp: true });
    expect(argsOf(stepsFor(calls, 'ideas')[0], 'insert')?.[0]).toMatchObject({
      link: 'https://example.com',
      note: 'Bring snacks',
    });
    expect(argsOf(stepsFor(calls, 'reactions')[0], 'insert')).toEqual([
      { idea_id: 'i1', group_id: 'g1', user_id: 'ann', emoji: '👍' },
    ]);
  });

  it('throws and adds no thumbs up when the idea cannot be saved', async () => {
    const { calls } = fakeClient({ ideas: [{ error: { message: 'title too long' } }] });
    await expect(addIdea({ ...input, thumbsUp: true })).rejects.toThrow('title too long');
    expect(stepsFor(calls, 'reactions')).toHaveLength(0);
  });

  it('saves where its own picture is kept, and says nothing of a picture when there is none', async () => {
    const { calls } = fakeClient({ ideas: [{ data: { id: 'i1' } }, { data: { id: 'i2' } }] });
    await addIdea({ ...input, thumbsUp: false, picture: 'g1/p1.jpg' });
    await addIdea({ ...input, thumbsUp: false, picture: null });
    const [withPicture, without] = stepsFor(calls, 'ideas');
    expect(argsOf(withPicture, 'insert')?.[0]).toMatchObject({ title: 'Picnic', picture: 'g1/p1.jpg' });
    expect(argsOf(without, 'insert')?.[0]).not.toHaveProperty('picture');
  });

  it('saves a photo found by search, and says nothing of one when there is none', async () => {
    const photo = { url: 'https://images.unsplash.com/photo-1', credit: 'Photo by Ann on Unsplash', creditUrl: 'https://unsplash.com/@ann' };
    const { calls } = fakeClient({ ideas: [{ data: { id: 'i1' } }, { data: { id: 'i2' } }] });
    await addIdea({ ...input, thumbsUp: false, photo });
    await addIdea({ ...input, thumbsUp: false, photo: null });
    const [withPhoto, without] = stepsFor(calls, 'ideas');
    expect(argsOf(withPhoto, 'insert')?.[0]).toMatchObject({ title: 'Picnic', photo });
    expect(argsOf(without, 'insert')?.[0]).not.toHaveProperty('photo');
  });

  it('never drops a found photo quietly: without update 022 the idea is not added, and the person is told why', async () => {
    const photo = { url: 'https://images.unsplash.com/photo-1', credit: 'Photo by Ann on Unsplash', creditUrl: 'https://unsplash.com/@ann' };
    const { calls } = fakeClient({ ideas: [{ error: { message: 'no photo column', code: 'PGRST204' } as never }] });
    await expect(addIdea({ ...input, thumbsUp: true, photo })).rejects.toThrow('update 022');
    expect(stepsFor(calls, 'reactions')).toHaveLength(0);
  });

  it('never drops a picture quietly: without update 017 the idea is not added, and the person is told why', async () => {
    const missing = { error: { message: 'no picture column', code: 'PGRST204' } as never };
    const { calls } = fakeClient({ ideas: [missing] });
    await expect(addIdea({ ...input, thumbsUp: true, picture: 'g1/p1.jpg' })).rejects.toThrow('update 017');
    expect(stepsFor(calls, 'ideas')).toHaveLength(1);
    expect(stepsFor(calls, 'reactions')).toHaveLength(0);
  });
});

describe('planIdea', () => {
  it('saves the date on that one idea', async () => {
    const { calls } = fakeClient();
    const when = new Date(2026, 10, 21, 19, 0);
    await planIdea('i1', when);
    const [update] = stepsFor(calls, 'ideas');
    expect(argsOf(update, 'update')).toEqual([{ planned_for: when.toISOString(), planned_until: null }]);
    expect(argsOf(update, 'eq')).toEqual(['id', 'i1']);
  });

  it('clears the date when given null', async () => {
    const { calls } = fakeClient();
    await planIdea('i1', null);
    expect(argsOf(stepsFor(calls, 'ideas')[0], 'update')).toEqual([{ planned_for: null, planned_until: null }]);
  });

  it('throws the database error', async () => {
    fakeClient({ ideas: [{ error: { message: 'not a member' } }] });
    await expect(planIdea('i1', null)).rejects.toThrow('not a member');
  });

  const start = new Date(2026, 11, 4, 19, 0);
  const last = new Date(2026, 11, 10, 19, 0);
  const missing = { error: { message: 'no such column', code: 'PGRST204' } as never };
  const updates = (calls: Call[]) => stepsFor(calls, 'ideas').map((steps) => argsOf(steps, 'update'));

  it('saves a last day for a plan that lasts more than one', async () => {
    const { calls } = fakeClient();
    await planIdea('i1', start, { until: last });
    expect(updates(calls)).toEqual([[{ planned_for: start.toISOString(), planned_until: last.toISOString() }]]);
  });

  it('saves what the plan asks each day, and leaves that alone when it is not said', async () => {
    const { calls } = fakeClient();
    await planIdea('i1', start, { until: last, daily: 'score' });
    await planIdea('i1', start, { until: last, daily: null });
    await planIdea('i1', start, { until: last });
    expect(updates(calls)).toEqual([
      [{ planned_for: start.toISOString(), planned_until: last.toISOString(), daily: 'score' }],
      [{ planned_for: start.toISOString(), planned_until: last.toISOString(), daily: null }],
      [{ planned_for: start.toISOString(), planned_until: last.toISOString() }],
    ]);
  });

  it('asks for nothing each day once the plan is one moment, or has no date', async () => {
    const { calls } = fakeClient();
    await planIdea('i1', start, { daily: 'tick' });
    await planIdea('i1', null, { until: last, daily: 'tick' });
    expect(updates(calls)).toEqual([[{ planned_for: start.toISOString(), planned_until: null, daily: null }], [{ planned_for: null, planned_until: null, daily: null }]]);
  });

  it('saves a plan of one moment as it always was, on a database without the newer updates', async () => {
    // Without update 034 there is no last day to clear.
    const older = fakeClient({ ideas: [missing] });
    await planIdea('i1', start);
    expect(updates(older.calls)).toEqual([[{ planned_for: start.toISOString(), planned_until: null }], [{ planned_for: start.toISOString() }]]);
    // With 034 and without 035 there is nothing asked each day to clear.
    const newer = fakeClient({ ideas: [missing] });
    await planIdea('i1', start, { daily: null });
    expect(updates(newer.calls)).toEqual([[{ planned_for: start.toISOString(), planned_until: null, daily: null }], [{ planned_for: start.toISOString(), planned_until: null }]]);
    // With neither, it takes both steps down.
    const oldest = fakeClient({ ideas: [missing, missing] });
    await planIdea('i1', null, { daily: null });
    expect(updates(oldest.calls)).toHaveLength(3);
    expect(updates(oldest.calls)[2]).toEqual([{ planned_for: null }]);
  });

  it('never saves a plan as something less: without update 034 a last day is refused', async () => {
    const { calls } = fakeClient({ ideas: [missing] });
    await expect(planIdea('i1', start, { until: last })).rejects.toThrow(NO_RANGES);
    expect(updates(calls)).toHaveLength(1);
    // Asked with nothing each day, it tries once more without that, and is still refused.
    const twice = fakeClient({ ideas: [missing, missing] });
    await expect(planIdea('i1', start, { until: last, daily: null })).rejects.toThrow(NO_RANGES);
    expect(updates(twice.calls)).toHaveLength(2);
  });

  it('saves the newer kinds of board, with the most tries only for the kind that has it', async () => {
    const { calls } = fakeClient();
    await planIdea('i1', start, { until: last, daily: 'low', tries: 6 });
    await planIdea('i1', start, { until: last, daily: 'tries', tries: 8 });
    await planIdea('i1', start, { until: last, daily: 'score', tries: 8 });
    expect(updates(calls)).toEqual([
      [{ planned_for: start.toISOString(), planned_until: last.toISOString(), daily: 'low' }],
      [{ planned_for: start.toISOString(), planned_until: last.toISOString(), daily: 'tries', daily_max: 8 }],
      [{ planned_for: start.toISOString(), planned_until: last.toISOString(), daily: 'score' }],
    ]);
  });

  it('without update 037 the newer kinds are refused, with nothing saved, and the older two are not', async () => {
    // The database turns away a kind it does not know.
    const low = fakeClient({ ideas: [{ error: { message: 'violates check constraint "ideas_daily_kind"', code: '23514' } as never }] });
    await expect(planIdea('i1', start, { until: last, daily: 'low' })).rejects.toThrow(NO_BOARD_KINDS);
    expect(updates(low.calls)).toHaveLength(1);
    // Or has nowhere to keep the most tries.
    const tries = fakeClient({ ideas: [missing] });
    await expect(planIdea('i1', start, { until: last, daily: 'tries', tries: 6 })).rejects.toThrow(NO_BOARD_KINDS);
    expect(updates(tries.calls)).toHaveLength(1);
    // A kind it has always known is saved as before.
    const { calls } = fakeClient();
    await planIdea('i1', start, { until: last, daily: 'tick', tries: 6 });
    expect(updates(calls)).toEqual([[{ planned_for: start.toISOString(), planned_until: last.toISOString(), daily: 'tick' }]]);
  });

  it('and without update 035 a daily board is refused, with nothing saved', async () => {
    const { calls } = fakeClient({ ideas: [missing] });
    await expect(planIdea('i1', start, { until: last, daily: 'score' })).rejects.toThrow(NO_BOARDS);
    expect(updates(calls)).toHaveLength(1);
  });
});

describe('a daily board', () => {
  it('saves an entry through the database, with the day it is for and today', async () => {
    const { client } = fakeClient();
    await saveCheckIn('i1', '2026-12-05', '2026-12-06', 305, '  New record!  ');
    await saveCheckIn('i1', '2026-12-06', '2026-12-06', null);
    expect(client.rpc.mock.calls).toEqual([
      ['save_check_in', { p_idea: 'i1', p_day: '2026-12-05', p_today: '2026-12-06', p_score: 305, p_note: 'New record!' }],
      ['save_check_in', { p_idea: 'i1', p_day: '2026-12-06', p_today: '2026-12-06', p_score: null, p_note: null }],
    ]);
  });

  it('says a miss only when it is one, so every other entry is saved the same on an older database', async () => {
    const { client } = fakeClient();
    await saveCheckIn('i1', '2026-12-05', '2026-12-05', 3, null, false);
    await saveCheckIn('i1', '2026-12-05', '2026-12-05', 4, null, true);
    expect(client.rpc.mock.calls).toEqual([
      ['save_check_in', { p_idea: 'i1', p_day: '2026-12-05', p_today: '2026-12-05', p_score: 3, p_note: null }],
      // A miss has no number, whatever was passed with it.
      ['save_check_in', { p_idea: 'i1', p_day: '2026-12-05', p_today: '2026-12-05', p_score: null, p_note: null, p_missed: true }],
    ]);
    // Without update 037 the database has no way to take a miss, and says which update is missing.
    fakeClient({ 'rpc:save_check_in': [{ error: { message: 'no function', code: 'PGRST202' } as never }] });
    await expect(saveCheckIn('i1', '2026-12-05', '2026-12-05', null, null, true)).rejects.toThrow(NO_BOARD_KINDS);
  });

  it('takes an entry back', async () => {
    const { client } = fakeClient();
    await removeCheckIn('i1', '2026-12-05');
    expect(client.rpc.mock.calls).toEqual([['remove_check_in', { p_idea: 'i1', p_day: '2026-12-05' }]]);
  });

  it('says which update is missing, and passes on what the database refuses', async () => {
    fakeClient({ 'rpc:save_check_in': [{ error: { message: 'no function', code: 'PGRST202' } as never }], 'rpc:remove_check_in': [{ error: { message: 'no function', code: 'PGRST202' } as never }] });
    await expect(saveCheckIn('i1', '2026-12-05', '2026-12-05', 1)).rejects.toThrow(NO_BOARDS);
    await expect(removeCheckIn('i1', '2026-12-05')).rejects.toThrow(NO_BOARDS);
    fakeClient({ 'rpc:save_check_in': [{ error: { message: 'That board is closed' } }] });
    await expect(saveCheckIn('i1', '2026-12-05', '2026-12-05', 1)).rejects.toThrow('That board is closed');
  });

  it("reads one idea's entries, with scores as numbers and days as days", async () => {
    const { calls } = fakeClient({
      check_ins: [
        {
          data: [
            { idea_id: 'i1', user_id: 'ann', day: '2026-12-05', score: '305.5', note: null, logged_on: '2026-12-06', edited_at: null },
            { idea_id: 'i1', user_id: 'bo', day: '2026-12-05', score: null, note: 'Done', logged_on: '2026-12-05', edited_at: null },
          ],
        },
      ],
    });
    expect(await fetchCheckIns('i1')).toEqual([
      { idea_id: 'i1', user_id: 'ann', day: '2026-12-05', score: 305.5, missed: false, note: null, logged_on: '2026-12-06', edited_at: null },
      { idea_id: 'i1', user_id: 'bo', day: '2026-12-05', score: null, missed: false, note: 'Done', logged_on: '2026-12-05', edited_at: null },
    ]);
    expect(argsOf(stepsFor(calls, 'check_ins')[0], 'eq')).toEqual(['idea_id', 'i1']);
  });

  it('names the winner, or takes the name off, saying only who', async () => {
    const { calls } = fakeClient();
    await nameWinner('i1', 'bo');
    await nameWinner('i1', null);
    expect(stepsFor(calls, 'ideas').map((steps) => [argsOf(steps, 'update'), argsOf(steps, 'eq')])).toEqual([
      [[{ winner: 'bo' }], ['id', 'i1']],
      [[{ winner: null }], ['id', 'i1']],
    ]);
    fakeClient({ ideas: [{ error: { message: 'no winner column', code: 'PGRST204' } as never }] });
    await expect(nameWinner('i1', 'bo')).rejects.toThrow(NO_BOARDS);
  });
});

describe('ownerOf', () => {
  const members = [member('bo'), member('ann'), member('cy')];

  it('is the person who started the group, while they are in it', () => {
    expect(ownerOf('ann', members)).toBe('ann');
  });

  it('is whoever joined first once the starter has gone', () => {
    expect(ownerOf('zed', members)).toBe('bo');
    expect(ownerOf(null, members)).toBe('bo');
    expect(ownerOf(undefined, members)).toBe('bo');
  });

  it('is nobody in a group with no members', () => {
    expect(ownerOf('ann', [])).toBeNull();
  });
});

describe('group settings', () => {
  it('renames a group and changes its cover, and nothing else', async () => {
    const { calls } = fakeClient();
    await updateGroup('g1', { name: 'Best friends', cover: 'mint' });
    const [update] = stepsFor(calls, 'groups');
    expect(argsOf(update, 'update')).toEqual([{ name: 'Best friends', cover: 'mint' }]);
    expect(argsOf(update, 'eq')).toEqual(['id', 'g1']);
  });
});

describe('saveCover', () => {
  const grape: Cover = { kind: 'look', background: '#4B2A8C', shape1: '#6D2FC4', shape2: '#B8339A', pattern: true };
  const missing = { error: { code: 'PGRST204', message: "Could not find the 'cover_style' column" } };

  it('saves a classic colour as its word, with the details emptied', async () => {
    const { calls } = fakeClient();
    await saveCover('g1', { kind: 'classic', background: '#CDEFE0', pattern: true });
    const [update] = stepsFor(calls, 'groups');
    expect(argsOf(update, 'update')).toEqual([{ cover: 'mint', cover_style: null }]);
    expect(argsOf(update, 'eq')).toEqual(['id', 'g1']);
  });

  it('saves a look in the details, and leaves the word alone', async () => {
    const { calls } = fakeClient();
    await saveCover('g1', grape);
    expect(argsOf(stepsFor(calls, 'groups')[0], 'update')).toEqual([{ cover_style: grape }]);
  });

  it('still saves a classic colour on a database without update 018', async () => {
    const { calls } = fakeClient({ groups: [missing] });
    await saveCover('g1', { kind: 'classic', background: '#CDEFE0', pattern: true });
    const [, second] = stepsFor(calls, 'groups');
    expect(argsOf(second, 'update')).toEqual([{ cover: 'mint' }]);
  });

  it('says which update is missing when anything newer cannot be saved', async () => {
    fakeClient({ groups: [missing] });
    await expect(saveCover('g1', grape)).rejects.toThrow(NO_COVERS);
    fakeClient({ groups: [missing] });
    await expect(saveCover('g1', { kind: 'classic', background: '#CDEFE0', pattern: false })).rejects.toThrow(NO_COVERS);
  });

  it('passes on any other failure', async () => {
    fakeClient({ groups: [{ error: { message: 'not allowed' } }] });
    await expect(saveCover('g1', grape)).rejects.toThrow('not allowed');
  });

  it('adds a list, with an icon and colour only when some were chosen', async () => {
    const { calls } = fakeClient();
    await addList('g1', 'Camping', 3);
    await addList('g1', 'Films', 4, { icon: null, color: null });
    await addList('g1', 'Beach', 5, { icon: 'wave', color: null });
    expect(stepsFor(calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([
      [{ group_id: 'g1', name: 'Camping', position: 3 }],
      [{ group_id: 'g1', name: 'Films', position: 4 }],
      [{ group_id: 'g1', name: 'Beach', position: 5, icon: 'wave', color: null }],
    ]);
  });

  it('still adds the list when the database cannot keep icons and colours yet', async () => {
    const { calls } = fakeClient({ lists: [{ error: { message: 'no icon column', code: 'PGRST204' } as never }] });
    await addList('g1', 'Beach', 5, { icon: 'wave', color: '#2F7BE8' });
    expect(stepsFor(calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([
      [{ group_id: 'g1', name: 'Beach', position: 5, icon: 'wave', color: '#2F7BE8' }],
      [{ group_id: 'g1', name: 'Beach', position: 5 }],
    ]);
  });

  it('never drops what the list asks for: without update 015 the list is not made', async () => {
    // "Not a checklist" is never sent, so this kind is made the same with or without update 033.
    const nameOnly = { dates: false, links: false, notes: false };
    const first = fakeClient();
    await addList('g1', 'Band names', 3, undefined, NAME_ONLY);
    expect(stepsFor(first.calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([[{ group_id: 'g1', name: 'Band names', position: 3, ...nameOnly }]]);

    const missing = { error: { message: 'no dates column', code: 'PGRST204' } as never };
    const { calls } = fakeClient({ lists: [missing] });
    await expect(addList('g1', 'Band names', 3, undefined, NAME_ONLY)).rejects.toThrow(NO_LIST_OPTIONS);
    // One try, and no second one without the choices.
    expect(stepsFor(calls, 'lists')).toHaveLength(1);
  });

  it('tries once more without the icon and colour, still with what the list asks for', async () => {
    const nameOnly = { dates: false, links: false, notes: false };
    const missing = { error: { message: 'no such column', code: 'PGRST204' } as never };
    // Update 015 is there and 012 is not: the list is made, without its look.
    const some = fakeClient({ lists: [missing] });
    await addList('g1', 'Band names', 3, { icon: 'mic', color: null }, NAME_ONLY);
    expect(stepsFor(some.calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([
      [{ group_id: 'g1', name: 'Band names', position: 3, icon: 'mic', color: null, ...nameOnly }],
      [{ group_id: 'g1', name: 'Band names', position: 3, ...nameOnly }],
    ]);
    // Neither is there: nothing is made.
    fakeClient({ lists: [missing, missing] });
    await expect(addList('g1', 'Band names', 3, { icon: 'mic', color: null }, NAME_ONLY)).rejects.toThrow(NO_LIST_OPTIONS);
  });

  it('makes a checklist, and without update 033 makes nothing and says which update is missing', async () => {
    const asChecklist = { dates: false, links: false, notes: false, checks: true };
    const first = fakeClient();
    await addList('g1', 'Packing', 3, undefined, CHECKLIST);
    expect(stepsFor(first.calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([[{ group_id: 'g1', name: 'Packing', position: 3, ...asChecklist }]]);

    const missing = { error: { message: 'no checks column', code: 'PGRST204' } as never };
    const { calls } = fakeClient({ lists: [missing] });
    await expect(addList('g1', 'Packing', 3, undefined, CHECKLIST)).rejects.toThrow(NO_CHECKLISTS);
    // It is never made as some other kind of list instead.
    expect(stepsFor(calls, 'lists')).toHaveLength(1);
    // With a look chosen there is the one more try without it, and still no list of another kind.
    const both = fakeClient({ lists: [missing, missing] });
    await expect(addList('g1', 'Packing', 3, { icon: 'tent', color: null }, CHECKLIST)).rejects.toThrow(NO_CHECKLISTS);
    expect(stepsFor(both.calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([
      [{ group_id: 'g1', name: 'Packing', position: 3, icon: 'tent', color: null, ...asChecklist }],
      [{ group_id: 'g1', name: 'Packing', position: 3, ...asChecklist }],
    ]);
  });

  it('saves what a list asks for, with whether it is a checklist', async () => {
    const { calls } = fakeClient();
    await setListOptions('l1', CHECKLIST);
    await setListOptions('l1', NAME_ONLY);
    expect(stepsFor(calls, 'lists').map((steps) => [argsOf(steps, 'update'), argsOf(steps, 'eq')])).toEqual([
      [[{ dates: false, links: false, notes: false, checks: true }], ['id', 'l1']],
      [[{ dates: false, links: false, notes: false, checks: false }], ['id', 'l1']],
    ]);
  });

  it('without update 033, still saves any kind but a checklist', async () => {
    const missing = { error: { message: 'no checks column', code: 'PGRST204' } as never };
    // Nothing is a checklist there, so the rest is saved as it always was.
    const other = fakeClient({ lists: [missing] });
    await setListOptions('l1', NAME_ONLY);
    expect(stepsFor(other.calls, 'lists').map((steps) => argsOf(steps, 'update'))).toEqual([
      [{ dates: false, links: false, notes: false, checks: false }],
      [{ dates: false, links: false, notes: false }],
    ]);
    // A checklist is never saved as some other kind.
    const { calls } = fakeClient({ lists: [missing] });
    await expect(setListOptions('l1', CHECKLIST)).rejects.toThrow(NO_CHECKLISTS);
    expect(stepsFor(calls, 'lists')).toHaveLength(1);
    // Without update 015 either, it is that one which is named.
    fakeClient({ lists: [missing, missing] });
    await expect(setListOptions('l1', NAME_ONLY)).rejects.toThrow(NO_LIST_OPTIONS);
  });

  it('passes on any other failure to save what a list asks for', async () => {
    fakeClient({ lists: [{ error: { message: 'not a member' } }] });
    await expect(setListOptions('l1', CHECKLIST)).rejects.toThrow('not a member');
  });

  it('tells whether the database keeps checklists', () => {
    expect(keepsChecklists([])).toBeNull();
    expect(keepsChecklists([{ id: 'l1', name: 'Films', position: 1, dates: true, links: true, notes: true }])).toBe(false);
    expect(keepsChecklists([{ id: 'l1', name: 'Films', position: 1, dates: true, checks: false, links: true, notes: true }])).toBe(true);
    expect(keepsChecklists([{ id: 'l1', name: 'Packing', position: 1, dates: false, checks: true, links: false, notes: false }])).toBe(true);
  });

  it('marks an idea as done on its list and takes the mark off, saying only that', async () => {
    const { calls } = fakeClient();
    await setIdeaChecked('i1', true);
    await setIdeaChecked('i1', false);
    const [mark, unmark] = stepsFor(calls, 'ideas');
    // The database writes who, and its own time over this one.
    expect(Object.keys((argsOf(mark, 'update') as [Record<string, unknown>])[0])).toEqual(['checked_at']);
    expect(typeof (argsOf(mark, 'update') as [{ checked_at: unknown }])[0].checked_at).toBe('string');
    expect(argsOf(mark, 'eq')).toEqual(['id', 'i1']);
    expect(argsOf(unmark, 'update')).toEqual([{ checked_at: null }]);
    expect(argsOf(unmark, 'eq')).toEqual(['id', 'i1']);
  });

  it('says which update is missing when a mark cannot be kept, and passes on any other failure', async () => {
    fakeClient({ ideas: [{ error: { message: 'no checked_at column', code: 'PGRST204' } as never }] });
    await expect(setIdeaChecked('i1', true)).rejects.toThrow(NO_CHECKLISTS);
    fakeClient({ ideas: [{ error: { message: 'not a member' } }] });
    await expect(setIdeaChecked('i1', true)).rejects.toThrow('not a member');
  });

  it('tells whether the database keeps what lists ask for', () => {
    expect(keepsListOptions([])).toBeNull();
    expect(keepsListOptions([{ id: 'l1', name: 'Films', position: 1 }])).toBe(false);
    expect(keepsListOptions([{ id: 'l1', name: 'Films', position: 1, dates: true, links: true, notes: true }])).toBe(true);
    expect(keepsListOptions([{ id: 'l1', name: 'Band names', position: 1, dates: false, links: false, notes: false }])).toBe(true);
  });

  it('puts lists in order of name', () => {
    const names = (list: { name: string }[]) => list.map((l) => l.name);
    const lists = [{ name: 'Places' }, { name: 'food' }, { name: 'Movies' }, { name: 'List 10' }, { name: 'List 2' }];
    expect(names(listsByName(lists))).toEqual(['food', 'List 2', 'List 10', 'Movies', 'Places']);
    // The lists handed in are left in their own order.
    expect(names(lists)[0]).toBe('Places');
  });

  it('fails to add a list for any other reason', async () => {
    fakeClient({ lists: [{ error: { message: 'not a member' } }] });
    await expect(addList('g1', 'Beach', 5, { icon: 'wave', color: null })).rejects.toThrow('not a member');
  });

  it('saves a list\'s icon and colour, and says so plainly when the database is not ready', async () => {
    const { calls } = fakeClient();
    await setListLook('l1', { icon: 'tent', color: '#1FA98A' });
    const [update] = stepsFor(calls, 'lists');
    expect(argsOf(update, 'update')).toEqual([{ icon: 'tent', color: '#1FA98A' }]);
    expect(argsOf(update, 'eq')).toEqual(['id', 'l1']);
    fakeClient({ lists: [{ error: { message: 'no icon column', code: '42703' } as never }] });
    await expect(setListLook('l1', { icon: 'tent', color: null })).rejects.toThrow('not available yet');
  });

  it('renames a list', async () => {
    const { calls } = fakeClient();
    await renameList('l1', 'Dinners');
    const [update] = stepsFor(calls, 'lists');
    expect(argsOf(update, 'update')).toEqual([{ name: 'Dinners' }]);
    expect(argsOf(update, 'eq')).toEqual(['id', 'l1']);
  });

  it('removes a list with nothing on it', async () => {
    const { calls } = fakeClient({ ideas: [{ data: [] }] });
    await removeList('l1');
    expect(argsOf(stepsFor(calls, 'ideas')[0], 'eq')).toEqual(['list_id', 'l1']);
    const [query] = stepsFor(calls, 'lists');
    expect(query.map(([method]) => method)).toEqual(['delete', 'eq']);
    expect(argsOf(query, 'eq')).toEqual(['id', 'l1']);
  });

  it('refuses to remove a list that has ideas, done ones included', async () => {
    const { calls } = fakeClient({ ideas: [{ data: [{ id: 'i1' }] }, { data: [{ id: 'i1' }] }] });
    await expect(removeList('l1')).rejects.toThrow(LIST_HAS_IDEAS);
    // The check must not look only at ideas that are still to do.
    expect(stepsFor(calls, 'ideas')[0].some(([method]) => method === 'is')).toBe(false);
    expect(stepsFor(calls, 'lists')).toEqual([]);
  });

  it('says a poll is why, when the only ideas on the list are ones a poll holds', async () => {
    // The first look finds an idea on the list. The second, for one no poll holds, finds none.
    const { calls } = fakeClient({ ideas: [{ data: [{ id: 'i1' }] }, { data: [] }] });
    await expect(removeList('l1')).rejects.toThrow(LIST_HAS_OPTIONS);
    expect(stepsFor(calls, 'ideas')[1]).toEqual([
      ['select', 'id'],
      ['eq', 'list_id', 'l1'],
      ['is', 'poll_id', null],
      ['limit', 1],
    ]);
    expect(stepsFor(calls, 'lists')).toEqual([]);
  });

  it('keeps the old words on a database without polls, where no idea can be held', async () => {
    fakeClient({ ideas: [{ data: [{ id: 'i1' }] }, { error: { message: 'column ideas.poll_id does not exist' } }] });
    await expect(removeList('l1')).rejects.toThrow(LIST_HAS_IDEAS);
  });

  it('refuses to remove the list an open poll puts its winner on', async () => {
    const { calls } = fakeClient({ ideas: [{ data: [] }], polls: [{ data: [{ id: 'p1' }] }] });
    await expect(removeList('l1')).rejects.toThrow(LIST_HAS_POLL);
    expect(stepsFor(calls, 'polls')[0]).toEqual([
      ['select', 'id'],
      ['eq', 'list_id', 'l1'],
      ['is', 'closed_at', null],
      ['limit', 1],
    ]);
    expect(stepsFor(calls, 'lists')).toEqual([]);
  });

  it('still removes an empty list on a database without polls', async () => {
    const { calls } = fakeClient({ ideas: [{ data: [] }], polls: [{ error: { message: 'relation "polls" does not exist' } }] });
    await removeList('l1');
    expect(stepsFor(calls, 'lists')).toHaveLength(1);
  });

  it('leaves, removes a member and replaces the invite link through the database', async () => {
    const { client } = fakeClient({ 'rpc:reset_invite_code': [{ data: 'newcode123' }] });
    await leaveGroup('g1');
    await removeMember('g1', 'bo');
    expect(await resetInviteCode('g1')).toBe('newcode123');
    expect(client.rpc.mock.calls).toEqual([
      ['leave_group', { p_group: 'g1' }],
      ['remove_member', { p_group: 'g1', p_user: 'bo' }],
      ['reset_invite_code', { p_group: 'g1' }],
    ]);
  });

  it('passes on the database\'s refusal', async () => {
    fakeClient({ 'rpc:remove_member': [{ error: { message: "Only the group's owner can remove someone" } }] });
    await expect(removeMember('g1', 'bo')).rejects.toThrow("Only the group's owner");
  });

  it('says so plainly when the database has not been updated yet', async () => {
    fakeClient({ 'rpc:leave_group': [{ error: { message: 'Could not find the function public.leave_group', code: 'PGRST202' } as never }] });
    await expect(leaveGroup('g1')).rejects.toThrow('not available yet');
  });
});

describe('newlyAllIn', () => {
  const idea = (id: string) => ({ id, list_id: 'l1', title: id, link: null, note: null, added_by: 'a', planned_for: null, created_at: '2026-11-01T10:00:00.000Z' });
  const members = [member('a'), member('b')];
  const ideas = [idea('i1'), idea('i2')];
  const bothIn = (id: string) => [react(id, 'a', '👍'), react(id, 'b', '👍')];

  it('finds the idea everyone has just come in on', () => {
    expect(newlyAllIn({ ideas, members, reactions: bothIn('i2') }, new Set(['i1', 'i2']))?.id).toBe('i2');
  });

  it('ignores ideas everyone was already in on', () => {
    expect(newlyAllIn({ ideas, members, reactions: bothIn('i2') }, new Set(['i1']))).toBeNull();
    expect(newlyAllIn({ ideas, members, reactions: [...bothIn('i1'), ...bothIn('i2')] }, new Set(['i2']))?.id).toBe('i2');
  });

  it('finds nothing while someone has yet to say yes', () => {
    expect(newlyAllIn({ ideas, members, reactions: [react('i1', 'a', '👍'), react('i1', 'b', '👎')] }, new Set(['i1', 'i2']))).toBeNull();
  });

  it('ignores an idea that arrives already agreed on, such as one brought back to do again', () => {
    expect(newlyAllIn({ ideas, members, reactions: bothIn('i2') }, new Set(['i1']))).toBeNull();
    expect(newlyAllIn({ ideas, members, reactions: bothIn('i2') }, new Set())).toBeNull();
  });

  it('celebrates nothing on the first look', () => {
    expect(newlyAllIn({ ideas, members, reactions: bothIn('i1') }, null)).toBeNull();
  });
});

describe('updateIdea', () => {
  it('changes the words and list of that one idea, and nothing else about it', async () => {
    const { calls } = fakeClient();
    await updateIdea('i1', { title: 'Tacos', link: 'https://example.com', note: 'Yum', listId: 'l2' });
    const [update] = stepsFor(calls, 'ideas');
    expect(argsOf(update, 'update')).toEqual([{ title: 'Tacos', link: 'https://example.com', note: 'Yum', list_id: 'l2' }]);
    expect(argsOf(update, 'eq')).toEqual(['id', 'i1']);
  });

  it('saves an emptied link or note as none', async () => {
    const { calls } = fakeClient();
    await updateIdea('i1', { title: 'Tacos', link: '', note: null, listId: 'l2' });
    expect(argsOf(stepsFor(calls, 'ideas')[0], 'update')).toEqual([{ title: 'Tacos', link: null, note: null, list_id: 'l2' }]);
  });

  it('changes the picture only when told to: a new place, or none', async () => {
    const { calls } = fakeClient();
    const change = { title: 'Tacos', link: null, note: null, listId: 'l2' };
    await updateIdea('i1', { ...change, picture: 'g1/p2.jpg' });
    await updateIdea('i1', { ...change, picture: null });
    await updateIdea('i1', change);
    const [fresh, off, untouched] = stepsFor(calls, 'ideas').map((steps) => argsOf(steps, 'update')?.[0]);
    expect(fresh).toMatchObject({ picture: 'g1/p2.jpg' });
    expect(off).toMatchObject({ picture: null });
    expect(untouched).not.toHaveProperty('picture');
  });

  it('changes the found photo only when told to: a new one, or none', async () => {
    const photo = { url: 'https://images.unsplash.com/photo-1', credit: 'Photo by Ann on Unsplash', creditUrl: 'https://unsplash.com/@ann' };
    const change = { title: 'Tacos', link: null, note: null, listId: 'l2' };
    const { calls } = fakeClient();
    await updateIdea('i1', { ...change, photo });
    await updateIdea('i1', { ...change, photo: null });
    await updateIdea('i1', change);
    const [fresh, off, untouched] = stepsFor(calls, 'ideas').map((steps) => argsOf(steps, 'update')?.[0]);
    expect(fresh).toMatchObject({ photo });
    expect(off).toMatchObject({ photo: null });
    expect(untouched).not.toHaveProperty('photo');
  });

  it('says why when a found photo cannot be saved because update 022 is missing', async () => {
    const photo = { url: 'https://images.unsplash.com/photo-1', credit: 'Photo by Ann on Unsplash', creditUrl: 'https://unsplash.com/@ann' };
    fakeClient({ ideas: [{ error: { message: 'no photo column', code: '42703' } as never }] });
    await expect(updateIdea('i1', { title: 'Tacos', link: null, note: null, listId: 'l2', photo })).rejects.toThrow('update 022');
  });

  it('says why when a picture cannot be saved because update 017 is missing', async () => {
    fakeClient({ ideas: [{ error: { message: 'no picture column', code: '42703' } as never }] });
    await expect(updateIdea('i1', { title: 'Tacos', link: null, note: null, listId: 'l2', picture: 'g1/p2.jpg' })).rejects.toThrow('update 017');
  });

  it('throws the database error', async () => {
    fakeClient({ ideas: [{ error: { message: 'not a member' } }] });
    await expect(updateIdea('i1', { title: 'T', link: null, note: null, listId: 'l1' })).rejects.toThrow('not a member');
  });
});

describe('deleteIdea', () => {
  it('removes that one idea', async () => {
    const { calls } = fakeClient();
    await deleteIdea('i1');
    const [query] = stepsFor(calls, 'ideas');
    expect(query.map(([method]) => method)).toEqual(['delete', 'eq']);
    expect(argsOf(query, 'eq')).toEqual(['id', 'i1']);
  });

  it('throws the database error', async () => {
    fakeClient({ ideas: [{ error: { message: 'not a member' } }] });
    await expect(deleteIdea('i1')).rejects.toThrow('not a member');
  });
});

describe('markDone', () => {
  it('stamps that one idea with the current time and leaves its date alone', async () => {
    const { calls } = fakeClient();
    const before = Date.now();
    await markDone('i1');
    const [update] = stepsFor(calls, 'ideas');
    const [values] = argsOf(update, 'update') as [{ done_at: string }];
    expect(Object.keys(values)).toEqual(['done_at']);
    expect(new Date(values.done_at).getTime()).toBeGreaterThanOrEqual(before);
    expect(new Date(values.done_at).getTime()).toBeLessThanOrEqual(Date.now());
    expect(argsOf(update, 'eq')).toEqual(['id', 'i1']);
  });
});

describe('fetchDone', () => {
  it('asks for only the done ideas of that group, most recently done first', async () => {
    const { calls } = fakeClient();
    await fetchDone('g1');
    const [query] = stepsFor(calls, 'ideas');
    expect(argsOf(query, 'eq')).toEqual(['group_id', 'g1']);
    expect(argsOf(query, 'not')).toEqual(['done_at', 'is', null]);
    expect(argsOf(query, 'order')).toEqual(['done_at', { ascending: false }]);
  });

  it('returns the ideas, or an empty list when there are none', async () => {
    const idea = { id: 'i1', title: 'Picnic', done_at: '2026-11-14T10:00:00.000Z' };
    fakeClient({ ideas: [{ data: [idea] }] });
    expect(await fetchDone('g1')).toEqual([idea]);
    fakeClient();
    expect(await fetchDone('g1')).toEqual([]);
  });

  it('throws the database error', async () => {
    fakeClient({ ideas: [{ error: { message: 'no access' } }] });
    await expect(fetchDone('g1')).rejects.toThrow('no access');
  });
});

describe('restoreIdea', () => {
  it('clears only the done mark on that one idea', async () => {
    const { calls } = fakeClient();
    await restoreIdea('i1');
    const [update] = stepsFor(calls, 'ideas');
    expect(argsOf(update, 'update')).toEqual([{ done_at: null }]);
    expect(argsOf(update, 'eq')).toEqual(['id', 'i1']);
  });
});

describe('fetchGroup', () => {
  it('asks for each idea\'s planned date', async () => {
    const { calls } = fakeClient();
    await fetchGroup('g1');
    // "*" brings every column, the planned date among them, and any added by later updates.
    expect(argsOf(stepsFor(calls, 'ideas')[0], 'select')).toEqual(['*', { count: 'exact' }]);
  });

  it('reads past the 1,000 rows one request gives, so no vote goes missing', async () => {
    const votes = Array.from({ length: 1250 }, (_, n) => react(`i${n}`, 'ann', '👍'));
    const { calls } = fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      reactions: [
        { data: votes.slice(0, 1000), count: 1250 },
        { data: votes.slice(1000), count: 1250 },
      ],
    });
    expect((await fetchGroup('g1'))?.reactions).toHaveLength(1250);
    const asked = stepsFor(calls, 'reactions');
    expect(asked.map((steps) => argsOf(steps, 'range'))).toEqual([
      [0, 999],
      [1000, 1999],
    ]);
  });

  it('puts everything it reads in pages in an order no two rows share', async () => {
    const { calls } = fakeClient();
    await fetchGroup('g1');
    const orderOf = (table: string) => stepsFor(calls, table)[0].filter(([method]) => method === 'order').map(([, column]) => column);
    expect(orderOf('ideas')).toEqual(['created_at', 'id']);
    expect(orderOf('reactions')).toEqual(['idea_id', 'user_id', 'emoji']);
    expect(orderOf('comments')).toEqual(['created_at', 'id']);
    expect(orderOf('completions')).toEqual(['id']);
  });

  it('fails when a later page of ideas or votes cannot be read, instead of showing part of the group', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      reactions: [{ data: Array.from({ length: 1000 }, (_, n) => react(`i${n}`, 'ann', '👍')), count: 1250 }, { error: { message: 'connection lost' } }],
    });
    await expect(fetchGroup('g1')).rejects.toThrow('connection lost');
  });

  it('returns null when the group does not exist', async () => {
    fakeClient();
    expect(await fetchGroup('missing')).toBeNull();
  });

  it('combines the group with its members, lists, ideas and reactions', async () => {
    const list = { id: 'l1', name: 'Food', position: 0 };
    const idea = { id: 'i1', list_id: 'l1', title: 'Picnic', link: null, note: null, added_by: 'ann', created_at: 'now' };
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      group_members: [
        {
          data: [
            { user_id: 'ann', profiles: { name: 'Ann', color: '#111', photo_url: 'https://lh3.googleusercontent.com/a/ann' } },
            { user_id: 'bo', profiles: [{ name: 'Bo', color: '#222' }] },
            { user_id: 'cy', profiles: null },
          ],
        },
      ],
      lists: [{ data: [list] }],
      ideas: [{ data: [idea] }],
      reactions: [{ data: [react('i1', 'ann', '👍')] }],
      comments: [
        {
          data: [
            { id: 'c3', idea_id: 'i1', user_id: 'bo', body: 'Third', created_at: '2026-01-03T10:00:00Z' },
            { id: 'c1', idea_id: 'i1', user_id: 'ann', body: 'First', created_at: '2026-01-01T10:00:00Z' },
            { id: 'c2', idea_id: 'i1', user_id: 'bo', body: 'Second', created_at: '2026-01-02T10:00:00Z' },
          ],
        },
      ],
      completions: [{ data: [{ points: 20 }, { points: 15 }] }],
    });
    expect(await fetchGroup('g1')).toEqual({
      id: 'g1',
      name: 'Friends',
      cover: '🌼',
      invite_code: 'abc',
      owner: 'ann',
      members: [
        { user_id: 'ann', name: 'Ann', color: '#111', photo: 'https://lh3.googleusercontent.com/a/ann' },
        { user_id: 'bo', name: 'Bo', color: '#222', photo: null },
        { user_id: 'cy', name: 'Someone', color: '#FFD9C7', photo: null },
      ],
      lists: [list],
      ideas: [idea],
      held: [],
      polls: { polls: [], options: [], votes: [], picks: [] },
      reactions: [react('i1', 'ann', '👍')],
      commentCounts: { i1: 3 },
      latestComments: {
        i1: [
          { id: 'c2', idea_id: 'i1', user_id: 'bo', body: 'Second', created_at: '2026-01-02T10:00:00Z' },
          { id: 'c3', idea_id: 'i1', user_id: 'bo', body: 'Third', created_at: '2026-01-03T10:00:00Z' },
        ],
      },
      points: 35,
      asks: [],
      freeDays: [],
      checkIns: [],
      mutedLists: [],
      blocked: [],
    });
  });

  it('reads who this person has blocked, in any group', async () => {
    const { calls } = fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      blocks: [{ data: [{ blocked_id: 'bo' }, { blocked_id: 'zed' }] }],
    });
    expect((await fetchGroup('g1'))?.blocked).toEqual(['bo', 'zed']);
    // Not by group: a block is about the person, wherever the two meet.
    expect(stepsFor(calls, 'blocks')[0]).toEqual([['select', 'blocked_id']]);
  });

  it('keeps a blocked person\'s comments off the cards, and still counts them', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      comments: [
        {
          data: [
            { id: 'c1', idea_id: 'i1', user_id: 'ann', body: 'First', created_at: '2026-01-01T10:00:00Z' },
            { id: 'c2', idea_id: 'i1', user_id: 'cy', body: 'Second', created_at: '2026-01-02T10:00:00Z' },
            { id: 'c3', idea_id: 'i1', user_id: 'bo', body: 'Third', created_at: '2026-01-03T10:00:00Z' },
            { id: 'c4', idea_id: 'i2', user_id: 'bo', body: 'Only', created_at: '2026-01-04T10:00:00Z' },
          ],
        },
      ],
      blocks: [{ data: [{ blocked_id: 'bo' }] }],
    });
    const group = await fetchGroup('g1');
    expect(group?.commentCounts).toEqual({ i1: 3, i2: 1 });
    expect(group?.latestComments.i1.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(group?.latestComments.i2).toBeUndefined();
  });

  it('still shows the group when blocking is not set up, with nobody blocked and no way to block', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      comments: [{ data: [{ id: 'c1', idea_id: 'i1', user_id: 'bo', body: 'First', created_at: '2026-01-01T10:00:00Z' }] }],
      blocks: [{ error: { message: 'relation "blocks" does not exist' } }],
    });
    const group = await fetchGroup('g1');
    expect(group?.name).toBe('Friends');
    expect(group?.blocked).toBeNull();
    expect(group?.latestComments.i1.map((c) => c.id)).toEqual(['c1']);
  });

  it('reads the lists this person has muted', async () => {
    const { calls } = fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      list_mutes: [{ data: [{ list_id: 'l2' }, { list_id: 'l5' }] }],
    });
    expect((await fetchGroup('g1'))?.mutedLists).toEqual(['l2', 'l5']);
    expect(stepsFor(calls, 'list_mutes')[0]).toEqual([
      ['select', 'list_id'],
      ['eq', 'group_id', 'g1'],
    ]);
  });

  it('still shows the group when muting a list is not set up, with no way to mute one', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      list_mutes: [{ error: { message: 'relation "list_mutes" does not exist' } }],
    });
    const group = await fetchGroup('g1');
    expect(group?.name).toBe('Friends');
    expect(group?.mutedLists).toBeNull();
  });

  it('reads what the group is finding a day for, and the days and times each person is free', async () => {
    const ask = { idea_id: 'i1', asked_by: 'ann', created_at: '2026-12-01T10:00:00Z' };
    const { calls } = fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      date_asks: [{ data: [ask] }],
      free_days: [
        {
          data: [
            { idea_id: 'i1', user_id: 'ann', days: ['2026-12-12', '2026-12-13'], starts: [0, 1080], ends: [1440, 1320] },
            { idea_id: 'i1', user_id: 'bo', days: null, starts: null, ends: null },
          ],
        },
      ],
    });
    const group = await fetchGroup('g1');
    expect(group?.asks).toEqual([ask]);
    expect(group?.freeDays).toEqual([
      {
        idea_id: 'i1',
        user_id: 'ann',
        times: [
          { day: '2026-12-12', from: 0, to: 1440 },
          { day: '2026-12-13', from: 1080, to: 1320 },
        ],
      },
      { idea_id: 'i1', user_id: 'bo', times: [] },
    ]);
    const orderOf = (table: string) => stepsFor(calls, table)[0].filter(([method]) => method === 'order').map(([, column]) => column);
    expect(orderOf('date_asks')).toEqual(['idea_id']);
    expect(orderOf('free_days')).toEqual(['idea_id', 'user_id']);
    expect(stepsFor(calls, 'free_days')[0].find(([method]) => method === 'select')?.[1]).toBe('idea_id, user_id, days, starts, ends');
  });

  it('offers no asking where the database keeps days without their times', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      date_asks: [{ data: [{ idea_id: 'i1', asked_by: 'ann', created_at: '2026-12-01T10:00:00Z' }] }],
      free_days: [{ error: { message: 'column free_days.starts does not exist' } }],
    });
    const group = await fetchGroup('g1');
    expect(group?.asks).toBeNull();
    expect(group?.freeDays).toEqual([]);
  });

  it('still shows the group when finding a day is not set up, with no way to ask', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      date_asks: [{ error: { message: 'relation "date_asks" does not exist' } }],
      free_days: [{ error: { message: 'relation "free_days" does not exist' } }],
    });
    const group = await fetchGroup('g1');
    expect(group?.asks).toBeNull();
    expect(group?.freeDays).toEqual([]);
  });

  it('still shows the group when points are not set up, with no points', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      completions: [{ error: { message: 'relation "completions" does not exist' } }],
    });
    expect((await fetchGroup('g1'))?.points).toBeNull();
  });

  it('starts a group that has done nothing on zero points', async () => {
    fakeClient({ groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }] });
    expect((await fetchGroup('g1'))?.points).toBe(0);
  });

  it('still shows the group when comments cannot be read, with no counts', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      comments: [{ error: { message: 'relation "comments" does not exist' } }],
    });
    const group = await fetchGroup('g1');
    expect(group?.commentCounts).toEqual({});
    expect(group?.latestComments).toEqual({});
  });

  it('keeps the ideas a poll holds apart, so no list, count or search has them', async () => {
    const onList = { id: 'i1', list_id: 'l1', title: 'Picnic', poll_id: null };
    const held = { id: 'i2', list_id: 'l1', title: 'Loft', poll_id: 'p1' };
    const before = { id: 'i3', list_id: 'l1', title: 'From before update 042' };
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      ideas: [{ data: [onList, held, before] }],
    });
    const group = await fetchGroup('g1');
    expect(group?.ideas.map((i) => i.id)).toEqual(['i1', 'i3']);
    expect(group?.held.map((i) => i.id)).toEqual(['i2']);
    expect(findIdea(group, 'i1')?.title).toBe('Picnic');
    expect(findIdea(group, 'i2')?.title).toBe('Loft');
    expect(findIdea(group, 'gone')).toBeNull();
    expect(findIdea(null, 'i1')).toBeNull();
  });

  it('reads the group\'s polls, their options, who has voted and the picks this person may see', async () => {
    const poll = { id: 'p1', group_id: 'g1', question: 'Where do we stay?', picks: 2, list_id: 'l1', started_by: 'ann', created_at: '2026-12-09T10:00:00Z', closed_at: null, closed_by: null, winner_idea: null, winner_title: null };
    const option = { poll_id: 'p1', idea_id: 'i2', made: true, added_by: 'ann', created_at: '2026-12-09T10:00:00Z', seq: 1 };
    const { calls } = fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      polls: [{ data: [poll] }],
      poll_options: [{ data: [option] }],
      poll_votes: [{ data: [{ poll_id: 'p1', user_id: 'bo' }] }],
      poll_picks: [{ data: [{ poll_id: 'p1', user_id: 'bo', idea_id: 'i2', place: 1 }] }],
    });
    expect((await fetchGroup('g1'))?.polls).toEqual({
      polls: [poll],
      options: [option],
      votes: [{ poll_id: 'p1', user_id: 'bo' }],
      picks: [{ poll_id: 'p1', user_id: 'bo', idea_id: 'i2', place: 1 }],
    });
    // Each is read by group, and the three that can grow are read in pages, in an order no two rows share.
    const orderOf = (table: string) => stepsFor(calls, table)[0].filter(([method]) => method === 'order').map(([, column]) => column);
    for (const table of ['polls', 'poll_options', 'poll_votes', 'poll_picks']) expect(argsOf(stepsFor(calls, table)[0], 'eq')).toEqual(['group_id', 'g1']);
    expect(orderOf('poll_options')).toEqual(['poll_id', 'idea_id']);
    expect(orderOf('poll_votes')).toEqual(['poll_id', 'user_id']);
    expect(orderOf('poll_picks')).toEqual(['poll_id', 'user_id', 'place']);
    for (const table of ['poll_options', 'poll_votes', 'poll_picks']) expect(argsOf(stepsFor(calls, table)[0], 'range')).toEqual([0, 999]);
  });

  it('still shows the group when polls are not set up, with no polls and no way to start one', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      ideas: [{ data: [{ id: 'i1', list_id: 'l1', title: 'Picnic' }] }],
      polls: [{ error: { message: 'relation "polls" does not exist' } }],
      poll_options: [{ error: { message: 'relation "poll_options" does not exist' } }],
      poll_votes: [{ error: { message: 'relation "poll_votes" does not exist' } }],
      poll_picks: [{ error: { message: 'relation "poll_picks" does not exist' } }],
    });
    const group = await fetchGroup('g1');
    expect(group?.name).toBe('Friends');
    expect(group?.polls).toBeNull();
    expect(group?.ideas).toHaveLength(1);
    expect(group?.held).toEqual([]);
  });

  it('leaves out ideas that are marked done', async () => {
    const { calls } = fakeClient();
    await fetchGroup('g1');
    expect(argsOf(stepsFor(calls, 'ideas')[0], 'is')).toEqual(['done_at', null]);
  });

  it('throws when any one of the queries fails', async () => {
    fakeClient({
      groups: [{ data: { id: 'g1', name: 'Friends', cover: '🌼', invite_code: 'abc' } }],
      lists: [{ error: { message: 'lists unavailable' } }],
    });
    await expect(fetchGroup('g1')).rejects.toThrow('lists unavailable');
  });
});

describe('fetchGroups', () => {
  it('returns each group with its members', async () => {
    fakeClient({
      groups: [
        {
          data: [
            {
              id: 'g1',
              name: 'Friends',
              cover: '🌼',
              created_at: 'now',
              group_members: [{ user_id: 'ann', profiles: { name: 'Ann', color: '#111' } }],
            },
          ],
        },
      ],
    });
    expect(await fetchGroups()).toEqual([
      { id: 'g1', name: 'Friends', cover: '🌼', members: [{ user_id: 'ann', name: 'Ann', color: '#111', photo: null }], owner: 'ann' },
    ]);
  });

  it('says who owns each group: whoever started it, or the member who has been in it longest', async () => {
    const members = [
      { user_id: 'ann', profiles: { name: 'Ann', color: '#111' } },
      { user_id: 'bo', profiles: { name: 'Bo', color: '#222' } },
    ];
    const { calls } = fakeClient({
      groups: [
        {
          data: [
            { id: 'g1', name: 'Started by Bo', cover: 'sky', created_by: 'bo', group_members: members },
            { id: 'g2', name: 'Its starter has left', cover: 'sky', created_by: 'cy', group_members: members },
          ],
        },
      ],
    });
    expect((await fetchGroups()).map((g) => g.owner)).toEqual(['bo', 'ann']);
    // Members are asked for in the order they joined, which is what "longest" goes by.
    expect(stepsFor(calls, 'groups')[0].filter(([method]) => method === 'order').map((step) => step.slice(1))).toContainEqual(['joined_at', { referencedTable: 'group_members', ascending: true }]);
  });

  it('brings the details of the cover along when the database has them', async () => {
    const grape = { kind: 'look', background: '#4B2A8C', shape1: '#6D2FC4', shape2: '#B8339A', pattern: true };
    const { calls } = fakeClient({ groups: [{ data: [{ id: 'g1', name: 'Friends', cover: 'sky', cover_style: grape, group_members: [] }] }] });
    expect(await fetchGroups()).toEqual([{ id: 'g1', name: 'Friends', cover: 'sky', cover_style: grape, members: [], owner: null }]);
    // "*" asks for whatever a group has, so the same request works before update 018.
    expect(argsOf(stepsFor(calls, 'groups')[0], 'select')).toEqual(['*, group_members(user_id, profiles(*))']);
  });

  it('returns an empty list when there is no data', async () => {
    fakeClient();
    expect(await fetchGroups()).toEqual([]);
  });
});

describe('previewGroup', () => {
  it('returns the group behind an invite code', async () => {
    const { client } = fakeClient({ 'rpc:group_preview': [{ data: [{ name: 'Friends', cover: '🌼', member_count: 3 }] }] });
    expect(await previewGroup('abc')).toEqual({ name: 'Friends', cover: '🌼', member_count: 3 });
    expect(client.rpc).toHaveBeenCalledWith('group_preview', { p_code: 'abc' });
  });

  it('returns null for an unknown code', async () => {
    fakeClient({ 'rpc:group_preview': [{ data: [] }] });
    expect(await previewGroup('nope')).toBeNull();
  });

  it('passes on what the database says when it stops someone with too many wrong codes', async () => {
    fakeClient({ 'rpc:group_preview': [{ error: { message: 'Too many invite links that did not work. Try again later.' } as never }] });
    await expect(previewGroup('abc')).rejects.toThrow('Too many invite links that did not work');
  });
});

describe('joinGroup', () => {
  it('joins the group behind an invite code, and gives its id', async () => {
    const { client } = fakeClient({ 'rpc:join_group': [{ data: 'g1' }] });
    expect(await joinGroup('abc')).toBe('g1');
    expect(client.rpc).toHaveBeenCalledWith('join_group', { p_code: 'abc' });
  });

  it('says the link is not valid when the database answers a wrong code with nothing', async () => {
    fakeClient({ 'rpc:join_group': [{ data: null }, { data: '' }] });
    await expect(joinGroup('nope')).rejects.toThrow(INVITE_NOT_VALID);
    await expect(joinGroup('nope')).rejects.toThrow(INVITE_NOT_VALID);
  });

  it('passes on what the database says when it refuses', async () => {
    fakeClient({ 'rpc:join_group': [{ error: { message: 'Set your name first' } as never }, { error: { message: 'Too many invite links that did not work. Try again later.' } as never }] });
    await expect(joinGroup('abc')).rejects.toThrow('Set your name first');
    await expect(joinGroup('abc')).rejects.toThrow('Too many invite links that did not work');
  });
});

describe('a place on an idea', () => {
  const input = { groupId: 'g1', listId: 'l1', title: 'Park Güell', userId: 'ann' };
  const place = { name: 'Park Güell', area: 'Gràcia, Barcelona, Spain', lat: 41.4145, lng: 2.1527, source: 'search' as const };
  const change = { title: 'Park Güell', link: null, note: null, listId: 'l1' };
  // What the database says when it has nowhere to keep something.
  const missing = (column: string) => ({ error: { message: `Could not find the '${column}' column of 'ideas' in the schema cache`, code: 'PGRST204' } as never });

  it('is saved with a new idea, and nothing is said of one when there is none', async () => {
    const { calls } = fakeClient({ ideas: [{ data: { id: 'i1' } }, { data: { id: 'i2' } }, { data: { id: 'i3' } }] });
    await addIdea({ ...input, thumbsUp: false, place });
    await addIdea({ ...input, thumbsUp: false, place: null });
    await addIdea({ ...input, thumbsUp: false });
    const [withPlace, none, unsaid] = stepsFor(calls, 'ideas').map((steps) => argsOf(steps, 'insert')?.[0]);
    expect(withPlace).toMatchObject({ title: 'Park Güell', place });
    expect(none).not.toHaveProperty('place');
    expect(unsaid).not.toHaveProperty('place');
  });

  it('is never dropped quietly: without update 039 the idea is not added, and the person is told why', async () => {
    const { calls } = fakeClient({ ideas: [missing('place')] });
    await expect(addIdea({ ...input, thumbsUp: true, place })).rejects.toThrow(NO_PLACES);
    expect(stepsFor(calls, 'ideas')).toHaveLength(1);
    expect(stepsFor(calls, 'reactions')).toHaveLength(0);
    // The same when the database does not say which column it is missing.
    fakeClient({ ideas: [{ error: { message: 'no such column', code: '42703' } as never }] });
    await expect(addIdea({ ...input, thumbsUp: false, place })).rejects.toThrow('update 039');
  });

  it('names the update that is really missing when an idea has a picture and a place', async () => {
    fakeClient({ ideas: [missing('place')] });
    await expect(addIdea({ ...input, thumbsUp: false, place, picture: 'g1/p1.jpg' })).rejects.toThrow('update 039');
    fakeClient({ ideas: [missing('picture')] });
    await expect(addIdea({ ...input, thumbsUp: false, place, picture: 'g1/p1.jpg' })).rejects.toThrow('update 017');
  });

  it('still goes with an idea whose tags cannot be kept yet', async () => {
    const { calls } = fakeClient({ ideas: [missing('takes'), { data: { id: 'i1' } }] });
    await addIdea({ ...input, thumbsUp: false, place, tags: { takes: 'short', setting: null } });
    const [, second] = stepsFor(calls, 'ideas').map((steps) => argsOf(steps, 'insert')?.[0]);
    expect(second).toMatchObject({ place });
    expect(second).not.toHaveProperty('takes');
  });

  it('is changed only when told to: another place, or none', async () => {
    const { calls } = fakeClient();
    await updateIdea('i1', { ...change, place });
    await updateIdea('i1', { ...change, place: null });
    await updateIdea('i1', change);
    const [fresh, off, untouched] = stepsFor(calls, 'ideas').map((steps) => argsOf(steps, 'update')?.[0]);
    expect(fresh).toMatchObject({ place });
    expect(off).toMatchObject({ place: null });
    expect(untouched).not.toHaveProperty('place');
  });

  it('says why when a place cannot be saved on an idea because update 039 is missing', async () => {
    fakeClient({ ideas: [missing('place')] });
    await expect(updateIdea('i1', { ...change, place })).rejects.toThrow(NO_PLACES);
    fakeClient({ ideas: [missing('place')] });
    await expect(updateIdea('i1', { ...change, place, picture: 'g1/p2.jpg' })).rejects.toThrow('update 039');
  });

  it('passes on any other failure', async () => {
    fakeClient({ ideas: [{ error: { message: 'new row violates check constraint "ideas_place_check"' } }] });
    await expect(addIdea({ ...input, thumbsUp: false, place })).rejects.toThrow('ideas_place_check');
  });
});

describe("whether a list's form shows the place box", () => {
  const missing = { error: { message: 'no such column', code: 'PGRST204' } as never };
  const row = { group_id: 'g1', name: 'Barcelona', position: 3 };

  it('is not said for a new list until someone has chosen, so such a list is made as it always was', async () => {
    const { calls } = fakeClient();
    await addList('g1', 'Barcelona', 3);
    await addList('g1', 'Barcelona', 3, undefined, NAME_ONLY);
    expect(stepsFor(calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([[row], [{ ...row, dates: false, links: false, notes: false }]]);
  });

  it('is saved with a new list once it has been switched by hand', async () => {
    const { calls } = fakeClient();
    await addList('g1', 'Barcelona', 3, undefined, { dates: true, checks: false, links: true, notes: true, places: false });
    await addList('g1', 'Packing', 4, undefined, { ...CHECKLIST, places: true });
    expect(stepsFor(calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([
      [{ ...row, dates: true, links: true, notes: true, places: false }],
      [{ group_id: 'g1', name: 'Packing', position: 4, dates: false, links: false, notes: false, checks: true, places: true }],
    ]);
  });

  it('is left behind without update 039: the list is still made, with everything else it asks for', async () => {
    const { calls } = fakeClient({ lists: [missing] });
    await addList('g1', 'Packing', 4, undefined, { ...CHECKLIST, places: true });
    expect(stepsFor(calls, 'lists').map((steps) => argsOf(steps, 'insert'))).toEqual([
      [{ group_id: 'g1', name: 'Packing', position: 4, dates: false, links: false, notes: false, checks: true, places: true }],
      [{ group_id: 'g1', name: 'Packing', position: 4, dates: false, links: false, notes: false, checks: true }],
    ]);
  });

  it('is tried each way with a look chosen too, and the kind of list is still never dropped', async () => {
    const asked = { dates: false, links: false, notes: false, checks: true };
    const look = { icon: 'tent', color: null };
    const { calls } = fakeClient({ lists: [missing, missing, missing, missing] });
    await expect(addList('g1', 'Packing', 4, look, { ...CHECKLIST, places: true })).rejects.toThrow(NO_CHECKLISTS);
    expect(stepsFor(calls, 'lists').map((steps) => argsOf(steps, 'insert')?.[0])).toEqual([
      { group_id: 'g1', name: 'Packing', position: 4, ...look, ...asked, places: true },
      { group_id: 'g1', name: 'Packing', position: 4, ...look, ...asked },
      { group_id: 'g1', name: 'Packing', position: 4, ...asked, places: true },
      { group_id: 'g1', name: 'Packing', position: 4, ...asked },
    ]);
  });

  it('is saved with the rest of what a list asks for once it has been chosen, and not before', async () => {
    const { calls } = fakeClient();
    await setListOptions('l1', { dates: true, checks: false, links: true, notes: true, places: false });
    await setListOptions('l1', { dates: true, checks: false, links: true, notes: true });
    expect(stepsFor(calls, 'lists').map((steps) => argsOf(steps, 'update'))).toEqual([
      [{ dates: true, links: true, notes: true, checks: false, places: false }],
      [{ dates: true, links: true, notes: true, checks: false }],
    ]);
  });

  it('is left behind on a list that exists too, without update 039, and the rest is saved', async () => {
    const { calls } = fakeClient({ lists: [missing] });
    await setListOptions('l1', { ...CHECKLIST, places: true });
    expect(stepsFor(calls, 'lists').map((steps) => argsOf(steps, 'update'))).toEqual([
      [{ dates: false, links: false, notes: false, checks: true, places: true }],
      [{ dates: false, links: false, notes: false, checks: true }],
    ]);
    // A checklist is still never saved as some other kind.
    fakeClient({ lists: [missing, missing] });
    await expect(setListOptions('l1', { ...CHECKLIST, places: true })).rejects.toThrow(NO_CHECKLISTS);
  });

  it('tells whether the database keeps places', () => {
    expect(keepsPlaces([])).toBeNull();
    expect(keepsPlaces([{ id: 'l1', name: 'Films', position: 1, dates: true, links: true, notes: true }])).toBe(false);
    expect(keepsPlaces([{ id: 'l1', name: 'Films', position: 1, dates: true, links: true, notes: true, places: null }])).toBe(true);
    expect(keepsPlaces([{ id: 'l1', name: 'Films', position: 1, places: false }])).toBe(true);
  });

  it('names the update when the choice cannot be kept, with no dash in what is said', () => {
    expect(NO_LIST_PLACES).toContain('update 039');
    expect(NO_LIST_PLACES).not.toMatch(/[—–]/);
  });
});
