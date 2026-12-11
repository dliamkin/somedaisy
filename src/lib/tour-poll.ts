// The practice poll: a short practice round of its own, for finding out how a poll works by
// running one. It comes after the basics (src/lib/tour.ts), for anyone who wants it, and can be
// opened by itself from "Redo the tutorial" (src/lib/tour-rounds.ts).
//
// It keeps the rules of the first round. Each step asks for one tap, on a button that glows, and
// the tap is what moves it on. The buttons are the app's own, with the words they have in a real
// group, on the app's own pieces: the pretend poll is handed to the same code that draws a real
// one (`viewPoll` in src/lib/poll-page.ts), so the round shows a poll as a group sees it,
// whatever that comes to look like. Nothing in it is saved or sent anywhere.
//
// What it teaches, in order: where a poll starts (behind "Help us pick" at the foot of a group's
// page, on the sheet of ways to decide), what a poll is made of, that a vote counts once it is
// saved, that what the others chose stays hidden until you have voted, and what closing does.
//
// This file is the rules, with nothing in it that needs a phone. Drawing it is
// src/components/tour-poll.tsx.

import type { GroupData, Idea, Member, Reaction } from './data';
import { HELP_SAYS, HELP_TITLE } from './help-pick';
import type { GroupPolls, Poll, PollPick } from './polls';
import { KEEP_GOING, PRACTICE_IDEAS, PRACTICE_ME, practiceFriends, practiceIdeaId, practiceListId, practiceLists, stepWords, type PracticeIdea } from './tour';

/**
 * Where someone is in the practice poll, in order. "pick" and "ask" are the two taps that lead to
 * a new poll in a real group. "start" is the new poll, filled in. "vote" waits for an option to
 * be marked and "save" for the vote to be saved. "close" shows how the poll stands, and "won" is
 * the closed poll, to look at. "end" is the last page.
 */
export const POLL_STAGES = ['pick', 'ask', 'start', 'vote', 'save', 'close', 'won', 'end'] as const;

export type PollStage = (typeof POLL_STAGES)[number];

export type PollPractice = {
  at: PollStage;
  /** The option that is marked, and from "close" on voted for, by its idea's id. None until one is tapped. */
  choice: string | null;
};

/** How every practice poll starts. */
export const POLL_START: PollPractice = { at: 'pick', choice: null };

/** One tap in the practice poll. "seen" leaves the closed poll. "back" is the arrow at the top. */
export type PollMove = { do: 'pick' } | { do: 'ask' } | { do: 'start' } | { do: 'vote'; idea: string } | { do: 'save' } | { do: 'close' } | { do: 'seen' } | { do: 'back' };

/** What the pretend group is deciding. */
export const PRACTICE_QUESTION = 'What do we do on Saturday?';

/** The id of the pretend poll. */
export const PRACTICE_POLL = 'practice-poll';

/** The options: the three ideas of the first round, borrowed from their lists, as a real poll can borrow ideas. */
export const POLL_OPTIONS: PracticeIdea[] = PRACTICE_IDEAS;

function isOption(ideaId: string): boolean {
  return POLL_OPTIONS.some((idea) => practiceIdeaId(idea.key) === ideaId);
}

/**
 * The practice poll after a tap. A tap that does not belong to the step on show changes nothing,
 * and the very same round is handed back. While an option is marked and not yet saved, a tap on
 * another option moves the mark, as it does in a real poll that asks for one choice. A second tap
 * on the marked one leaves it marked, so tapping twice cannot undo a step. "back" undoes one
 * step, and changes nothing at the first.
 */
export function pollAfter(now: PollPractice, move: PollMove): PollPractice {
  switch (move.do) {
    case 'pick':
      return now.at === 'pick' ? { ...now, at: 'ask' } : now;
    case 'ask':
      return now.at === 'ask' ? { ...now, at: 'start' } : now;
    case 'start':
      return now.at === 'start' ? { at: 'vote', choice: null } : now;
    case 'vote':
      if ((now.at !== 'vote' && now.at !== 'save') || !isOption(move.idea) || now.choice === move.idea) return now;
      return { at: 'save', choice: move.idea };
    case 'save':
      return now.at === 'save' && now.choice ? { ...now, at: 'close' } : now;
    case 'close':
      return now.at === 'close' ? { ...now, at: 'won' } : now;
    case 'seen':
      return now.at === 'won' ? { ...now, at: 'end' } : now;
    case 'back':
      if (now.at === 'ask') return POLL_START;
      if (now.at === 'start') return { ...now, at: 'ask' };
      if (now.at === 'vote') return { at: 'start', choice: null };
      // Back from saving takes the mark off, so another option can be chosen.
      if (now.at === 'save') return { at: 'vote', choice: null };
      // Back from how it stands takes the vote back: it is marked again, and not yet saved.
      if (now.at === 'close') return { ...now, at: 'save' };
      if (now.at === 'won') return { ...now, at: 'close' };
      if (now.at === 'end') return { ...now, at: 'won' };
      return now;
  }
}

