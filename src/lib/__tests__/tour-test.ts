import { guessIcon } from '../looks';
import { finishable, planPill, plannedIdeas, shortSpan } from '../plans';
import { breakdown } from '../points';
import { somedayLabel } from '../someday';
import { STARTER_LISTS } from '../theme';
import {
  BACK_A_STEP,
  canGoBack,
  endingFor,
  ENDINGS,
  flowerSays,
  FRIEND_NAMES,
  GARDEN_SAYS,
  KEEP_GOING,
  markForNewcomer,
  PRACTICE_BUTTONS,
  PRACTICE_COMMENT,
  PRACTICE_IDEAS,
  PRACTICE_ME,
  PRACTICE_RECAP,
  PRACTICE_START,
  practiceAfter,
  practiceCard,
  practiceCompletion,
  practiceDays,
  practiceFlowers,
  practiceFriends,
  practiceLook,
  practiceSays,
  STAGES,
  STEP_COUNT,
  stepLine,
  stepsDone,
  toTourMark,
  tourIsDue,
  type Move,
  type Practice,
  type Stage,
} from '../tour';

const TACOS = PRACTICE_IDEAS[0];
// A Tuesday afternoon.
const NOW = new Date(2026, 11, 1, 15, 30);
const SATURDAY = new Date(2026, 11, 5, 19, 0);

/** The taps that go through the whole round, in order. */
const TAPS: Move[] = [{ do: 'add', idea: TACOS }, { do: 'in' }, { do: 'plan' }, { do: 'day', when: SATURDAY }, { do: 'done' }, { do: 'nice' }, { do: 'garden' }, { do: 'seen' }];

/** The round as it stands at a stage, having tapped through everything before it. */
function roundAt(stage: Stage): Practice {
  let round = PRACTICE_START;
  for (const tap of TAPS) {
    if (round.at === stage) break;
    round = practiceAfter(round, tap);
  }
  expect(round.at).toBe(stage);
  return round;
}

