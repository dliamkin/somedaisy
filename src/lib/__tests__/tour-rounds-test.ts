import { PRACTICE_IDEAS, PRACTICE_RECAP, PRACTICE_START, practiceSays, STEP_COUNT, type Move } from '../tour';
import { MAP_RECAP, MAP_START, MAP_STEP_COUNT, mapSays, PRACTICE_PLACES, type MapMove } from '../tour-map';
import { POLL_RECAP, POLL_START, POLL_STEP_COUNT, pollSays, type PollMove } from '../tour-poll';
import {
  atEnd,
  faceOf,
  MENU_BAR,
  MENU_SAYS,
  MORE_TO_TRY,
  offered,
  ROUND_CARDS,
  ROUNDS,
  roundSays,
  sittingAfter,
  sittingCanGoBack,
  sittingStart,
  stepsCount,
  type RoundName,
  type Sitting,
  type SittingMove,
} from '../tour-rounds';

const SATURDAY = new Date(2026, 11, 5, 19, 0);

/** The taps that go through each round, in order. */
const BASICS: Move[] = [{ do: 'add', idea: PRACTICE_IDEAS[0] }, { do: 'in' }, { do: 'plan' }, { do: 'day', when: SATURDAY }, { do: 'done' }, { do: 'nice' }, { do: 'garden' }, { do: 'seen' }];
const POLL: PollMove[] = [{ do: 'pick' }, { do: 'ask' }, { do: 'start' }, { do: 'vote', idea: 'practice-tacos' }, { do: 'save' }, { do: 'close' }, { do: 'seen' }];
const MAP: MapMove[] = [{ do: 'place', place: PRACTICE_PLACES[0].key }, { do: 'open' }, { do: 'seen' }];

/** Every tap of a round, as moves of a sitting. */
function tapsOf(round: RoundName): SittingMove[] {
  if (round === 'basics') return BASICS.map((tap) => ({ do: 'basics', tap }));
  if (round === 'poll') return POLL.map((tap) => ({ do: 'poll', tap }));
  return MAP.map((tap) => ({ do: 'map', tap }));
}

/** The sitting after a run of moves. */
function after(start: Sitting, moves: SittingMove[]): Sitting {
  return moves.reduce(sittingAfter, start);
}

/** The sitting once the round on show has been gone through to its last page. */
function finished(start: Sitting): Sitting {
  if (start.on === 'menu') throw new Error('no round is on show');
  const done = after(start, tapsOf(start.on));
  expect(atEnd(done)).toBe(true);
  return done;
}

describe('how the tutorial opens', () => {
  it('puts a newcomer straight into the basics, at the first step', () => {
    const sitting = sittingStart(false);
    expect(sitting).toEqual({ on: 'basics', trail: [], basics: PRACTICE_START, poll: POLL_START, map: MAP_START });
    expect(offered(sitting)).toEqual([]);
    expect(sittingCanGoBack(sitting)).toBe(false);
  });

  it('gives someone who asked for it a page that offers every round', () => {
    const sitting = sittingStart(true);
    expect(sitting.on).toBe('menu');
    expect(offered(sitting)).toEqual(['basics', 'poll', 'map']);
    expect(sittingCanGoBack(sitting)).toBe(false);
    expect(atEnd(sitting)).toBe(false);
  });

  it('has three rounds, the basics first', () => {
    expect(ROUNDS).toEqual(['basics', 'poll', 'map']);
  });
});

describe('opening a round', () => {
  it('starts it at its first step, and remembers the page it was opened from', () => {
    for (const round of ROUNDS) {
      const sitting = sittingAfter(sittingStart(true), { do: 'open', round });
      expect(sitting.on).toBe(round);
      expect(sitting.trail).toEqual(['menu']);
      expect(sittingCanGoBack(sitting)).toBe(true);
    }
  });

  it('does nothing from a page that does not offer it', () => {
    const newcomer = sittingStart(false);
    for (const round of ROUNDS) expect(sittingAfter(newcomer, { do: 'open', round })).toBe(newcomer);
    const midway = sittingAfter(sittingAfter(sittingStart(true), { do: 'open', round: 'poll' }), { do: 'poll', tap: { do: 'pick' } });
    expect(sittingAfter(midway, { do: 'open', round: 'map' })).toBe(midway);
  });

  it('starts a round afresh that was left partway', () => {
    const partway = after(sittingStart(true), [{ do: 'open', round: 'poll' }, { do: 'poll', tap: { do: 'pick' } }, { do: 'poll', tap: { do: 'ask' } }]);
    expect(partway.poll.at).toBe('start');
    const again = after(partway, [{ do: 'leave' }, { do: 'open', round: 'poll' }]);
    expect(again.on).toBe('poll');
    expect(again.poll).toEqual(POLL_START);
  });
});

