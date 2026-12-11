import type { Member } from '../data';
import { closedParts, viewPoll } from '../poll-page';
import { HELP_SAYS, HELP_TITLE, helpButton } from '../help-pick';
import { OPTIONS_MIN, winnerOf } from '../polls';
import { STARTER_LISTS } from '../theme';
import { KEEP_GOING, PRACTICE_IDEAS, PRACTICE_ME, practiceFriends, practiceIdeaId, practiceLists } from '../tour';
import {
  hasVotedAt,
  isClosedAt,
  POLL_BUTTONS,
  POLL_OPTIONS,
  POLL_RECAP,
  POLL_STAGES,
  POLL_START,
  POLL_STEP_COUNT,
  pollAfter,
  pollSays,
  pollStepLine,
  pollStepsDone,
  PRACTICE_POLL,
  PRACTICE_QUESTION,
  practicePollGroup,
  practiceUndecided,
  type PollMove,
  type PollPractice,
  type PollStage,
} from '../tour-poll';

const NOW = new Date(2026, 11, 1, 15, 30);
const TACOS = practiceIdeaId(PRACTICE_IDEAS[0].key);
const BEACH = practiceIdeaId(PRACTICE_IDEAS[1].key);

/** The pretend group: the newcomer first, then the two friends, as the round draws them. */
const PEOPLE: Member[] = [
  { user_id: PRACTICE_ME, name: 'Robin', color: '#111111', photo: null },
  ...practiceFriends().map((name) => ({ user_id: name, name, color: '#222222', photo: null })),
];

/** The taps that go through the whole practice poll, in order. */
const TAPS: PollMove[] = [{ do: 'pick' }, { do: 'ask' }, { do: 'start' }, { do: 'vote', idea: TACOS }, { do: 'save' }, { do: 'close' }, { do: 'seen' }];

/** The practice poll as it stands at a stage, having tapped through everything before it. */
function pollAt(stage: PollStage): PollPractice {
  let round = POLL_START;
  for (const tap of TAPS) {
    if (round.at === stage) break;
    round = pollAfter(round, tap);
  }
  expect(round.at).toBe(stage);
  return round;
}

/** The pretend poll at a stage, as the code that draws a real poll reads it. */
function viewAt(stage: PollStage) {
  const view = viewPoll(practicePollGroup(pollAt(stage), PEOPLE, NOW), PRACTICE_POLL, PRACTICE_ME);
  if (!view) throw new Error('the pretend poll is not there');
  return view;
}