describe('the ideas offered in the practice round', () => {
  it('are a few, each with a name of its own', () => {
    expect(PRACTICE_IDEAS.length).toBeGreaterThanOrEqual(2);
    expect(PRACTICE_IDEAS.length).toBeLessThanOrEqual(4);
    expect(new Set(PRACTICE_IDEAS.map((idea) => idea.key)).size).toBe(PRACTICE_IDEAS.length);
    expect(new Set(PRACTICE_IDEAS.map((idea) => idea.title)).size).toBe(PRACTICE_IDEAS.length);
    // Longer than this is cut short on the narrowest phone.
    for (const idea of PRACTICE_IDEAS) expect(idea.title.length).toBeLessThanOrEqual(11);
  });

  it('are each on a list a new group starts with, with an icon of that kind', () => {
    for (const idea of PRACTICE_IDEAS) {
      expect(STARTER_LISTS).toContain(idea.list);
      // The daisy is what a list the app does not recognise gets.
      expect(guessIcon(idea.list)).not.toBe('daisy');
      expect(practiceLook(idea).icon).toBe(guessIcon(idea.list));
      expect(practiceLook(idea).color).toMatch(/^#[0-9A-F]{6}$/);
    }
  });

  it('do not look alike', () => {
    expect(new Set(PRACTICE_IDEAS.map((idea) => practiceLook(idea).icon)).size).toBe(PRACTICE_IDEAS.length);
    expect(new Set(PRACTICE_IDEAS.map((idea) => practiceLook(idea).color)).size).toBe(PRACTICE_IDEAS.length);
  });
});

describe('going through the practice round', () => {
  it('starts at adding an idea, with nothing added', () => {
    expect(PRACTICE_START).toEqual({ at: 'add', idea: null, when: null });
    expect(STAGES[0]).toBe(PRACTICE_START.at);
  });

  it('takes one tap for each stage, in order, to the last page', () => {
    let round = PRACTICE_START;
    const been: Stage[] = [round.at];
    for (const tap of TAPS) {
      round = practiceAfter(round, tap);
      been.push(round.at);
    }
    expect(been).toEqual([...STAGES]);
  });

  it('keeps the idea that was added and the day that was picked', () => {
    expect(roundAt('in').idea).toEqual(TACOS);
    expect(roundAt('in').when).toBeNull();
    expect(roundAt('done').when).toBe(SATURDAY.toISOString());
    expect(roundAt('end')).toEqual({ at: 'end', idea: TACOS, when: SATURDAY.toISOString() });
  });

  it('ignores a tap that does not belong to the stage on show', () => {
    for (const stage of STAGES) {
      const round = roundAt(stage);
      const mine = TAPS[STAGES.indexOf(stage)];
      for (const tap of TAPS) {
        if (tap === mine) continue;
        // The very same round comes back, which is how a caller knows nothing happened.
        expect(practiceAfter(round, tap)).toBe(round);
      }
    }
  });

  it('cannot be hurried past a stage by tapping twice', () => {
    const once = practiceAfter(PRACTICE_START, { do: 'add', idea: TACOS });
    expect(practiceAfter(once, { do: 'add', idea: PRACTICE_IDEAS[1] })).toBe(once);
    const plan = roundAt('plan');
    expect(practiceAfter(practiceAfter(plan, { do: 'plan' }), { do: 'plan' }).at).toBe('day');
  });

  it('does not take a day that is not a day', () => {
    const round = roundAt('day');
    expect(practiceAfter(round, { do: 'day', when: new Date(Number.NaN) })).toBe(round);
  });

  it('goes back a stage with the back button, and forgets what that stage chose', () => {
    expect(practiceAfter(roundAt('in'), { do: 'back' })).toEqual(PRACTICE_START);
    expect(practiceAfter(roundAt('plan'), { do: 'back' }).at).toBe('in');
    expect(practiceAfter(roundAt('day'), { do: 'back' }).at).toBe('plan');
    expect(practiceAfter(roundAt('done'), { do: 'back' })).toEqual({ at: 'day', idea: TACOS, when: null });
    expect(practiceAfter(roundAt('cheer'), { do: 'back' }).at).toBe('done');
  });

  it('goes back from the garden a stage at a time, and not to the celebration', () => {
    expect(practiceAfter(roundAt('yard'), { do: 'back' }).at).toBe('garden');
    expect(practiceAfter(roundAt('garden'), { do: 'back' })).toEqual({ at: 'done', idea: TACOS, when: SATURDAY.toISOString() });
  });

  it('goes back from the last page into the garden', () => {
    expect(practiceAfter(roundAt('end'), { do: 'back' })).toEqual({ at: 'yard', idea: TACOS, when: SATURDAY.toISOString() });
  });

  it('goes back from the last page to the garden button where the garden could not be drawn', () => {
    const end = practiceAfter(roundAt('yard'), { do: 'seen', failed: true });
    expect(end.at).toBe('end');
    // Back into a garden that cannot be drawn would land on the last page again at once.
    expect(practiceAfter(end, { do: 'back' }).at).toBe('garden');
    // And a garden that failed is not something any other stage can be told.
    const plan = roundAt('plan');
    expect(practiceAfter(plan, { do: 'seen', failed: true })).toBe(plan);
  });

  it('has nothing to go back to at the first stage', () => {
    expect(practiceAfter(PRACTICE_START, { do: 'back' })).toBe(PRACTICE_START);
  });

  it('offers the way back at every stage but the first', () => {
    for (const stage of STAGES) expect(canGoBack(roundAt(stage))).toBe(stage !== 'add');
  });

  it('can be gone back through from the last page to the first stage, and forward again', () => {
    let round = roundAt('end');
    const been: Stage[] = [round.at];
    while (canGoBack(round)) {
      round = practiceAfter(round, { do: 'back' });
      been.push(round.at);
    }
    // The celebration is a moment, and is not gone back to.
    expect(been).toEqual(['end', 'yard', 'garden', 'done', 'day', 'plan', 'in', 'add']);
    expect(round).toEqual(PRACTICE_START);
    for (const tap of TAPS) round = practiceAfter(round, tap);
    expect(round).toEqual(roundAt('end'));
  });

  it('keeps the idea and the day when going back to a step that came after they were chosen', () => {
    const garden = practiceAfter(practiceAfter(roundAt('end'), { do: 'back' }), { do: 'back' });
    expect(garden).toEqual({ at: 'garden', idea: TACOS, when: SATURDAY.toISOString() });
    expect(practiceAfter(roundAt('plan'), { do: 'back' }).idea).toEqual(TACOS);
  });

  it('names the back arrow without the word a real screen uses for leaving it', () => {
    expect(BACK_A_STEP).toBe('Back a step');
    expect(Object.values(PRACTICE_BUTTONS)).not.toContain(BACK_A_STEP);
  });
});

describe('the steps a person counts', () => {
  it('are five, and never go down along the way', () => {
    expect(STEP_COUNT).toBe(5);
    const done = STAGES.map(stepsDone);
    expect(done[0]).toBe(0);
    expect(done[done.length - 1]).toBe(STEP_COUNT);
    for (let i = 1; i < done.length; i++) expect(done[i]).toBeGreaterThanOrEqual(done[i - 1]);
  });

  it('count picking a day as one step, though it takes two taps', () => {
    expect(stepsDone('plan')).toBe(stepsDone('day'));
  });

  it('count the garden as one step, though it is opened with one tap and left with another', () => {
    expect(stepsDone('garden')).toBe(stepsDone('yard'));
    expect(stepsDone('yard')).toBe(STEP_COUNT - 1);
  });

  it('are said in words', () => {
    expect(stepLine('add')).toBe('Step 1 of 5');
    expect(stepLine('in')).toBe('Step 2 of 5');
    expect(stepLine('day')).toBe('Step 3 of 5');
    expect(stepLine('done')).toBe('Step 4 of 5');
    expect(stepLine('garden')).toBe('Step 5 of 5');
    expect(stepLine('yard')).toBe('Step 5 of 5');
    expect(stepLine('end')).toBe('All 5 steps done');
  });
});

describe('the words over each step', () => {
  it('are a short title and a sentence or two', () => {
    for (const stage of STAGES) {
      const says = practiceSays(roundAt(stage));
      expect(says.title.length).toBeGreaterThan(0);
      // A title longer than this wraps on a small phone.
      expect(says.title.length).toBeLessThanOrEqual(18);
      expect(says.words.length).toBeGreaterThan(20);
      expect(says.words.length).toBeLessThanOrEqual(150);
    }
  });

  it('say the one thing to tap at every stage that waits for a tap', () => {
    for (const stage of STAGES) {
      const says = practiceSays(roundAt(stage));
      if (stage === 'end') expect(says.tap).toBeNull();
      else expect(says.tap).toMatch(/^Tap /);
    }
  });

  it('name each button exactly as the button is labelled', () => {
    expect(practiceSays(roundAt('add')).tap).toContain(PRACTICE_BUTTONS.add);
    expect(practiceSays(roundAt('in')).tap).toBe(`Tap ${PRACTICE_BUTTONS.in}`);
    expect(practiceSays(roundAt('plan')).tap).toBe(`Tap ${PRACTICE_BUTTONS.plan}`);
    expect(practiceSays(roundAt('done')).tap).toBe(`Tap ${PRACTICE_BUTTONS.done}`);
    expect(practiceSays(roundAt('garden')).tap).toBe(`Tap ${PRACTICE_BUTTONS.garden}`);
    expect(practiceSays(roundAt('yard')).tap).toContain(KEEP_GOING);
  });

  it('say where the garden is found in a real group', () => {
    const words = practiceSays(roundAt('garden')).words;
    expect(words).toContain(PRACTICE_BUTTONS.garden);
    expect(words).toContain('daisy');
  });

  it('use the same words for the buttons as a real group does', () => {
    expect(PRACTICE_BUTTONS).toEqual({ add: 'Add', in: "I'm in", eh: 'Eh', plan: 'Plan it', done: 'We did it!', garden: 'Garden' });
  });

  it('name the two friends, and the idea that was added', () => {
    expect(practiceFriends()).toEqual(['Maya', 'Sam']);
    for (const friend of practiceFriends()) expect(practiceSays(roundAt('in')).words).toContain(friend);
    expect(practiceSays(roundAt('in'), ['Sam', 'Leo']).words).toContain('Sam and Leo are in');
    expect(practiceSays(roundAt('done')).words).toContain(TACOS.title);
    expect(PRACTICE_COMMENT.length).toBeGreaterThan(5);
    expect(PRACTICE_COMMENT.length).toBeLessThanOrEqual(34);
  });

  it('never give a newcomer a pretend friend with their own name', () => {
    expect(FRIEND_NAMES.length).toBeGreaterThan(2);
    expect(new Set(FRIEND_NAMES).size).toBe(FRIEND_NAMES.length);
    expect(practiceFriends('Maya')).toEqual(['Sam', 'Leo']);
    expect(practiceFriends('  sam ')).toEqual(['Maya', 'Leo']);
    expect(practiceFriends('Leo')).toEqual(['Maya', 'Sam']);
    expect(practiceFriends('Robin')).toEqual(['Maya', 'Sam']);
    expect(practiceFriends(null)).toEqual(['Maya', 'Sam']);
  });

  it('never ask anyone to press Next', () => {
    for (const stage of STAGES) {
      const says = practiceSays(roundAt(stage));
      expect(`${says.title} ${says.words} ${says.tap ?? ''}`).not.toMatch(/\bnext\b/i);
    }
  });

  it('end by going over the five steps again', () => {
    expect(PRACTICE_RECAP).toHaveLength(STEP_COUNT);
    for (const line of PRACTICE_RECAP) {
      expect(line.title.length).toBeGreaterThan(0);
      expect(line.words.length).toBeLessThanOrEqual(70);
    }
  });
});

describe('the days to choose between', () => {
  const labels = (now: Date) => practiceDays(now).map((day) => day.label);

  it('are tomorrow, this Saturday and the Saturday after, midweek', () => {
    expect(labels(NOW)).toEqual(['Tomorrow', 'This Saturday', 'Next Saturday']);
    const [tomorrow, saturday, after] = practiceDays(NOW).map((day) => day.when);
    expect(tomorrow).toEqual(new Date(2026, 11, 2, 19, 0));
    expect(saturday).toEqual(SATURDAY);
    expect(after).toEqual(new Date(2026, 11, 12, 19, 0));
  });

  it('leave out this Saturday when that is today or tomorrow', () => {
    // A Friday, and a Saturday.
    expect(labels(new Date(2026, 11, 4, 9, 0))).toEqual(['Tomorrow', 'Next Saturday']);
    expect(labels(new Date(2026, 11, 5, 9, 0))).toEqual(['Tomorrow', 'Next Saturday']);
    expect(practiceDays(new Date(2026, 11, 5, 9, 0))[1].when).toEqual(new Date(2026, 11, 12, 19, 0));
  });

  it('are always still to come, in order, with no day twice', () => {
    for (let add = 0; add < 14; add++) {
      const now = new Date(2026, 11, 1 + add, 23, 50);
      const days = practiceDays(now);
      expect(days.length).toBeGreaterThanOrEqual(2);
      expect(new Set(days.map((day) => day.label)).size).toBe(days.length);
      let last = now.getTime();
      for (const day of days) {
        expect(day.when.getTime()).toBeGreaterThan(last);
        expect(day.when.getHours()).toBe(19);
        last = day.when.getTime();
      }
    }
  });
});

describe("the practice idea, as the app's own card is given it", () => {
  const FRIENDS: [string, string] = ['Maya', 'Sam'];
  const ins = (stage: Stage) => practiceCard(roundAt(stage), FRIENDS, NOW)?.reactions.map((r) => r.user_id);

  it('is not there until an idea has been added', () => {
    expect(practiceCard(PRACTICE_START, FRIENDS, NOW)).toBeNull();
  });

  it('is the idea that was added, by the newcomer, with nothing a real idea would lack', () => {
    const card = practiceCard(roundAt('in'), FRIENDS, NOW);
    expect(card?.idea).toEqual({ id: 'practice-tacos', list_id: 'practice', title: TACOS.title, link: null, note: null, added_by: PRACTICE_ME, planned_for: null, created_at: NOW.toISOString() });
    // Added today, so the card says nothing about how long it has waited.
    expect(somedayLabel(card!.idea.created_at, card!.now)).toBeNull();
  });

  it('has the two friends in, and the newcomer too once they have said so', () => {
    expect(ins('in')).toEqual(['Maya', 'Sam']);
    expect(practiceCard(roundAt('in'), FRIENDS, NOW)?.allIn).toBe(false);
    for (const stage of ['plan', 'day', 'done', 'cheer'] as const) {
      expect(ins(stage)).toEqual(['Maya', 'Sam', PRACTICE_ME]);
      expect(practiceCard(roundAt(stage), FRIENDS, NOW)?.allIn).toBe(true);
    }
  });

  it('counts every vote as an "I\'m in", on this idea', () => {
    const card = practiceCard(roundAt('plan'), FRIENDS, NOW);
    expect(card?.reactions.every((r) => r.emoji === '👍' && r.idea_id === card.idea.id)).toBe(true);
  });

  it('has what the first friend said under it', () => {
    const card = practiceCard(roundAt('in'), ['Leo', 'Sam'], NOW);
    expect(card?.latest.user_id).toBe('Leo');
    expect(card?.latest.body).toBe(PRACTICE_COMMENT);
    expect(card?.latest.idea_id).toBe(card?.idea.id);
  });

  it('has no date until a day is picked, and is shown as it is today', () => {
    for (const stage of ['in', 'plan', 'day'] as const) {
      const card = practiceCard(roundAt(stage), FRIENDS, NOW);
      expect(card?.idea.planned_for).toBeNull();
      expect(card?.now).toBe(NOW);
      expect(plannedIdeas([card!.idea])).toHaveLength(0);
    }
  });

  it('is a plan once a day is picked, which is what puts it under "Coming up"', () => {
    for (const stage of ['done', 'cheer'] as const) {
      const card = practiceCard(roundAt(stage), FRIENDS, NOW);
      expect(card?.idea.planned_for).toBe(SATURDAY.toISOString());
      expect(plannedIdeas([card!.idea])).toHaveLength(1);
    }
  });

  it('is shown as if the day had come, so its button reads "We did it!" and it says "Now"', () => {
    const card = practiceCard(roundAt('done'), FRIENDS, NOW)!;
    expect(card.now.getTime()).toBe(SATURDAY.getTime());
    // What the card works out for itself from the idea and the moment it is given.
    expect(finishable(card.idea.planned_for!, null, card.now)).toBe(true);
    expect(planPill(card.idea.planned_for!, null, card.now)).toEqual({ words: 'Now', live: true });
    expect(shortSpan(card.idea.planned_for!, null, card.now)).toBe('Today, 7 PM');
    // Shown as it really is, four days ahead, the button would be the quiet "Did it early".
    expect(finishable(card.idea.planned_for!, null, NOW)).toBe(false);
  });

  it('is a different idea for each one that can be added', () => {
    const ids = PRACTICE_IDEAS.map((idea) => practiceCard({ at: 'in', idea, when: null }, FRIENDS, NOW)?.idea.id);
    expect(new Set(ids).size).toBe(PRACTICE_IDEAS.length);
  });
});

describe('the practice idea, once done', () => {
  it('earns what a group earns for the first thing it does', () => {
    const done = practiceCompletion(roundAt('cheer'), NOW);
    expect(done.title).toBe(TACOS.title);
    expect(done.list_name).toBe(TACOS.list);
    expect(done.points).toBe(20);
    // The lines on the "You did it" screen add up to the points, so the screen shows all of them.
    const lines = breakdown(done);
    expect(lines.map((line) => line.label)).toEqual(['Did it together', 'Everyone was there', `First from ${TACOS.list}`]);
    expect(lines.reduce((sum, line) => sum + line.points, 0)).toBe(done.points);
  });

  it('is nothing the app could take for a real idea', () => {
    const done = practiceCompletion(roundAt('cheer'), NOW);
    expect(done.idea_id).toBeNull();
    expect(done.list_id).toBeNull();
    expect(done.done_at).toBe(NOW.toISOString());
  });
});

describe("the pretend group's garden", () => {
  const round = roundAt('yard');

  it('has a flower at every point of an idea growing', () => {
    expect(new Set(practiceFlowers(round, false).map((flower) => flower.stage))).toEqual(new Set([1, 2, 3, 4]));
  });

  it('puts the idea that was just done first, planned and in bloom, when it is to fly into the house', () => {
    const flowers = practiceFlowers(round, true);
    expect(flowers).toHaveLength(practiceFlowers(round, false).length + 1);
    expect(flowers[0]).toMatchObject({ id: TACOS.key, title: TACOS.title, stage: 4, day: String(SATURDAY.getDate()) });
    expect(practiceFlowers(round, false).some((flower) => flower.id === TACOS.key)).toBe(false);
  });

  it('grows the ideas the newcomer did not pick, whichever one they did', () => {
    for (const picked of PRACTICE_IDEAS) {
      const flowers = practiceFlowers({ ...round, idea: picked }, true);
      for (const idea of PRACTICE_IDEAS) expect(flowers.filter((flower) => flower.id === idea.key)).toHaveLength(1);
      expect(new Set(flowers.map((flower) => flower.id)).size).toBe(flowers.length);
    }
  });

  it('gives every flower a leaf for each of the three people, and the colour of its list', () => {
    for (const flower of practiceFlowers(round, true)) {
      expect(flower.votes).toHaveLength(3);
      expect(flower.color).toMatch(/^#[0-9A-F]{6}$/);
      // The name over a flower is not cut short.
      expect(flower.short).toBe(flower.title);
      expect(flower.title.length).toBeLessThanOrEqual(18);
    }
  });

  it('shapes each flower by its votes, as a real garden does', () => {
    for (const flower of practiceFlowers(round, true)) {
      const everyone = flower.votes.every((vote) => vote === 1);
      const someone = flower.votes.some((vote) => vote !== 0);
      if (flower.stage === 4) expect(flower.day).toMatch(/^\d{1,2}$/);
      else {
        expect(flower.day).toBeNull();
        expect(flower.stage).toBe(everyone ? 3 : someone ? 2 : 1);
      }
    }
  });

  it('still has a day for its planned flower before a day was ever picked', () => {
    const planned = practiceFlowers({ ...round, when: null }, false).filter((flower) => flower.stage === 4);
    expect(planned).toHaveLength(1);
    expect(planned[0].day).toMatch(/^\d{1,2}$/);
  });

  it('says what the shape of a tapped flower means, in a line that fits', () => {
    const lines = practiceFlowers(round, true).map(flowerSays);
    expect(lines.some((line) => line.includes('bud'))).toBe(true);
    expect(lines.some((line) => line.includes('everyone is in'))).toBe(true);
    for (const line of [...lines, GARDEN_SAYS.flying(TACOS.title), GARDEN_SAYS.framed(TACOS.title), GARDEN_SAYS.door]) {
      expect(line.length).toBeGreaterThan(20);
      expect(line.length).toBeLessThanOrEqual(70);
    }
    expect(flowerSays(practiceFlowers(round, true)[0])).toContain(TACOS.title);
    expect(GARDEN_SAYS.framed(TACOS.title)).toContain('house');
  });
});

describe('where the last page leads', () => {
  it('is on to making a group, for a newcomer on the home screen', () => {
    expect(endingFor(false, '/')).toBe('start');
    expect(ENDINGS.start.button).toBe('Start my first group');
  });

  it('is into their group, for a newcomer who came by an invite link', () => {
    expect(endingFor(false, '/group/abc')).toBe('group');
    expect(endingFor(false, '/join/daisy-crew')).toBe('group');
  });

  it('is back where they were, for someone who asked to see it again', () => {
    expect(endingFor(true, '/')).toBe('close');
    expect(endingFor(true, '/account')).toBe('close');
    expect(endingFor(true, '/group/abc')).toBe('close');
    expect(endingFor(false, '/profile')).toBe('close');
  });

  it('says what comes next, wherever something does', () => {
    expect(ENDINGS.start.next).toMatch(/invite/);
    expect(ENDINGS.group.next).not.toBeNull();
    expect(ENDINGS.close.next).toBeNull();
    for (const ending of Object.values(ENDINGS)) expect(ending.button.length).toBeLessThanOrEqual(22);
  });
});

describe('what a device remembers about the practice round', () => {
  it('reads back the two marks and nothing else', () => {
    expect(toTourMark('due')).toBe('due');
    expect(toTourMark('seen')).toBe('seen');
    for (const other of [null, undefined, '', 'Due', 'yes', 1, true, {}]) expect(toTourMark(other)).toBeNull();
  });

  it('makes the round due for someone picking their name for the first time', () => {
    expect(markForNewcomer(null)).toBe('due');
    expect(markForNewcomer('due')).toBe('due');
  });

  it('does not make it due again on a device that has shown it', () => {
    expect(markForNewcomer('seen')).toBe('seen');
  });

  it('opens the round by itself only while it is due, and only for someone with a name', () => {
    expect(tourIsDue('due', true)).toBe(true);
    expect(tourIsDue('due', false)).toBe(false);
    expect(tourIsDue('seen', true)).toBe(false);
    // Everyone who was here before there was a round: nothing kept, so nothing opens.
    expect(tourIsDue(null, true)).toBe(false);
    expect(tourIsDue(null, false)).toBe(false);
  });
});