describe('taps inside a round', () => {
  it('move the round on show, and no other', () => {
    const inPoll = sittingAfter(sittingStart(true), { do: 'open', round: 'poll' });
    const moved = sittingAfter(inPoll, { do: 'poll', tap: { do: 'pick' } });
    expect(moved.poll.at).toBe('ask');
    expect(moved.basics).toBe(inPoll.basics);
    expect(moved.map).toBe(inPoll.map);
    expect(sittingAfter(inPoll, { do: 'basics', tap: BASICS[0] })).toBe(inPoll);
    expect(sittingAfter(inPoll, { do: 'map', tap: MAP[0] })).toBe(inPoll);
  });

  it('hand back the very same sitting when the tap does not belong to the step', () => {
    const newcomer = sittingStart(false);
    expect(sittingAfter(newcomer, { do: 'basics', tap: { do: 'plan' } })).toBe(newcomer);
    const menu = sittingStart(true);
    expect(sittingAfter(menu, { do: 'basics', tap: BASICS[0] })).toBe(menu);
  });

  it('take each round through to its last page', () => {
    for (const round of ROUNDS) {
      const done = finished(sittingAfter(sittingStart(true), { do: 'open', round }));
      expect(faceOf(done).end).toBe(true);
    }
  });
});

describe('the last page of a round', () => {
  it('offers a newcomer the two short rounds after the basics', () => {
    expect(offered(finished(sittingStart(false)))).toEqual(['poll', 'map']);
  });

  it('stops offering a round once it has been finished in this sitting', () => {
    const basics = finished(sittingStart(false));
    const poll = finished(sittingAfter(basics, { do: 'open', round: 'poll' }));
    expect(poll.trail).toEqual(['basics']);
    expect(offered(poll)).toEqual(['map']);
    const map = finished(sittingAfter(poll, { do: 'open', round: 'map' }));
    expect(offered(map)).toEqual([]);
  });

  it('offers the basics too, to someone who came for another round', () => {
    const poll = finished(sittingAfter(sittingStart(true), { do: 'open', round: 'poll' }));
    expect(offered(poll)).toEqual(['basics', 'map']);
  });

  it('never offers the round it belongs to', () => {
    for (const round of ROUNDS) {
      const done = finished(sittingAfter(sittingStart(true), { do: 'open', round }));
      expect(offered(done)).not.toContain(round);
    }
  });
});

describe('the back arrow', () => {
  it('undoes a step of the round on show', () => {
    const inPoll = after(sittingStart(true), [{ do: 'open', round: 'poll' }, { do: 'poll', tap: { do: 'pick' } }]);
    const back = sittingAfter(inPoll, { do: 'back' });
    expect(back.on).toBe('poll');
    expect(back.poll).toEqual(POLL_START);
  });

  it("goes from a round's first step to the page that offered it", () => {
    const inMap = sittingAfter(sittingStart(true), { do: 'open', round: 'map' });
    expect(sittingAfter(inMap, { do: 'back' })).toMatchObject({ on: 'menu', trail: [] });
  });

  it('has nowhere to go on the page the tutorial opened on, at its first step', () => {
    for (const asked of [true, false]) {
      const sitting = sittingStart(asked);
      expect(sittingAfter(sitting, { do: 'back' })).toBe(sitting);
      expect(sittingCanGoBack(sitting)).toBe(false);
    }
  });

  it('leads all the way back from a round opened on the last page of another', () => {
    const basics = finished(sittingStart(false));
    let sitting = finished(sittingAfter(basics, { do: 'open', round: 'poll' }));
    // Back through the practice poll, to the last page of the basics, and back through those.
    let steps = 0;
    while (sittingCanGoBack(sitting)) {
      sitting = sittingAfter(sitting, { do: 'back' });
      steps += 1;
      expect(steps).toBeLessThan(40);
    }
    expect(sitting.on).toBe('basics');
    expect(sitting.basics).toEqual(PRACTICE_START);
    expect(sitting.trail).toEqual([]);
  });

  it('comes back to the last page of the basics as it was left, with the practice poll still on offer', () => {
    const basics = finished(sittingStart(false));
    const back = after(basics, [{ do: 'open', round: 'poll' }, { do: 'back' }]);
    expect(back.on).toBe('basics');
    expect(back.basics).toBe(basics.basics);
    expect(offered(back)).toEqual(['poll', 'map']);
  });
});

describe('"Skip"', () => {
  it('leaves a round for the page that offered it, from any step', () => {
    const partway = after(sittingStart(true), [{ do: 'open', round: 'poll' }, { do: 'poll', tap: { do: 'pick' } }, { do: 'poll', tap: { do: 'ask' } }]);
    expect(sittingAfter(partway, { do: 'leave' })).toMatchObject({ on: 'menu', trail: [] });
    const basics = finished(sittingStart(false));
    const left = after(basics, [{ do: 'open', round: 'map' }, { do: 'map', tap: MAP[0] }, { do: 'leave' }]);
    expect(left.on).toBe('basics');
    expect(atEnd(left)).toBe(true);
  });

  it('changes nothing where no page offered the round, which is when the tutorial itself is left', () => {
    const newcomer = sittingStart(false);
    expect(sittingAfter(newcomer, { do: 'leave' })).toBe(newcomer);
    const menu = sittingStart(true);
    expect(sittingAfter(menu, { do: 'leave' })).toBe(menu);
  });
});