/** The practice poll has four steps a person counts: find where a poll starts, start it, vote, close it. */
export const POLL_STEP_COUNT = 4;

/**
 * How many of the four steps are finished. Finding where a poll starts takes two taps, and is
 * one step. So is voting: one tap marks an option, and one saves the vote. So is closing: one tap
 * closes the poll, and one leaves it.
 */
export function pollStepsDone(at: PollStage): number {
  if (at === 'pick' || at === 'ask') return 0;
  if (at === 'start') return 1;
  if (at === 'vote' || at === 'save') return 2;
  if (at === 'close' || at === 'won') return 3;
  return POLL_STEP_COUNT;
}

/** The line beside the bar at the top: which step this is, or that they are all done. */
export function pollStepLine(at: PollStage): string {
  return stepWords(pollStepsDone(at), POLL_STEP_COUNT);
}

/** Whether the newcomer's vote is saved at this stage, which is when they may see what the others chose. */
export function hasVotedAt(at: PollStage): boolean {
  return at === 'close' || at === 'won' || at === 'end';
}

/** Whether the pretend poll is closed at this stage. */
export function isClosedAt(at: PollStage): boolean {
  return at === 'won' || at === 'end';
}

/**
 * What the buttons of the practice poll say: the same words as the buttons of a real group. The
 * first two are the button at the foot of a group's page and the row on the sheet it opens
 * (src/lib/help-pick.ts).
 */
export const POLL_BUTTONS = { pick: HELP_TITLE, ask: HELP_SAYS.poll.title, start: 'Start the poll', save: 'Save my vote', change: 'Change my vote', close: 'Close the poll' } as const;

/** The name of the option that is marked, or that won. */
function choiceTitle(practice: PollPractice): string {
  return POLL_OPTIONS.find((idea) => practiceIdeaId(idea.key) === practice.choice)?.title ?? 'Your choice';
}

/**
 * The words over each step, as in the first round: a short title, a sentence or two that say
 * why, and on a line of its own the one thing to tap, named as the button is labelled.
 */
export function pollSays(practice: PollPractice, friends: [string, string] = practiceFriends()): { title: string; words: string; tap: string | null } {
  const [first, second] = friends;
  const chosen = choiceTitle(practice);
  switch (practice.at) {
    case 'pick':
      return { title: "Can't decide?", words: `A poll lets everyone vote on it. A poll starts from ${POLL_BUTTONS.pick}, at the foot of your group's page.`, tap: `Tap ${POLL_BUTTONS.pick}` };
    case 'ask':
      return { title: 'Put it to a vote', words: `These are the ways to decide. ${HELP_SAYS.surprise.title} lets the daisy choose for you. When your group would rather vote, ${POLL_BUTTONS.ask} starts a poll.`, tap: `Tap ${POLL_BUTTONS.ask}` };
    case 'start':
      return { title: 'Start the poll', words: 'A poll needs a question and at least two options. An option can be new, or an idea from your lists. This one is filled in.', tap: `Tap ${POLL_BUTTONS.start}` };
    case 'vote':
      return { title: 'Vote', words: `${first} and ${second} have voted. What they chose stays hidden until you have voted too.`, tap: 'Tap an option' };
    case 'save':
      return { title: 'Save your vote', words: 'Your choice is marked. It counts once you save it, and you can change it until the poll closes.', tap: `Tap ${POLL_BUTTONS.save}` };
    case 'close':
      return { title: 'Close the poll', words: `Everyone has voted, and ${chosen} is ahead. Anyone in the group can close the poll when it is time.`, tap: `Tap ${POLL_BUTTONS.close}` };
    case 'won':
      return { title: `${chosen} won`, words: 'It is back on its list, marked as the Group pick. Closing can be undone for ten minutes.', tap: `Tap ${KEEP_GOING} when you have looked` };
    case 'end':
      return { title: "That's a poll", words: 'For when your group cannot decide. It works the same way with your own people:', tap: null };
  }
}