describe('going through the practice poll', () => {
  it('starts at the foot of a group, with nothing chosen', () => {
    expect(POLL_START).toEqual({ at: 'pick', choice: null });
    expect(POLL_STAGES[0]).toBe('pick');
  });

  it('takes one tap for each stage, in order, to the last page', () => {
    let round = POLL_START;
    const seen: PollStage[] = [round.at];
    for (const tap of TAPS) {
      round = pollAfter(round, tap);
      seen.push(round.at);
    }
    expect(seen).toEqual([...POLL_STAGES]);
  });

  it('ignores a tap that does not belong to the stage on show', () => {
    for (const stage of POLL_STAGES) {
      const round = pollAt(stage);
      const next = TAPS[POLL_STAGES.indexOf(stage)];
      for (const tap of TAPS) {
        if (tap === next) continue;
        // Marking another option while one is marked is the one tap that is not the next and still counts.
        if (tap.do === 'vote' && (stage === 'vote' || stage === 'save')) continue;
        expect(pollAfter(round, tap)).toBe(round);
      }
    }
  });

  it('cannot be hurried past a stage by tapping twice', () => {
    for (const tap of TAPS) {
      const before = pollAt(POLL_STAGES[TAPS.indexOf(tap)]);
      const once = pollAfter(before, tap);
      expect(pollAfter(once, tap)).toBe(once);
    }
  });

  it('moves the mark to another option until the vote is saved', () => {
    const marked = pollAt('save');
    expect(marked.choice).toBe(TACOS);
    const moved = pollAfter(marked, { do: 'vote', idea: BEACH });
    expect(moved).toEqual({ at: 'save', choice: BEACH });
    expect(pollAfter(pollAfter(moved, { do: 'save' }), { do: 'vote', idea: TACOS }).choice).toBe(BEACH);
  });

  it('does not take a vote for something that is not an option', () => {
    const round = pollAt('vote');
    expect(pollAfter(round, { do: 'vote', idea: 'something-else' })).toBe(round);
  });

  it('has nothing to save until an option is marked', () => {
    const round = pollAt('vote');
    expect(pollAfter(round, { do: 'save' })).toBe(round);
  });

  it('goes back a stage at a time, from the last page to the first', () => {
    let round = pollAt('end');
    const seen: PollStage[] = [round.at];
    for (let i = 0; i < POLL_STAGES.length; i++) {
      const back = pollAfter(round, { do: 'back' });
      if (back === round) break;
      round = back;
      seen.push(round.at);
    }
    expect(seen).toEqual([...POLL_STAGES].reverse());
    expect(round).toEqual(POLL_START);
    expect(pollAfter(round, { do: 'back' })).toBe(round);
  });

  it('takes the mark off when going back from saving, and keeps the vote when going back from closing', () => {
    expect(pollAfter(pollAt('save'), { do: 'back' })).toEqual({ at: 'vote', choice: null });
    expect(pollAfter(pollAt('close'), { do: 'back' })).toEqual({ at: 'save', choice: TACOS });
    expect(pollAfter(pollAt('won'), { do: 'back' })).toEqual({ at: 'close', choice: TACOS });
  });
});

describe('the steps a person counts in the practice poll', () => {
  it('are four, and never go down along the way', () => {
    expect(POLL_STEP_COUNT).toBe(4);
    const done = POLL_STAGES.map(pollStepsDone);
    expect(done[0]).toBe(0);
    expect(done[done.length - 1]).toBe(POLL_STEP_COUNT);
    for (let i = 1; i < done.length; i++) expect(done[i]).toBeGreaterThanOrEqual(done[i - 1]);
  });

  it('count the two taps that find a poll as one step, and so with voting and closing', () => {
    expect(pollStepsDone('pick')).toBe(pollStepsDone('ask'));
    expect(pollStepsDone('vote')).toBe(pollStepsDone('save'));
    expect(pollStepsDone('close')).toBe(pollStepsDone('won'));
  });

  it('are said in words', () => {
    expect(pollStepLine('pick')).toBe('Step 1 of 4');
    expect(pollStepLine('start')).toBe('Step 2 of 4');
    expect(pollStepLine('save')).toBe('Step 3 of 4');
    expect(pollStepLine('won')).toBe('Step 4 of 4');
    expect(pollStepLine('end')).toBe('All 4 steps done');
  });
});

