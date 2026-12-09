import {
  addPollOptions,
  clearPollPicks,
  closePoll,
  deletePoll,
  NO_POLLS,
  nudgePoll,
  releasePollOption,
  removePollOption,
  renamePoll,
  reopenPoll,
  savePollPicks,
  startPoll,
} from '../poll-data';
import { db } from '../supabase';

jest.mock('../supabase', () => ({ db: jest.fn() }));

type Result = { data?: unknown; error?: { message: string; code?: string } | null };

/** A stand-in for the Supabase client that answers every function call with `result` and records what was asked. */
function fakeClient(result: Result = {}) {
  const rpc = jest.fn((_name: string, _args?: unknown) => Promise.resolve({ data: null, error: null, ...result }));
  const from = jest.fn();
  jest.mocked(db).mockReturnValue({ rpc, from } as never);
  return { rpc, from };
}

describe('what the app asks the database to do to a poll', () => {
  it('starts a poll in one call, with its new options and its borrowed ideas', async () => {
    const { rpc, from } = fakeClient({ data: 'p1' });
    const id = await startPoll({
      groupId: 'g1',
      question: 'Where do we stay?',
      each: 2,
      listId: 'l1',
      fresh: [
        { title: 'Loft', link: 'https://example.com/loft', note: 'Two rooms', image_url: 'https://example.com/loft.jpg' },
        { title: 'Garden flat' },
        { title: 'No link', link: '', note: '', image_url: 'https://example.com/a.jpg' },
      ],
      borrowed: ['i1', 'i2'],
    });
    expect(id).toBe('p1');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('start_poll', {
      p_group: 'g1',
      p_question: 'Where do we stay?',
      p_picks: 2,
      p_list: 'l1',
      p_new: [
        { title: 'Loft', link: 'https://example.com/loft', note: 'Two rooms', image_url: 'https://example.com/loft.jpg' },
        { title: 'Garden flat', link: null, note: null, image_url: null },
        // A picture belongs to a link. Without the link it is not sent.
        { title: 'No link', link: null, note: null, image_url: null },
      ],
      p_borrowed: ['i1', 'i2'],
    });
    // Nothing is written to a table from here: the database does all of it.
    expect(from).not.toHaveBeenCalled();
  });

  it('never says who is acting: the database takes that from who is signed in', async () => {
    const { rpc } = fakeClient({ data: 'p1' });
    await startPoll({ groupId: 'g1', question: 'Q', each: 1, listId: 'l1', fresh: [{ title: 'A' }, { title: 'B' }], borrowed: [] });
    await savePollPicks('p1', { first: 'i1', second: null });
    await closePoll('p1', 'i1');
    for (const [, args] of rpc.mock.calls) expect(JSON.stringify(args)).not.toMatch(/user|person|started_by|added_by|closed_by/i);
  });

  it('adds options to a poll, and takes one out', async () => {
    const { rpc } = fakeClient({ data: 2 });
    expect(await addPollOptions('p1', [{ title: 'Hostel' }], ['i9'])).toBe(2);
    expect(rpc).toHaveBeenLastCalledWith('add_poll_options', { p_poll: 'p1', p_new: [{ title: 'Hostel', link: null, note: null, image_url: null }], p_borrowed: ['i9'] });
    expect(await removePollOption('p1', 'i9')).toBe(2);
    expect(rpc).toHaveBeenLastCalledWith('remove_poll_option', { p_poll: 'p1', p_idea: 'i9' });
  });

  it('changes the question', async () => {
    const { rpc } = fakeClient();
    await renamePoll('p1', 'Which place?');
    expect(rpc).toHaveBeenCalledWith('rename_poll', { p_poll: 'p1', p_question: 'Which place?' });
  });

  it('saves a vote as a first choice and a second, and takes it back', async () => {
    const { rpc } = fakeClient();
    await savePollPicks('p1', { first: 'i1', second: 'i2' });
    expect(rpc).toHaveBeenLastCalledWith('save_poll_picks', { p_poll: 'p1', p_first: 'i1', p_second: 'i2' });
    await savePollPicks('p1', { first: 'i1', second: null });
    expect(rpc).toHaveBeenLastCalledWith('save_poll_picks', { p_poll: 'p1', p_first: 'i1', p_second: null });
    await clearPollPicks('p1');
    expect(rpc).toHaveBeenLastCalledWith('clear_poll_picks', { p_poll: 'p1' });
  });

  it('closes a poll in one call, naming the winner the screen showed, and answers with the winner', async () => {
    const { rpc } = fakeClient({ data: 'i1' });
    expect(await closePoll('p1', 'i1')).toBe('i1');
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith('close_poll', { p_poll: 'p1', p_winner: 'i1' });
    fakeClient({ data: null });
    expect(await closePoll('p1', null)).toBeNull();
  });

  it('undoes a close, and says when it was too late', async () => {
    const { rpc } = fakeClient({ data: true });
    expect(await reopenPoll('p1')).toBe(true);
    expect(rpc).toHaveBeenCalledWith('reopen_poll', { p_poll: 'p1' });
    fakeClient({ data: false });
    expect(await reopenPoll('p1')).toBe(false);
  });

  it('deletes a poll, keeping its options or not', async () => {
    const { rpc } = fakeClient();
    await deletePoll('p1', true);
    expect(rpc).toHaveBeenLastCalledWith('delete_poll', { p_poll: 'p1', p_keep: true });
    await deletePoll('p1', false);
    expect(rpc).toHaveBeenLastCalledWith('delete_poll', { p_poll: 'p1', p_keep: false });
  });

  it('puts an option a closed poll holds on a list', async () => {
    const { rpc } = fakeClient();
    await releasePollOption('i1', 'l2');
    expect(rpc).toHaveBeenCalledWith('release_poll_option', { p_idea: 'i1', p_list: 'l2' });
  });

  it('nudges, and answers with who was nudged', async () => {
    const { rpc } = fakeClient({ data: ['bo', 'cy'] });
    expect(await nudgePoll('p1')).toEqual(['bo', 'cy']);
    expect(rpc).toHaveBeenCalledWith('nudge_poll', { p_poll: 'p1' });
    fakeClient({ data: null });
    expect(await nudgePoll('p1')).toEqual([]);
  });

  it('passes on what the database refuses, in its own words', async () => {
    fakeClient({ error: { message: 'It is a tie. Choose which one wins.' } });
    await expect(closePoll('p1', null)).rejects.toThrow('It is a tie. Choose which one wins.');
    fakeClient({ error: { message: 'A poll needs at least two options' } });
    await expect(startPoll({ groupId: 'g1', question: 'Q', each: 1, listId: 'l1', fresh: [], borrowed: [] })).rejects.toThrow('A poll needs at least two options');
  });

  it('says which update is missing on a database without polls', async () => {
    fakeClient({ error: { message: 'Could not find the function public.start_poll', code: 'PGRST202' } });
    await expect(startPoll({ groupId: 'g1', question: 'Q', each: 1, listId: 'l1', fresh: [], borrowed: [] })).rejects.toThrow(NO_POLLS);
    await expect(savePollPicks('p1', { first: 'i1', second: null })).rejects.toThrow(NO_POLLS);
    await expect(nudgePoll('p1')).rejects.toThrow(NO_POLLS);
  });
});