describe('what a page says', () => {
  it('is the words of the round on show, with its own count of steps', () => {
    const basics = faceOf(sittingStart(false));
    expect(basics).toMatchObject({ ...practiceSays(PRACTICE_START), end: false, recap: PRACTICE_RECAP, key: 'basics-add' });
    expect(basics.steps).toEqual({ done: 0, of: STEP_COUNT, line: 'Step 1 of 5' });

    const poll = faceOf(sittingAfter(sittingStart(true), { do: 'open', round: 'poll' }));
    expect(poll).toMatchObject({ ...pollSays(POLL_START), end: false, recap: POLL_RECAP, key: 'poll-pick' });
    expect(poll.steps).toEqual({ done: 0, of: POLL_STEP_COUNT, line: 'Step 1 of 4' });

    const map = faceOf(sittingAfter(sittingStart(true), { do: 'open', round: 'map' }));
    expect(map).toMatchObject({ ...mapSays(MAP_START), end: false, recap: MAP_RECAP, key: 'map-place' });
    expect(map.steps).toEqual({ done: 0, of: MAP_STEP_COUNT, line: 'Step 1 of 3' });
  });

  it('has no steps and nothing to tap on the page that offers the rounds', () => {
    const menu = faceOf(sittingStart(true));
    expect(menu).toMatchObject({ title: MENU_SAYS.title, words: MENU_SAYS.words, tap: null, steps: null, end: false, key: 'menu' });
    expect(MENU_SAYS.title.length).toBeLessThanOrEqual(18);
    expect(MENU_SAYS.words.length).toBeLessThanOrEqual(150);
    expect(MENU_SAYS.words).toContain('Nothing in it is saved');
  });

  it('is named differently at every step, so its words are said afresh', () => {
    for (const round of ROUNDS) {
      let sitting = sittingAfter(sittingStart(true), { do: 'open', round });
      const keys = [faceOf(sitting).key];
      for (const move of tapsOf(round)) {
        sitting = sittingAfter(sitting, move);
        keys.push(faceOf(sitting).key);
      }
      // The celebration in the basics is over the plan, and keeps the plan's words.
      const distinct = new Set(keys).size;
      expect(distinct).toBe(round === 'basics' ? keys.length - 1 : keys.length);
      for (const key of keys) expect(key.startsWith(`${round}-`)).toBe(true);
    }
  });

  it('names the pretend friends it is given', () => {
    const voting = after(sittingStart(true), [{ do: 'open', round: 'poll' }, { do: 'poll', tap: { do: 'pick' } }, { do: 'poll', tap: { do: 'ask' } }, { do: 'poll', tap: { do: 'start' } }]);
    expect(faceOf(voting, ['Sam', 'Leo']).words).toContain('Sam and Leo');
  });

  it('counts the steps as done on a last page', () => {
    for (const round of ROUNDS) {
      const face = faceOf(finished(sittingAfter(sittingStart(true), { do: 'open', round })));
      expect(face.steps?.done).toBe(face.steps?.of);
      expect(face.recap).toHaveLength(face.steps?.of ?? 0);
      expect(face.tap).toBeNull();
    }
  });
});

describe('a round, where it is offered', () => {
  it('has a short name, a line about it, and its own count of steps', () => {
    expect(ROUND_CARDS.basics.steps).toBe(STEP_COUNT);
    expect(ROUND_CARDS.poll.steps).toBe(POLL_STEP_COUNT);
    expect(ROUND_CARDS.map.steps).toBe(MAP_STEP_COUNT);
    for (const round of ROUNDS) {
      const card = ROUND_CARDS[round];
      expect(card.title.length).toBeGreaterThan(0);
      expect(card.title.length).toBeLessThanOrEqual(12);
      expect(card.words.length).toBeLessThanOrEqual(50);
      expect(`${card.title} ${card.words}`).not.toMatch(/[—–]/);
    }
    expect(new Set(ROUNDS.map((round) => ROUND_CARDS[round].title)).size).toBe(ROUNDS.length);
  });

  it('says how many steps in words', () => {
    expect(stepsCount(1)).toBe('1 step');
    expect(stepsCount(4)).toBe('4 steps');
  });

  it('is read out whole by a screen reader', () => {
    expect(roundSays('poll')).toBe("Try Polls. For when your group can't decide. 4 steps.");
    expect(roundSays('map')).toBe('Try The map. See where your ideas are. 3 steps.');
  });

  it('comes under a heading on a last page, and beside a way out on the page that offers them all', () => {
    expect(MORE_TO_TRY).toBe('More to try');
    expect(MENU_BAR).toEqual({ pill: 'Tutorial', close: 'Close', closeSays: 'Close the tutorial' });
  });
});
