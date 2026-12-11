import type { GroupData, Idea, Member } from '../data';
import {
  askedLine,
  barPart,
  closeAsk,
  closedLine,
  closedParts,
  closeRefusal,
  deleteAsk,
  dropOptionsLabel,
  foldLabel,
  foldUnpicked,
  FOLD_FROM,
  isAhead,
  keepOptionsLabel,
  madeHeld,
  notVotedLine,
  nowOnLine,
  nudgedLine,
  openPollViews,
  optionAbout,
  othersHeading,
  othersNote,
  newPollPage,
  NO_OPEN_POLLS,
  openPollsSays,
  pastPolls,
  pickedByLine,
  pollMenu,
  POLLS_INTRO,
  removedLine,
  scoreParts,
  START_A_POLL,
  undoLine,
  undoMinutesLeft,
  viewPoll,
  waitingLine,
  winsLine,
  wonLine,
} from '../poll-page';
import { QUESTION_MAX, standing, type GroupPolls, type Poll, type PollOption, type PollPick } from '../polls';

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

describe('why a poll did not close', () => {
  it('tells someone who cannot see the standings to vote before choosing between tied options', () => {
    expect(closeRefusal('It is a tie. Choose which one wins.', false)).toBe('It is a tie, so someone has to choose which one wins. Vote first, and you can choose.');
    // Someone who can see them is shown the tied options instead, so the sentence is passed on as it is.
    expect(closeRefusal('It is a tie. Choose which one wins.', true)).toBe('It is a tie. Choose which one wins.');
  });

  it('passes on whatever else the database said, and has words when it said nothing', () => {
    expect(closeRefusal('That poll is already closed', true)).toBe('That poll is already closed');
    expect(closeRefusal('', true)).toBe('Could not close the poll. Try again.');
    expect(closeRefusal(null, false)).toBe('Could not close the poll. Try again.');
  });
});

