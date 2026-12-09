import type { GroupData, Idea, Member } from '../data';
import { askedLine, barPart, closeAsk, foldLabel, foldUnpicked, FOLD_FROM, isAhead, notVotedLine, nudgedLine, openPollViews, optionAbout, scoreParts, viewPoll, waitingLine, winsLine } from '../poll-page';
import { standing, type GroupPolls, type Poll, type PollOption, type PollPick } from '../polls';

const member = (user_id: string, name: string): Member => ({ user_id, name, color: 'pink', photo: null });
const MEMBERS = [member('ann', 'Ann'), member('bo', 'Bo'), member('cy', 'Cy')];

const idea = (id: string, more: Partial<Idea> = {}): Idea => ({ id, list_id: 'l1', title: id, link: null, note: null, added_by: 'ann', planned_for: null, created_at: '2026-12-01T10:00:00Z', ...more }) as Idea;

const poll = (id: string, more: Partial<Poll> = {}): Poll => ({
  id,
  group_id: 'g1',
  question: 'Where do we stay?',
  picks: 2,
  list_id: 'l1',
  started_by: 'ann',
  created_at: '2026-12-09T10:00:00Z',
  closed_at: null,
  closed_by: null,
  winner_idea: null,
  winner_title: null,
  ...more,
});

const option = (poll_id: string, idea_id: string, seq: number, made = true): PollOption => ({ poll_id, idea_id, made, added_by: 'ann', created_at: '2026-12-09T10:00:00Z', seq });
const pick = (poll_id: string, user_id: string, idea_id: string, place: number): PollPick => ({ poll_id, user_id, idea_id, place });

type Group = Pick<GroupData, 'polls' | 'ideas' | 'held' | 'members'>;
const groupOf = (polls: GroupPolls | null, held: Idea[], ideas: Idea[] = []): Group => ({ polls, held, ideas, members: MEMBERS });

describe('one line about an option', () => {
  it('says where it is, when it has a place', () => {
    const place = { name: 'Casa Loft', area: 'Eixample, Barcelona, Spain', lat: 41.39, lng: 2.16, source: 'search' };
    expect(optionAbout({ title: 'Loft near the beach', link: 'https://www.example.com/loft', note: 'Two bedrooms', place })).toBe('Eixample, Barcelona');
  });

  it('falls back to the site of its link, then to its note', () => {
    expect(optionAbout({ title: 'Loft', link: 'https://www.example.com/loft', note: 'Two bedrooms', place: null })).toBe('example.com');
    expect(optionAbout({ title: 'Loft', link: null, note: '  Two   bedrooms\nand a terrace ', place: null })).toBe('Two bedrooms and a terrace');
    expect(optionAbout({ title: 'Loft', link: null, note: null, place: null })).toBeNull();
    expect(optionAbout({ title: 'Loft', link: 'not a link', note: null, place: undefined })).toBeNull();
  });

  it('does not say the name twice for a place named after its idea', () => {
    const place = { name: 'Loft', area: '', lat: 41.39, lng: 2.16, source: 'pin' };
    expect(optionAbout({ title: 'Loft', link: 'https://example.com/a', note: null, place })).toBe('example.com');
  });
});