describe('the words over each step of the practice poll', () => {
  it('are a short title and a sentence or two', () => {
    for (const stage of POLL_STAGES) {
      for (const idea of POLL_OPTIONS) {
        const round = { ...pollAt(stage), choice: stage === 'pick' || stage === 'ask' || stage === 'start' || stage === 'vote' ? null : practiceIdeaId(idea.key) };
        const says = pollSays(round);
        expect(says.title.length).toBeGreaterThan(0);
        // A title longer than this wraps on a small phone.
        expect(says.title.length).toBeLessThanOrEqual(18);
        expect(says.words.length).toBeGreaterThan(20);
        expect(says.words.length).toBeLessThanOrEqual(150);
      }
    }
  });

  it('say the one thing to tap at every stage that waits for a tap', () => {
    for (const stage of POLL_STAGES) {
      const says = pollSays(pollAt(stage));
      if (stage === 'end') expect(says.tap).toBeNull();
      else expect(says.tap).toMatch(/^Tap /);
    }
  });

  it('name each button exactly as the button is labelled', () => {
    expect(pollSays(pollAt('pick')).tap).toBe(`Tap ${POLL_BUTTONS.pick}`);
    expect(pollSays(pollAt('ask')).tap).toBe(`Tap ${POLL_BUTTONS.ask}`);
    expect(pollSays(pollAt('start')).tap).toBe(`Tap ${POLL_BUTTONS.start}`);
    expect(pollSays(pollAt('save')).tap).toBe(`Tap ${POLL_BUTTONS.save}`);
    expect(pollSays(pollAt('close')).tap).toBe(`Tap ${POLL_BUTTONS.close}`);
    expect(pollSays(pollAt('won')).tap).toContain(KEEP_GOING);
  });

  it('use the same words for the buttons as a real group does', () => {
    expect(POLL_BUTTONS).toEqual({ pick: 'Help us pick', ask: 'Ask everyone', start: 'Start the poll', save: 'Save my vote', change: 'Change my vote', close: 'Close the poll' });
  });

  it('take the first two from the button at the foot of a group and the row on its sheet', () => {
    expect(POLL_BUTTONS.pick).toBe(HELP_TITLE);
    expect(POLL_BUTTONS.pick).toBe(helpButton(['surprise', 'poll']));
    expect(POLL_BUTTONS.ask).toBe(HELP_SAYS.poll.title);
  });

  it('say what the other way on the sheet does, by its name', () => {
    expect(pollSays(pollAt('ask')).words).toContain(HELP_SAYS.surprise.title);
    expect(pollSays(pollAt('ask')).words).toContain(`${POLL_BUTTONS.ask} starts a poll`);
  });

  it('say where a poll starts in a real group', () => {
    expect(pollSays(pollAt('pick')).words).toContain(POLL_BUTTONS.pick);
    expect(POLL_RECAP[0].words).toContain(POLL_BUTTONS.pick);
  });

  it('name the two friends, and the option that was chosen', () => {
    for (const friend of practiceFriends()) expect(pollSays(pollAt('vote')).words).toContain(friend);
    expect(pollSays(pollAt('vote'), ['Sam', 'Leo']).words).toContain('Sam and Leo have voted');
    expect(pollSays(pollAt('close')).words).toContain(PRACTICE_IDEAS[0].title);
    expect(pollSays(pollAt('won')).title).toBe(`${PRACTICE_IDEAS[0].title} won`);
  });

  it('never ask anyone to press Next, and have no long dashes', () => {
    for (const stage of POLL_STAGES) {
      const says = pollSays(pollAt(stage));
      const all = `${says.title} ${says.words} ${says.tap ?? ''}`;
      expect(all).not.toMatch(/\bnext\b/i);
      expect(all).not.toMatch(/[—–]/);
    }
  });

  it('end by going over the four steps again', () => {
    expect(POLL_RECAP).toHaveLength(POLL_STEP_COUNT);
    for (const line of POLL_RECAP) {
      expect(line.title.length).toBeGreaterThan(0);
      expect(line.words.length).toBeLessThanOrEqual(70);
      expect(`${line.title} ${line.words}`).not.toMatch(/[—–]/);
    }
  });
});