describe('a closed poll', () => {
  // Flat won. Loft was made for the poll and is still with it. Tapas was borrowed and is back on its list.
  const closed = poll('p1', { closed_at: '2026-12-09T12:00:00Z', closed_by: 'bo', winner_idea: 'flat', winner_title: 'flat' });
  const polls: GroupPolls = {
    polls: [closed],
    options: [option('p1', 'loft', 1), option('p1', 'flat', 2), option('p1', 'tapas', 3, false)],
    votes: [
      { poll_id: 'p1', user_id: 'ann' },
      { poll_id: 'p1', user_id: 'bo' },
    ],
    picks: [pick('p1', 'ann', 'flat', 1), pick('p1', 'ann', 'loft', 2), pick('p1', 'bo', 'flat', 1), pick('p1', 'bo', 'tapas', 2)],
  };
  const group = groupOf(polls, [idea('loft', { poll_id: 'p1' })], [idea('flat', { group_pick_at: '2026-12-09T12:00:00Z' }), idea('tapas', { list_id: 'l2' })]);

  it('says who closed it and how many voted', () => {
    expect(closedLine('stef', 5, 5)).toBe('Closed by stef · 5 of 5 voted');
    expect(closedLine(null, 2, 3)).toBe('Closed · 2 of 3 voted');
  });

  it('knows which options it still holds', () => {
    const view = viewPoll(group, 'p1', 'cy');
    expect([...(view?.held ?? [])]).toEqual(['loft']);
    expect([...(view?.finished ?? [])]).toEqual([]);
    expect(madeHeld(view!).map((o) => o.id)).toEqual(['loft']);
  });

  it('splits into the winner and the rest, in order', () => {
    const parts = closedParts(viewPoll(group, 'p1', 'cy')!);
    expect(parts.winner?.id).toBe('flat');
    expect(parts.winnerTitle).toBe('flat');
    expect(parts.won).toMatchObject({ score: 4, firsts: 2, place: 1 });
    expect(parts.others.map((row) => [row.ideaId, row.place])).toEqual([
      ['loft', 2],
      ['tapas', 2],
    ]);
  });

  it('keeps the winner as the one chosen, when the top was a tie', () => {
    const tied: GroupPolls = { ...polls, polls: [{ ...closed, winner_idea: 'loft', winner_title: 'loft' }], picks: [pick('p1', 'ann', 'flat', 1), pick('p1', 'bo', 'loft', 1)] };
    const parts = closedParts(viewPoll(groupOf(tied, [], [idea('loft'), idea('flat'), idea('tapas')]), 'p1', 'ann')!);
    expect(parts.winner?.id).toBe('loft');
    expect(parts.others.map((row) => row.ideaId)).toEqual(['flat', 'tapas']);
  });

  it('still names a winner whose idea has since been deleted', () => {
    const gone: GroupPolls = { ...polls, polls: [{ ...closed, winner_idea: null, winner_title: 'Garden flat' }], options: polls.options.filter((o) => o.idea_id !== 'flat'), picks: polls.picks.filter((p) => p.idea_id !== 'flat') };
    const parts = closedParts(viewPoll(groupOf(gone, [idea('loft', { poll_id: 'p1' })], [idea('tapas')]), 'p1', 'ann')!);
    expect(parts).toMatchObject({ winner: null, winnerTitle: 'Garden flat', won: null });
    expect(parts.others.map((row) => row.ideaId)).toEqual(['loft', 'tapas']);
  });

  it('has no winner when nobody voted', () => {
    const none: GroupPolls = { ...polls, polls: [{ ...closed, winner_idea: null, winner_title: null }], votes: [], picks: [] };
    const parts = closedParts(viewPoll(groupOf(none, [idea('loft', { poll_id: 'p1' }), idea('flat', { poll_id: 'p1' })], [idea('tapas')]), 'p1', 'ann')!);
    expect(parts).toMatchObject({ winner: null, winnerTitle: null, won: null });
    expect(parts.others).toHaveLength(3);
  });

  it('marks an option the group has since done', () => {
    const view = viewPoll(groupOf(polls, [idea('loft', { poll_id: 'p1' })], [idea('tapas')]), 'p1', 'ann', [idea('flat')]);
    expect([...(view?.finished ?? [])]).toEqual(['flat']);
  });

  it('says how the winner did, and where it is now', () => {
    expect(wonLine({ score: 8, firsts: 3 }, 2)).toBe('8 points · 3 first choices');
    expect(wonLine({ score: 2, firsts: 1 }, 2)).toBe('2 points · 1 first choice');
    expect(wonLine({ score: 3, firsts: 3 }, 1)).toBe('3 votes');
    expect(nowOnLine('Barcelona', false)).toBe('Now on your Barcelona list');
    expect(nowOnLine(' ', false)).toBeNull();
    expect(nowOnLine(null, false)).toBeNull();
    expect(nowOnLine('Barcelona', true)).toBe('You have done this one');
  });

  it('heads the rest, and says what became of them', () => {
    expect(othersHeading(24, true)).toBe('The other 24');
    expect(othersHeading(1, true)).toBe('The other one');
    expect(othersHeading(3, false)).toBe('The options');
    expect(othersHeading(1, false)).toBe('The option');
    expect(othersNote(24, 0)).toBe('They stay here with the poll, off your lists. Open one to put it on a list.');
    expect(othersNote(1, 0)).toBe('It stays here with the poll, off your lists. Open it to put it on a list.');
    expect(othersNote(0, 2)).toBe('They are back on their lists.');
    expect(othersNote(0, 1)).toBe('It is back on its list.');
    expect(othersNote(2, 1)).toBe('The ones made for this poll stay here, off your lists. Open one to put it on a list. The rest are on your lists.');
    expect(othersNote(0, 0)).toBeNull();
  });

  it('counts down the minutes left to undo, and stops at none', () => {
    const closedAt = '2026-12-09T12:00:00Z';
    expect(undoMinutesLeft(closedAt, new Date('2026-12-09T12:00:01Z'))).toBe(10);
    expect(undoMinutesLeft(closedAt, new Date('2026-12-09T12:04:30Z'))).toBe(6);
    expect(undoMinutesLeft(closedAt, new Date('2026-12-09T12:09:59Z'))).toBe(1);
    expect(undoMinutesLeft(closedAt, new Date('2026-12-09T12:10:00Z'))).toBe(0);
    expect(undoMinutesLeft(closedAt, new Date('2026-12-10T12:00:00Z'))).toBe(0);
    // A phone whose clock runs behind the database's never promises more than the ten minutes.
    expect(undoMinutesLeft(closedAt, new Date('2026-12-09T11:58:00Z'))).toBe(10);
    expect(undoMinutesLeft(null, new Date('2026-12-09T12:00:00Z'))).toBe(0);
    expect(undoLine(8)).toBe('For 8 more minutes. Everything goes back as it was, votes included.');
    expect(undoLine(1)).toBe('For 1 more minute. Everything goes back as it was, votes included.');
  });
});