describe('a poll as its page shows it', () => {
  const held = [idea('loft', { poll_id: 'p1' }), idea('flat', { poll_id: 'p1' }), idea('tapas', { poll_id: 'p1', list_id: 'l2' })];
  const polls: GroupPolls = {
    polls: [poll('p1')],
    options: [option('p1', 'flat', 2), option('p1', 'loft', 1), option('p1', 'tapas', 3, false), option('p1', 'gone', 4)],
    votes: [
      { poll_id: 'p1', user_id: 'ann' },
      { poll_id: 'p1', user_id: 'bo' },
    ],
    picks: [pick('p1', 'ann', 'flat', 1), pick('p1', 'ann', 'loft', 2), pick('p1', 'bo', 'flat', 1)],
  };

  it('is null for a poll that is not there, and before polls are set up', () => {
    expect(viewPoll(groupOf(polls, held), 'nope', 'ann')).toBeNull();
    expect(viewPoll(groupOf(null, held), 'p1', 'ann')).toBeNull();
  });

  it('has the options in the order they were added, leaving out one whose idea is gone', () => {
    const view = viewPoll(groupOf(polls, held), 'p1', 'ann');
    expect(view?.options.map((o) => o.id)).toEqual(['loft', 'flat', 'tapas']);
    expect([...(view?.made ?? [])].sort()).toEqual(['flat', 'gone', 'loft']);
  });

  it('knows who has voted, who is waited on, and what the person looking chose', () => {
    const view = viewPoll(groupOf(polls, held), 'p1', 'ann');
    expect(view).toMatchObject({ each: 2, closed: false, voted: true, seesPicks: true, votedCount: 2, of: 3, ballots: 2 });
    expect(view?.waiting.map((m) => m.user_id)).toEqual(['cy']);
    expect(view?.mine).toEqual({ first: 'flat', second: 'loft' });
    expect(view?.standing.map((row) => [row.ideaId, row.score, row.place])).toEqual([
      ['flat', 4, 1],
      ['loft', 1, 2],
      ['tapas', 0, 3],
    ]);
  });

  it('shows nothing of the picks to someone who has not voted, since the database sends them none', () => {
    const unseen = { ...polls, picks: [] };
    const view = viewPoll(groupOf(unseen, held), 'p1', 'cy');
    expect(view).toMatchObject({ voted: false, seesPicks: false, votedCount: 2, ballots: 0 });
    expect(view?.mine).toEqual({ first: null, second: null });
    expect(view?.standing.every((row) => row.score === 0)).toBe(true);
  });

  it('lets everyone see a closed poll, and finds its options on their lists and among what is done', () => {
    const closed: GroupPolls = { ...polls, polls: [poll('p1', { closed_at: '2026-12-10T10:00:00Z', closed_by: 'bo', winner_idea: 'flat', winner_title: 'flat' })] };
    // The winner is on its list, the borrowed idea went back to its own and was since done, and the other stays held.
    const view = viewPoll(groupOf(closed, [idea('loft', { poll_id: 'p1' })], [idea('flat')]), 'p1', 'cy', [idea('tapas', { list_id: 'l2' })]);
    expect(view).toMatchObject({ closed: true, voted: false, seesPicks: true });
    expect(view?.options.map((o) => o.id)).toEqual(['loft', 'flat', 'tapas']);
  });

  it('has a signed-out person choosing nothing', () => {
    expect(viewPoll(groupOf(polls, held), 'p1', null)).toMatchObject({ voted: false, mine: { first: null, second: null } });
  });

  it('lists the open polls, newest first', () => {
    const three: GroupPolls = {
      polls: [poll('old', { created_at: '2026-12-01T10:00:00Z' }), poll('shut', { created_at: '2026-12-05T10:00:00Z', closed_at: '2026-12-06T10:00:00Z' }), poll('new', { created_at: '2026-12-08T10:00:00Z' })],
      options: [],
      votes: [],
      picks: [],
    };
    expect(openPollViews(groupOf(three, []), 'ann').map((view) => view.poll.id)).toEqual(['new', 'old']);
    expect(openPollViews(groupOf(null, []), 'ann')).toEqual([]);
  });
});