/** What the last page lists: the four steps again, each in a line. */
export const POLL_RECAP: { title: string; words: string }[] = [
  { title: 'Start a poll', words: `From ${POLL_BUTTONS.pick}, at the foot of your group's page.` },
  { title: 'Add the options', words: 'Type them, paste links, or pick from your ideas.' },
  { title: 'Everyone votes', words: 'You see how it stands once you have voted.' },
  { title: 'Close it', words: 'The winner goes on its list as the Group pick.' },
];

/** The three ideas as a group would keep them, each on its list. Each of the three people added one, as friends do. */
function optionIdeas(people: Member[], moment: string): Idea[] {
  return POLL_OPTIONS.map((idea, at) => ({
    id: practiceIdeaId(idea.key),
    list_id: practiceListId(idea.list),
    title: idea.title,
    link: null,
    note: null,
    added_by: people[at % Math.max(1, people.length)]?.user_id ?? null,
    planned_for: null,
    created_at: moment,
  }));
}

/**
 * The pretend group's page before there is a poll: the three ideas on their lists, and who is in
 * on which. Each person is in on the one they added and on no other, which is a group that
 * cannot decide. `people` is the pretend group, the newcomer first.
 */
export function practiceUndecided(people: Member[], now: Date): { ideas: Idea[]; reactions: Reaction[] } {
  const ideas = optionIdeas(people, now.toISOString());
  return { ideas, reactions: ideas.flatMap((idea) => (idea.added_by ? [{ idea_id: idea.id, user_id: idea.added_by, emoji: '👍' }] : [])) };
}

/** The parts of a group that a poll's page reads, which is all the pretend group has. */
export type PracticeGroup = Pick<GroupData, 'members' | 'lists' | 'ideas' | 'held' | 'polls'>;

/**
 * The pretend group with its poll, as a real group would have it at this stage, so the round can
 * hand it to the code that draws a real poll (`viewPoll`, and the pieces in
 * src/components/poll-bits.tsx) and never to a copy of it.
 *
 * `people` is the pretend group: the newcomer first, then the two friends. The friends have voted
 * from the start. What they chose is not here until the newcomer's own vote is saved, which is
 * the rule the database keeps for a real poll. The first friend chose what the newcomer chose,
 * and the second chose something else, so the newcomer's choice is ahead by one and wins.
 *
 * While the poll is open it holds its options, so they are in `held` and on no list. Closed, the
 * winner is marked as the group's pick, and all of them are back on their lists, since all were
 * borrowed.
 */
export function practicePollGroup(practice: PollPractice, people: Member[], now: Date): PracticeGroup {
  const moment = now.toISOString();
  const voted = hasVotedAt(practice.at);
  const closed = isClosedAt(practice.at);
  const choice = practice.choice;
  const friends = people.slice(1);
  const options: Idea[] = optionIdeas(people, moment).map((idea) => ({ ...idea, poll_id: closed ? null : PRACTICE_POLL, group_pick_at: closed && idea.id === choice ? moment : null }));
  const other = options.find((idea) => idea.id !== choice)?.id ?? null;
  const pick = (userId: string | undefined, ideaId: string | null): PollPick[] => (userId && ideaId ? [{ poll_id: PRACTICE_POLL, user_id: userId, idea_id: ideaId, place: 1 }] : []);
  const poll: Poll = {
    id: PRACTICE_POLL,
    group_id: 'practice',
    question: PRACTICE_QUESTION,
    picks: 1,
    list_id: practiceListId(POLL_OPTIONS[0].list),
    started_by: PRACTICE_ME,
    created_at: moment,
    closed_at: closed ? moment : null,
    closed_by: closed ? PRACTICE_ME : null,
    winner_idea: closed ? choice : null,
    winner_title: closed ? choiceTitle(practice) : null,
  };
  const polls: GroupPolls = {
    polls: [poll],
    options: options.map((idea, seq) => ({ poll_id: PRACTICE_POLL, idea_id: idea.id, made: false, added_by: PRACTICE_ME, created_at: moment, seq })),
    votes: [...friends.map((friend) => ({ poll_id: PRACTICE_POLL, user_id: friend.user_id })), ...(voted ? [{ poll_id: PRACTICE_POLL, user_id: PRACTICE_ME }] : [])],
    picks: voted && choice ? [...pick(friends[0]?.user_id, choice), ...pick(friends[1]?.user_id, other), ...pick(PRACTICE_ME, choice)] : [],
  };
  return { members: people, lists: practiceLists(), ideas: closed ? options : [], held: closed ? [] : options, polls };
}
