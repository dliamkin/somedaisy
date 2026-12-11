// The practice round: how someone new finds out what SomeDaisy does, by doing it once.
//
// It is a pretend group with two pretend friends, and the newcomer taps the same buttons a real
// group has: add an idea, say "I'm in", pick a day, mark it done, and open the garden. Each step
// asks for one tap, on a button that glows, and the tap is what moves it on. There is no "Next"
// to find. A back arrow at the top goes to the step before, for anyone who wants another look.
// Nothing in it is saved or sent anywhere.
//
// It opens by itself once, the first time a person picks their name, and can be opened again from
// the account screen. "Skip" leaves it at any step.
//
// This round is the basics. Two shorter ones come after it, for anyone who wants them: a practice
// poll (src/lib/tour-poll.ts) and a practice map (src/lib/tour-map.ts). How the three are offered,
// and how one leads to another, is in src/lib/tour-rounds.ts.
//
// This file is the rules, with nothing in it that needs a phone: the steps and their words, what
// each tap leads to, and what is remembered about the round. The remembering is
// src/lib/tour-state.tsx, and drawing it is src/components/tour.tsx.

import { createContext, useContext } from 'react';

import type { Flower, Stage as Grown } from '../garden/plan';
import type { Comment } from './comments';
import type { Idea, List, Reaction } from './data';
import { lookFor, type ListLook } from './looks';
import { daysFromToday, thisSaturday } from './plans';
import { POINTS, type Completion } from './points';
import { STARTER_LISTS } from './theme';

/** An idea offered in the practice round, and the list it would be on. */
export type PracticeIdea = { key: string; title: string; list: string };

/**
 * The ideas a newcomer chooses between. Each is on one of the lists a new group starts with, so
 * it looks the way an idea of that kind looks in a real group.
 */
export const PRACTICE_IDEAS: PracticeIdea[] = [
  { key: 'tacos', title: 'Taco night', list: 'Food' },
  { key: 'beach', title: 'Beach day', list: 'Places' },
  { key: 'movies', title: 'Movie night', list: 'Movies' },
];

/** How a practice idea's list looks: the icon and colour that list has in a group that has changed nothing. */
export function practiceLook(idea: PracticeIdea): ListLook {
  return lookFor({ name: idea.list }, Math.max(0, STARTER_LISTS.indexOf(idea.list)));
}

/** The id a practice idea has wherever the app's own pieces are handed it as an idea. */
export function practiceIdeaId(key: string): string {
  return `practice-${key}`;
}

/**
 * The pretend group's lists: the ones a new group starts with, in their usual order, so each has
 * the icon and colour it has in a group that has changed nothing (`practiceLook` agrees).
 */
export function practiceLists(): List[] {
  return STARTER_LISTS.map((name, position) => ({ id: `practice-list-${position}`, name, position }));
}

/** The id of the pretend group's list of that name. */
export function practiceListId(name: string): string {
  return `practice-list-${Math.max(0, STARTER_LISTS.indexOf(name))}`;
}

/** Who the pretend friends can be. One more than is needed, so nobody practises with a namesake. */
export const FRIEND_NAMES = ['Maya', 'Sam', 'Leo'] as const;

/** The two pretend friends: the first two names that are not the newcomer's own. */
export function practiceFriends(myName?: string | null): [string, string] {
  const mine = (myName ?? '').trim().toLowerCase();
  const [first, second] = FRIEND_NAMES.filter((name) => name.toLowerCase() !== mine);
  return [first, second];
}

/** What the first friend says under the idea. */
export const PRACTICE_COMMENT = "Yes! Let's finally do this";

/** Who the newcomer is in the pretend group. The friends go by their names. */
export const PRACTICE_ME = 'me';

/**
 * The practice idea as a real group would have it, so the round can draw it on the app's own idea
 * card (`IdeaCard`) and not on a copy of one. A copy went out of date each time the card changed.
 *
 * - `idea` has no date until a day is picked, and from then on is a plan, which the round shows
 *   as a group's page does: a small card under "Up next".
 * - `reactions` are the two friends' "I'm in" and, once the newcomer has tapped it, their own.
 * - `latest` is what the first friend said under it.
 * - `now` is the moment to show the card at. Once the idea is a plan, that is the moment the plan
 *   starts: the round pretends the day has come, which is when a real plan says "Now" and its
 *   button reads "We did it!".
 *
 * Null before an idea has been added.
 */