describe("the pretend poll, as the app's own pages are given it", () => {
  it('asks a question, with enough options to be a poll', () => {
    expect(PRACTICE_QUESTION.length).toBeGreaterThan(5);
    expect(PRACTICE_QUESTION.length).toBeLessThanOrEqual(40);
    expect(POLL_OPTIONS.length).toBeGreaterThanOrEqual(OPTIONS_MIN);
    const view = viewAt('vote');
    expect(view.poll.question).toBe(PRACTICE_QUESTION);
    expect(view.options.map((idea) => idea.title)).toEqual(POLL_OPTIONS.map((idea) => idea.title));
    expect(view.each).toBe(1);
  });

  it('keeps its options on lists the pretend group has', () => {
    const lists = practiceLists().map((list) => list.id);
    expect(practiceLists().map((list) => list.name)).toEqual([...STARTER_LISTS]);
    for (const idea of viewAt('vote').options) expect(lists).toContain(idea.list_id);
  });

  it('has the two friends voted from the start, and hides what they chose', () => {
    for (const stage of ['vote', 'save'] as const) {
      const view = viewAt(stage);
      expect(view.closed).toBe(false);
      expect(view.voted).toBe(false);
      expect(view.seesPicks).toBe(false);
      expect(view.votedCount).toBe(2);
      expect(view.of).toBe(3);
      expect(view.waiting.map((member) => member.user_id)).toEqual([PRACTICE_ME]);
      expect(view.ballots).toBe(0);
      expect(view.standing.every((row) => row.score === 0)).toBe(true);
    }
  });

  it('holds its options while it is open, so they are on no list', () => {
    const group = practicePollGroup(pollAt('vote'), PEOPLE, NOW);
    expect(group.ideas).toEqual([]);
    expect(group.held).toHaveLength(POLL_OPTIONS.length);
    expect(viewAt('vote').held.size).toBe(POLL_OPTIONS.length);
  });

  it('shows how it stands once the vote is saved, with the choice ahead by one', () => {
    const view = viewAt('close');
    expect(view.voted).toBe(true);
    expect(view.seesPicks).toBe(true);
    expect(view.votedCount).toBe(3);
    expect(view.waiting).toEqual([]);
    expect(view.mine.first).toBe(TACOS);
    expect(view.ballots).toBe(3);
    expect(view.standing.map((row) => row.score)).toEqual([2, 1, 0]);
    expect(winnerOf(view.standing)?.ideaId).toBe(TACOS);
  });

  it('lets whichever option is chosen win', () => {
    for (const idea of POLL_OPTIONS) {
      const choice = practiceIdeaId(idea.key);
      const view = viewPoll(practicePollGroup({ at: 'close', choice }, PEOPLE, NOW), PRACTICE_POLL, PRACTICE_ME);
      expect(view && winnerOf(view.standing)?.ideaId).toBe(choice);
      expect(view?.standing.map((row) => row.score)).toEqual([2, 1, 0]);
    }
  });

  it('is closed with the choice as the winner, back on its list as the group pick', () => {
    const group = practicePollGroup(pollAt('won'), PEOPLE, NOW);
    const view = viewAt('won');
    expect(view.closed).toBe(true);
    expect(view.poll.winner_idea).toBe(TACOS);
    expect(view.poll.closed_by).toBe(PRACTICE_ME);
    expect(closedParts(view).winner?.id).toBe(TACOS);
    expect(closedParts(view).others).toHaveLength(POLL_OPTIONS.length - 1);
    // Every option was borrowed from a list, so all of them are back on theirs.
    expect(group.held).toEqual([]);
    expect(group.ideas).toHaveLength(POLL_OPTIONS.length);
    expect(view.held.size).toBe(0);
    expect(group.ideas.filter((idea) => idea.group_pick_at).map((idea) => idea.id)).toEqual([TACOS]);
  });

  it('knows when the vote is in and when the poll is closed', () => {
    expect(POLL_STAGES.filter(hasVotedAt)).toEqual(['close', 'won', 'end']);
    expect(POLL_STAGES.filter(isClosedAt)).toEqual(['won', 'end']);
  });
});

describe("the pretend group's page before there is a poll", () => {
  it('has the three ideas, each added by one of the three and on a list', () => {
    const { ideas } = practiceUndecided(PEOPLE, NOW);
    expect(ideas.map((idea) => idea.title)).toEqual(POLL_OPTIONS.map((idea) => idea.title));
    expect(ideas.map((idea) => idea.added_by)).toEqual(PEOPLE.map((person) => person.user_id));
    for (const idea of ideas) {
      expect(idea.poll_id ?? null).toBeNull();
      expect(idea.planned_for).toBeNull();
    }
  });

  it('has each person in on a different one, which is a group that cannot decide', () => {
    const { ideas, reactions } = practiceUndecided(PEOPLE, NOW);
    expect(reactions).toHaveLength(ideas.length);
    for (const idea of ideas) {
      const votes = reactions.filter((reaction) => reaction.idea_id === idea.id);
      expect(votes).toEqual([{ idea_id: idea.id, user_id: idea.added_by, emoji: '👍' }]);
    }
  });
});