describe("a poll's menu", () => {
  const held = [idea('loft', { poll_id: 'p1' }), idea('flat', { poll_id: 'p1' })];
  const open: GroupPolls = { polls: [poll('p1')], options: [option('p1', 'loft', 1), option('p1', 'flat', 2)], votes: [], picks: [] };

  it('lets anyone change, add to, close and delete an open poll, and anyone but its starter report it', () => {
    const view = viewPoll(groupOf(open, held), 'p1', 'bo')!;
    expect(pollMenu(view, 'bo')).toEqual({ rename: true, add: true, close: true, remove: true, report: true });
    expect(pollMenu(view, 'ann')).toEqual({ rename: true, add: true, close: true, remove: true, report: false });
    expect(pollMenu(view, null).report).toBe(false);
  });

  it('offers no more options once the poll is full', () => {
    const many = Array.from({ length: 30 }, (_, n) => `o${n}`);
    const full: GroupPolls = { ...open, options: many.map((id, n) => option('p1', id, n)) };
    const view = viewPoll(groupOf(full, many.map((id) => idea(id, { poll_id: 'p1' }))), 'p1', 'bo')!;
    expect(pollMenu(view, 'bo').add).toBe(false);
  });

  it('leaves a closed poll only deleting and reporting', () => {
    const shut: GroupPolls = { ...open, polls: [poll('p1', { closed_at: '2026-12-09T12:00:00Z', started_by: null })] };
    const view = viewPoll(groupOf(shut, held), 'p1', 'bo')!;
    expect(pollMenu(view, 'bo')).toEqual({ rename: false, add: false, close: false, remove: true, report: true });
  });
});

describe('what deleting a poll asks', () => {
  const mixed: GroupPolls = { polls: [poll('p1')], options: [option('p1', 'loft', 1), option('p1', 'flat', 2), option('p1', 'tapas', 3, false)], votes: [], picks: [] };
  const held = [idea('loft', { poll_id: 'p1' }), idea('flat', { poll_id: 'p1' }), idea('tapas', { poll_id: 'p1' })];

  it('gives two choices when the poll holds options made for it', () => {
    const ask = deleteAsk(viewPoll(groupOf(mixed, held), 'p1', 'ann')!, ' Barcelona ');
    expect(ask.kind).toBe('made');
    expect(ask.kind === 'made' && ask.options.map((o) => o.id)).toEqual(['loft', 'flat']);
    expect(ask.kind === 'made' && ask.listName).toBe('Barcelona');
    expect(keepOptionsLabel(2, 'Barcelona')).toBe('Put the 2 options on the Barcelona list, then delete the poll');
    expect(keepOptionsLabel(1, null)).toBe('Put the option on the list, then delete the poll');
    expect(dropOptionsLabel(2)).toBe('Delete the poll and its 2 options');
    expect(dropOptionsLabel(1)).toBe('Delete the poll and its option');
  });

  it('gives one when it holds only ideas from lists', () => {
    const borrowed: GroupPolls = { ...mixed, options: [option('p1', 'loft', 1, false), option('p1', 'tapas', 2, false)] };
    const ask = deleteAsk(viewPoll(groupOf(borrowed, held), 'p1', 'ann')!, 'Barcelona');
    expect(ask).toEqual({ kind: 'plain', says: "Its ideas go back to their lists. Everyone's votes go with the poll." });
  });

  it('never touches a winner that is already on a list', () => {
    const shut: GroupPolls = { ...mixed, polls: [poll('p1', { closed_at: '2026-12-09T12:00:00Z', winner_idea: 'flat', winner_title: 'flat' })] };
    // Flat won and is on its list. Loft is still with the poll. Tapas went back.
    const some = deleteAsk(viewPoll(groupOf(shut, [idea('loft', { poll_id: 'p1' })], [idea('flat'), idea('tapas')]), 'p1', 'ann')!, 'Barcelona');
    expect(some.kind === 'made' && some.options.map((o) => o.id)).toEqual(['loft']);
    // Once loft has been put on a list too, the poll holds nothing.
    const none = deleteAsk(viewPoll(groupOf(shut, [], [idea('loft'), idea('flat'), idea('tapas')]), 'p1', 'ann')!, 'Barcelona');
    expect(none).toEqual({ kind: 'plain', says: 'The winner stays on its list and keeps its Group pick label. The votes go with the poll.' });
  });
});

describe('taking one option out of an open poll', () => {
  it('says how many people picked it', () => {
    expect(pickedByLine(0)).toBeNull();
    expect(pickedByLine(1)).toBe('1 person picked it.');
    expect(pickedByLine(3)).toBe('3 people picked it.');
  });

  it('says what became of it afterwards', () => {
    expect(removedLine('Loft', true, 0)).toBe('Loft was deleted.');
    expect(removedLine('Loft', true, 2)).toBe('Loft was deleted. 2 people had picked it.');
    expect(removedLine('Tapas tour', false, 1)).toBe('Tapas tour is back on its list. 1 person had picked it.');
    expect(removedLine('Tapas tour', false, 0)).toBe('Tapas tour is back on its list.');
  });
});