export function practiceCard(
  practice: Practice,
  friends: [string, string],
  now: Date,
): { idea: Idea; reactions: Reaction[]; allIn: boolean; latest: Comment; now: Date } | null {
  if (!practice.idea) return null;
  const id = practiceIdeaId(practice.idea.key);
  const planned = stepsDone(practice.at) >= 3 ? practice.when : null;
  const allIn = practice.at !== 'in';
  return {
    idea: { id, list_id: 'practice', title: practice.idea.title, link: null, note: null, added_by: PRACTICE_ME, planned_for: planned, created_at: now.toISOString() },
    reactions: [...friends, ...(allIn ? [PRACTICE_ME] : [])].map((user_id) => ({ idea_id: id, user_id, emoji: '👍' })),
    allIn,
    latest: { id: 'practice-comment', idea_id: id, user_id: friends[0], body: PRACTICE_COMMENT, created_at: now.toISOString() },
    now: planned ? new Date(planned) : now,
  };
}

/**
 * Where someone is in the round, in order. "add", "in", "plan", "day" and "done" each wait for
 * one tap. "cheer" is the real "You did it" screen. "garden" waits for a tap on the button that
 * opens a group's garden, and "yard" is the pretend group's garden itself, to look round. "end"
 * is the last page, which says what was just learned and leads on.
 */
export const STAGES = ['add', 'in', 'plan', 'day', 'done', 'cheer', 'garden', 'yard', 'end'] as const;

export type Stage = (typeof STAGES)[number];

export type Practice = {
  at: Stage;
  /** The idea that was added. None until one is. */
  idea: PracticeIdea | null;
  /** When it was planned for, as the database would give it. None until a day is picked. */
  when: string | null;
  /** True once this device has turned out unable to draw the garden. Going back then stops at the garden's button. */
  noGarden?: boolean;
};

/** How every round starts. */
export const PRACTICE_START: Practice = { at: 'add', idea: null, when: null };

/**
 * One tap in the round. "back" is the arrow at the top of the round, and the phone's own back
 * button. "seen" leaves the garden: by its button, or with `failed` when the device could not
 * draw it.
 */
export type Move =
  | { do: 'add'; idea: PracticeIdea }
  | { do: 'in' }
  | { do: 'plan' }
  | { do: 'day'; when: Date }
  | { do: 'done' }
  | { do: 'nice' }
  | { do: 'garden' }
  | { do: 'seen'; failed?: boolean }
  | { do: 'back' };

/**
 * The round after a tap. A tap that does not belong to the step on show changes nothing, and the
 * very same round is handed back, so a second tap on the way cannot skip a step. "back" undoes
 * one step, and changes nothing at the first step, where there is nothing before it.
 */
export function practiceAfter(now: Practice, move: Move): Practice {
  switch (move.do) {
    case 'add':
      return now.at === 'add' ? { at: 'in', idea: move.idea, when: null } : now;
    case 'in':
      return now.at === 'in' ? { ...now, at: 'plan' } : now;
    case 'plan':
      return now.at === 'plan' ? { ...now, at: 'day' } : now;
    case 'day':
      return now.at === 'day' && Number.isFinite(move.when.getTime()) ? { ...now, at: 'done', when: move.when.toISOString() } : now;
    case 'done':
      return now.at === 'done' ? { ...now, at: 'cheer' } : now;
    case 'nice':
      return now.at === 'cheer' ? { ...now, at: 'garden' } : now;
    case 'garden':
      return now.at === 'garden' ? { ...now, at: 'yard' } : now;
    case 'seen':
      if (now.at !== 'yard') return now;
      return move.failed ? { ...now, at: 'end', noGarden: true } : { ...now, at: 'end' };
    case 'back':
      if (now.at === 'in') return PRACTICE_START;
      if (now.at === 'plan') return { ...now, at: 'in' };
      if (now.at === 'day') return { ...now, at: 'plan' };
      if (now.at === 'done') return { ...now, at: 'day', when: null };
      if (now.at === 'cheer') return { ...now, at: 'done' };
      // Not back to the celebration: that was a moment, and the step before it is the one to undo.
      if (now.at === 'garden') return { ...now, at: 'done' };
      if (now.at === 'yard') return { ...now, at: 'garden' };
      // From the last page, back into the garden. Where the garden could not be drawn that would
      // come straight back here, so it is the step with the garden's button.
      if (now.at === 'end') return { ...now, at: now.noGarden ? 'garden' : 'yard' };
      return now;
  }
}