describe('the standings on the page', () => {
  it('fills a bar by the score out of the most it could be', () => {
    expect(barPart(6, 4, 2)).toBe(0.75);
    expect(barPart(3, 4, 1)).toBe(0.75);
    expect(barPart(0, 4, 2)).toBe(0);
    expect(barPart(0, 0, 2)).toBe(0);
    expect(barPart(9, 2, 2)).toBe(1);
  });

  it('splits a score into its number and its word', () => {
    expect(scoreParts(6, 2)).toEqual({ count: '6', word: 'points' });
    expect(scoreParts(1, 2)).toEqual({ count: '1', word: 'point' });
    expect(scoreParts(3, 1)).toEqual({ count: '3', word: 'votes' });
    expect(scoreParts(1, 1)).toEqual({ count: '1', word: 'vote' });
  });

  it('folds away the options nobody picked, once there are several', () => {
    const ids = ['a', 'b', ...Array.from({ length: FOLD_FROM }, (_, at) => `none${at}`)];
    const rows = standing(ids, [{ user_id: 'ann', idea_id: 'a', place: 1 }, { user_id: 'bo', idea_id: 'b', place: 1 }], 1);
    const { shown, folded } = foldUnpicked(rows);
    expect(shown.map((row) => row.ideaId)).toEqual(['a', 'b']);
    expect(folded).toHaveLength(FOLD_FROM);
    expect(foldLabel(folded.length)).toBe(`Show the ${FOLD_FROM} nobody picked`);
  });

  it('shows everything when only a few were not picked, or nothing was', () => {
    const few = standing(['a', 'b', 'c'], [{ user_id: 'ann', idea_id: 'a', place: 1 }], 1);
    expect(foldUnpicked(few)).toEqual({ shown: few, folded: [] });
    const none = standing(['a', 'b', 'c', 'd', 'e', 'f'], [], 1);
    expect(foldUnpicked(none).shown).toHaveLength(6);
    expect(foldUnpicked(none).folded).toEqual([]);
  });

  it('counts an option as ahead only once someone has picked it', () => {
    const none = standing(['a', 'b'], [], 1);
    expect(none.map(isAhead)).toEqual([false, false]);
    const one = standing(['a', 'b'], [{ user_id: 'ann', idea_id: 'b', place: 1 }], 1);
    expect(one.map((row) => [row.ideaId, isAhead(row)])).toEqual([
      ['b', true],
      ['a', false],
    ]);
  });

  it('says who asked and how many have voted', () => {
    expect(askedLine('you', 3, 5)).toBe('Asked by you · 3 of 5 voted');
    expect(askedLine(null, 0, 2)).toBe('0 of 2 voted');
  });

  it('says who the poll is waiting on', () => {
    expect(waitingLine([])).toBeNull();
    expect(waitingLine(['Mom'])).toBe('Waiting on Mom');
    expect(waitingLine(['Mom', 'Dad'])).toBe('Waiting on Mom and Dad');
    expect(waitingLine(['Mom', 'Dad', 'Ana', 'Bo'])).toBe('Waiting on Mom, Dad and 2 more');
  });

  it('says who was nudged, and does not say why someone was not', () => {
    expect(nudgedLine([])).toBe('Nobody new to nudge. People are nudged about a poll once a day at most.');
    expect(nudgedLine(['Mom'])).toBe('Nudged Mom.');
    expect(nudgedLine(['Mom', 'Dad'])).toBe('Nudged Mom and Dad.');
    expect(nudgedLine(['Mom', 'Dad', 'Ana'])).toBe('Nudged 3 people.');
  });
});

describe('what closing a poll asks', () => {
  const options = [idea('loft'), idea('flat'), idea('studio')];
  const ask = (picks: { user_id: string; idea_id: string; place: number }[], more: { seesPicks?: boolean; votedCount?: number } = {}) =>
    closeAsk({ options, standing: standing(['loft', 'flat', 'studio'], picks, 2), seesPicks: more.seesPicks ?? true, votedCount: more.votedCount ?? new Set(picks.map((p) => p.user_id)).size, ballots: new Set(picks.map((p) => p.user_id)).size });

  it('names the winner when one option is ahead', () => {
    const asked = ask([
      { user_id: 'ann', idea_id: 'flat', place: 1 },
      { user_id: 'bo', idea_id: 'flat', place: 1 },
      { user_id: 'bo', idea_id: 'loft', place: 2 },
    ]);
    expect(asked).toMatchObject({ kind: 'leader', score: 4 });
    expect(asked.kind === 'leader' ? asked.winner.id : null).toBe('flat');
  });

  it('offers the tied options when the top is a tie', () => {
    const asked = ask([
      { user_id: 'ann', idea_id: 'flat', place: 1 },
      { user_id: 'bo', idea_id: 'loft', place: 1 },
    ]);
    expect(asked.kind === 'tie' ? asked.tied.map((i) => i.id) : null).toEqual(['loft', 'flat']);
  });

  it('closes with no winner when nobody has voted', () => {
    expect(ask([])).toEqual({ kind: 'nobody' });
    expect(ask([], { seesPicks: false })).toEqual({ kind: 'nobody' });
  });

  it('cannot say how it stands to someone who has not voted while others have', () => {
    expect(ask([], { seesPicks: false, votedCount: 2 })).toEqual({ kind: 'unseen' });
  });

  it('says what wins, and who has not voted', () => {
    expect(winsLine('Garden flat', 8, 2)).toBe('Garden flat wins with 8 points.');
    expect(winsLine('Garden flat', 1, 1)).toBe('Garden flat wins with 1 vote.');
    expect(notVotedLine([])).toBeNull();
    expect(notVotedLine(['Mom'])).toBe("Mom hasn't voted yet.");
    expect(notVotedLine(['Mom', 'Dad'])).toBe("Mom and Dad haven't voted yet.");
    expect(notVotedLine(['Mom', 'Dad', 'Ana'])).toBe("3 people haven't voted yet.");
  });
});