describe('past polls', () => {
  it('lists the closed ones, the one closed last first, with what won and when', () => {
    const now = new Date(2026, 11, 9, 15, 0);
    const at = (day: number) => new Date(2026, 11, day, 12, 0).toISOString();
    const list = pastPolls(
      [
        poll('open'),
        poll('old', { question: 'Which film?', closed_at: at(1), winner_idea: 'f', winner_title: 'Paddington' }),
        poll('new', { closed_at: at(9), winner_idea: 'flat', winner_title: 'Garden flat' }),
        poll('mid', { question: 'Where to eat?', closed_at: at(8), winner_idea: null, winner_title: null }),
      ],
      now,
    );
    expect(list).toEqual([
      { id: 'new', question: 'Where do we stay?', won: 'Garden flat won', when: 'Closed today', winner: 'Garden flat', line: 'Garden flat won · today', tail: 'won · today' },
      { id: 'mid', question: 'Where to eat?', won: 'No winner', when: 'Closed yesterday', winner: null, line: 'No winner · closed yesterday', tail: '' },
      { id: 'old', question: 'Which film?', won: 'Paddington won', when: 'Closed Tue 1 Dec', winner: 'Paddington', line: 'Paddington won · Tue 1 Dec', tail: 'won · Tue 1 Dec' },
    ]);
  });

  it('is empty for a group with no closed poll', () => {
    expect(pastPolls([poll('open')], new Date(2026, 11, 9))).toEqual([]);
    expect(pastPolls([], new Date(2026, 11, 9))).toEqual([]);
  });
});

describe('the Polls page', () => {
  it('tells a group that has never had a poll what one is for, in the words of the design', () => {
    expect(POLLS_INTRO.title).toBe("Can't agree? Ask everyone.");
    expect(POLLS_INTRO.words).toBe('Put a few options to a vote. Everyone picks a favorite, and the winner goes on your list.');
    expect(POLLS_INTRO.startFrom).toBe('Start from one of these');
    expect(START_A_POLL).toBe('Start a poll');
  });

  it('offers three questions to start from, each short enough to be a question', () => {
    expect(POLLS_INTRO.starters).toEqual(['Where do we stay?', 'Which restaurant?', 'What do we watch?']);
    for (const question of POLLS_INTRO.starters) {
      expect(question.length).toBeLessThanOrEqual(QUESTION_MAX);
      expect(question).toMatch(/\?$/);
    }
  });

  it('draws a made-up poll of three options, asking one of those questions', () => {
    expect(POLLS_INTRO.starters).toContain(POLLS_INTRO.picture.question);
    expect(POLLS_INTRO.picture.options).toHaveLength(3);
  });

  it('uses plain words, with no long dashes', () => {
    const all = [POLLS_INTRO.title, POLLS_INTRO.words, POLLS_INTRO.startFrom, ...POLLS_INTRO.starters, POLLS_INTRO.picture.question, ...POLLS_INTRO.picture.options, START_A_POLL, NO_OPEN_POLLS];
    for (const words of all) expect(words).not.toMatch(/[\u2013\u2014]/);
  });

  it('counts the open polls for a screen reader', () => {
    expect(openPollsSays(1)).toBe('1 open poll');
    expect(openPollsSays(2)).toBe('2 open polls');
    expect(NO_OPEN_POLLS).toBe('No open polls');
  });

  it('opens a new poll plain, or with a question filled in, or with the list its winner goes on', () => {
    expect(newPollPage()).toBe('new-poll');
    expect(newPollPage({ question: null, listId: null })).toBe('new-poll');
    expect(newPollPage({ listId: 'list-1' })).toBe('new-poll?list=list-1');
    expect(newPollPage({ question: 'Where do we stay?' })).toBe('new-poll?question=Where%20do%20we%20stay%3F');
    expect(newPollPage({ question: 'Tea & cake?', listId: 'list-1' })).toBe('new-poll?list=list-1&question=Tea%20%26%20cake%3F');
  });

  it('hands every question it offers over whole', () => {
    for (const question of POLLS_INTRO.starters) {
      const asked = new URLSearchParams(newPollPage({ question }).split('?')[1]).get('question');
      expect(asked).toBe(question);
    }
  });
});