/** Whether there is a step before this one to go back to: everywhere but the first. */
export function canGoBack(now: Practice): boolean {
  return practiceAfter(now, { do: 'back' }) !== now;
}

/** What the back arrow at the top of the round is called, for a screen reader. */
export const BACK_A_STEP = 'Back a step';

/** The round has five steps a person counts: add an idea, say you are in, pick a day, do it, see the garden. */
export const STEP_COUNT = 5;

/**
 * How many of the five steps are finished. Picking a day takes two taps, and is one step. So is
 * the garden: one tap opens it, and one leaves it.
 */
export function stepsDone(at: Stage): number {
  if (at === 'add') return 0;
  if (at === 'in') return 1;
  if (at === 'plan' || at === 'day') return 2;
  if (at === 'done' || at === 'cheer') return 3;
  if (at === 'garden' || at === 'yard') return 4;
  return STEP_COUNT;
}

/** The line beside the bar at the top of any round: which step this is, or that they are all done. */
export function stepWords(done: number, of: number): string {
  return done >= of ? `All ${of} steps done` : `Step ${done + 1} of ${of}`;
}

/** That line for this round. */
export function stepLine(at: Stage): string {
  return stepWords(stepsDone(at), STEP_COUNT);
}

/** What the buttons of the practice round say: the same words as the buttons of a real group. */
export const PRACTICE_BUTTONS = { add: 'Add', in: "I'm in", eh: 'Eh', plan: 'Plan it', done: 'We did it!', garden: 'Garden' } as const;

/** The button that leaves the celebration, and the garden: the round's own, since a real group has no such thing. */
export const KEEP_GOING = 'Keep going';

/**
 * The words over each step. The title is what the step is, in a few words, and the sentence under
 * it says why. `tap` is the one thing to do, on a line of its own: it names the button exactly as
 * the button is labelled. The last page asks for nothing, so it has none.
 */
export function practiceSays(practice: Practice, friends: [string, string] = practiceFriends()): { title: string; words: string; tap: string | null } {
  const idea = practice.idea?.title ?? 'Your idea';
  const [first, second] = friends;
  switch (practice.at) {
    case 'add':
      return { title: 'Add an idea', words: 'Think of something you keep saying you will do someday. For this practice, pick one of these.', tap: `Tap ${PRACTICE_BUTTONS.add} on one of them` };
    case 'in':
      return { title: "Say you're in", words: `Your friends see every idea and say if they are up for it. ${first} and ${second} are in. Now it is your turn.`, tap: `Tap ${PRACTICE_BUTTONS.in}` };
    case 'plan':
      return { title: "Everyone's in!", words: 'When the whole group says yes, it is time to make it happen.', tap: `Tap ${PRACTICE_BUTTONS.plan}` };
    case 'day':
      return { title: 'Pick a day', words: 'Which day suits everyone? Any of them will do for practice.', tap: 'Tap a day' };
    case 'done':
    case 'cheer':
      return { title: 'Go and do it', words: `${idea} is a plan now, and your whole group can see when. Pretend the day has come and you all went.`, tap: `Tap ${PRACTICE_BUTTONS.done}` };
    case 'garden':
      return { title: 'See your garden', words: `Every group grows one, with a flower for each idea. ${PRACTICE_BUTTONS.garden} on your group's page opens it, and so does the daisy.`, tap: `Tap ${PRACTICE_BUTTONS.garden}` };
    case 'yard':
      return { title: 'Your garden', words: 'A new idea is a bud. It opens as your friends say they are in. Tap a flower to see how it is doing.', tap: `Tap ${KEEP_GOING} when you have looked` };
    case 'end':
      return { title: "That's SomeDaisy", words: 'Someday just turned into a day. It works the same way with your own people:', tap: null };
  }
}

/** What the last page lists: the five steps again, each in a line. */
export const PRACTICE_RECAP: { title: string; words: string }[] = [
  { title: 'Add ideas', words: 'Anything you would like to do someday.' },
  { title: "See who's in", words: 'Your friends answer with one tap.' },
  { title: 'Pick a day', words: 'The idea becomes a plan everyone can see.' },
  { title: 'Do it', words: 'Your group earns points and a stamp.' },
  { title: 'Watch your garden', words: "Every idea is a flower. Tap Garden or the daisy on your group's page." },
];

/** More ideas the pretend group has, so its garden shows a flower at every point of its growing. */
const GARDEN_IDEAS: PracticeIdea[] = [
  { key: 'camping', title: 'Camping trip', list: 'Trips' },
  { key: 'games', title: 'Board games', list: 'Games' },
];

/** The pretend group has three people, so every flower in its garden has three leaves: the newcomer's, then the friends'. */
const ALL_IN: Flower['votes'] = [1, 1, 1];

/**
 * The pretend group's garden: the ideas the newcomer did not pick and two more, one flower at
 * each point of an idea's growing, in the colour of the idea's list.
 *
 * With `withDone`, the idea the newcomer has just done comes first, planned and in full bloom,
 * so that it can be sent flying into the house, where done things hang. That is how a real
 * garden answers "We did it!".
 */
export function practiceFlowers(practice: Practice, withDone: boolean): Flower[] {
  const day = (add: number) => {
    const when = practice.when ? new Date(practice.when) : null;
    return when ? String(new Date(when.getFullYear(), when.getMonth(), when.getDate() + add).getDate()) : null;
  };
  const flower = (idea: PracticeIdea, stage: Grown, votes: Flower['votes'], planned: string | null = null): Flower => ({
    id: idea.key,
    title: idea.title,
    short: idea.title,
    color: practiceLook(idea).color,
    stage,
    votes,
    day: planned,
  });
  const [second, third] = PRACTICE_IDEAS.filter((idea) => idea.key !== practice.idea?.key);
  return [
    ...(withDone && practice.idea ? [flower(practice.idea, 4, ALL_IN, day(0))] : []),
    // Everyone is in. Then one the newcomer has not answered, one that is planned, and one nobody has answered.
    flower(second, 3, ALL_IN),
    flower(third, 2, [0, 1, 1]),
    flower(GARDEN_IDEAS[0], 4, ALL_IN, day(7) ?? '12'),
    flower(GARDEN_IDEAS[1], 1, [0, 0, 0]),
  ];
}

/** What the garden says under a flower that was tapped: what its shape means. */
export function flowerSays(flower: Pick<Flower, 'title' | 'stage'>): string {
  const says: Record<Grown, string> = {
    1: 'is a bud: new, and nobody has answered yet.',
    2: 'is half open: some of you are in.',
    3: 'is in full bloom: everyone is in.',
    4: 'is planned: the marker behind it shows the day.',
  };
  return `${flower.title} ${says[flower.stage]}`;
}

/** What else the practice garden says: when the done idea flies off, when it has landed, and when the door is tapped. */
export const GARDEN_SAYS = {
  flying: (title: string) => `You did ${title}, so off it flies into the house.`,
  framed: (title: string) => `${title} is pressed and framed in the house.`,
  door: 'Everything your group has done hangs in a frame inside.',
};

/** A day offered in the practice round: what its button says, and the moment it stands for. */
export type PracticeDay = { label: string; when: Date };

/**
 * The days to choose between, at 7 in the evening, which is the time a real plan starts with.
 * Tomorrow, this Saturday when that is neither today nor tomorrow, and the Saturday after.
 */
export function practiceDays(now: Date): PracticeDay[] {
  const evening = (day: Date, add = 0) => new Date(day.getFullYear(), day.getMonth(), day.getDate() + add, 19, 0);
  const saturday = thisSaturday(now);
  const days: PracticeDay[] = [{ label: 'Tomorrow', when: evening(now, 1) }];
  if (daysFromToday(saturday, now) > 1) days.push({ label: 'This Saturday', when: evening(saturday) });
  days.push({ label: 'Next Saturday', when: evening(saturday, 7) });
  return days;
}

/**
 * The practice idea as something the group has done, for the real "You did it" screen. A group's
 * first done thing earns this much: doing it, everyone being there, and being the first from its list.
 */
export function practiceCompletion(practice: Practice, now: Date): Completion {
  return {
    id: 'practice',
    idea_id: null,
    title: practice.idea?.title ?? 'Your idea',
    list_id: null,
    list_name: practice.idea?.list ?? null,
    done_at: now.toISOString(),
    waited_days: 0,
    repeat: false,
    first_in_list: true,
    long_wait: false,
    points: POINTS.done + POINTS.everyone + POINTS.firstInList,
  };
}

/**
 * Where the last page leads. "start" is for a newcomer on the home screen, who has no group yet:
 * straight on to making one. "group" is for a newcomer who came by an invite link and is already
 * in a group, underneath. "close" is for anyone who asked to see the round again.
 */
export type Ending = 'start' | 'group' | 'close';

export function endingFor(asked: boolean, path: string): Ending {
  if (asked) return 'close';
  if (path === '/' || path === '') return 'start';
  return path.startsWith('/group/') || path.startsWith('/join/') ? 'group' : 'close';
}

/** The button on the last page, and the line under it that says what comes next. */
export const ENDINGS: Record<Ending, { button: string; next: string | null }> = {
  start: { button: 'Start my first group', next: 'Next you name your group. Then you invite your people with a link.' },
  group: { button: 'Go to my group', next: "Add an idea of your own, or say you're in on one that is there." },
  close: { button: 'Done', next: null },
};

/**
 * What a device remembers about the practice round: "due" from the moment someone new picks their
 * name until they have been through it or skipped it, and "seen" after that. Null when nothing is
 * kept, which is everyone who was here before there was one.
 */
export type TourMark = 'due' | 'seen' | null;

/** A saved mark, read back. Anything that is not a mark counts as nothing kept. */
export function toTourMark(saved: unknown): TourMark {
  return saved === 'due' || saved === 'seen' ? saved : null;
}

/**
 * The mark once someone has picked their name for the first time. The round is then due, unless
 * this device has already shown it: it opens by itself once, however many people start here.
 */
export function markForNewcomer(mark: TourMark): TourMark {
  return mark === 'seen' ? 'seen' : 'due';
}

/**
 * Whether the round opens by itself. Only while it is due, and only for someone with a name: the
 * welcome screen, where a name is picked, comes first.
 */
export function tourIsDue(mark: TourMark, named: boolean): boolean {
  return mark === 'due' && named;
}

export type TourState = {
  /** What this device remembers about the practice round. */
  mark: TourMark;
  /** False for a moment on a phone, until the saved mark has been read. */
  ready: boolean;
  /** True once someone has asked to see the round, from the account screen, until they leave it. */
  asked: boolean;
  /** Show the round now, whether or not it has been seen. */
  open: () => void;
  /** Someone has just picked their name for the first time: the round is due, if this device has not shown it yet. */
  newcomer: () => void;
  /** The round was finished or skipped. It does not open by itself again. */
  close: () => void;
};

/** What is kept about the practice round, for every screen. Set by the provider in tour-state.tsx. */
export const TourContext = createContext<TourState>({ mark: null, ready: true, asked: false, open: () => {}, newcomer: () => {}, close: () => {} });

/** What the button says that opens the round again, on the account screen and in a group's settings. */
export const REDO_TOUR = 'Redo the tutorial';

/** What is remembered about the practice round, and the ways to open and close it. */
export function useTour(): TourState {
  return useContext(TourContext);
}
