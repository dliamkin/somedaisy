import { mapIdeas } from '../map-pins';
import { distanceKm, placeOf } from '../places';
import { STARTER_LISTS } from '../theme';
import { KEEP_GOING, PRACTICE_IDEAS, PRACTICE_ME, practiceIdeaId, practiceLists, practiceLook } from '../tour';
import {
  chosenPlace,
  MAP_BUTTONS,
  MAP_IDEA,
  MAP_RECAP,
  MAP_SEARCH,
  MAP_STAGES,
  MAP_START,
  MAP_STEP_COUNT,
  mapAfter,
  mapSays,
  mapStepLine,
  mapStepsDone,
  pinSays,
  PRACTICE_PLACES,
  practiceMapIdea,
  practiceMapIdeas,
  practiceMapPins,
  type MapMove,
  type MapPractice,
  type MapStage,
} from '../tour-map';

// A Tuesday afternoon.
const NOW = new Date(2026, 11, 1, 15, 30);
const FIRST = PRACTICE_PLACES[0];

/** The taps that go through the whole practice map, in order. */
const TAPS: MapMove[] = [{ do: 'place', place: FIRST.key }, { do: 'open' }, { do: 'seen' }];

/** The practice map as it stands at a stage, having tapped through everything before it. */
function mapAt(stage: MapStage): MapPractice {
  let round = MAP_START;
  for (const tap of TAPS) {
    if (round.at === stage) break;
    round = mapAfter(round, tap);
  }
  expect(round.at).toBe(stage);
  return round;
}

describe('going through the practice map', () => {
  it('starts at choosing a place, with none chosen', () => {
    expect(MAP_START).toEqual({ at: 'place', place: null });
    expect(chosenPlace(MAP_START)).toBeNull();
  });

  it('takes one tap for each stage, in order, to the last page', () => {
    let round = MAP_START;
    const seen: MapStage[] = [round.at];
    for (const tap of TAPS) {
      round = mapAfter(round, tap);
      seen.push(round.at);
    }
    expect(seen).toEqual([...MAP_STAGES]);
  });

  it('ignores a tap that does not belong to the stage on show', () => {
    for (const stage of MAP_STAGES) {
      const round = mapAt(stage);
      const next = TAPS[MAP_STAGES.indexOf(stage)];
      for (const tap of TAPS) if (tap !== next) expect(mapAfter(round, tap)).toBe(round);
    }
  });

  it('cannot be hurried past a stage by tapping twice', () => {
    for (const tap of TAPS) {
      const once = mapAfter(mapAt(MAP_STAGES[TAPS.indexOf(tap)]), tap);
      expect(mapAfter(once, tap)).toBe(once);
    }
  });

  it('keeps the place that was chosen, whichever it was', () => {
    for (const found of PRACTICE_PLACES) {
      const round = mapAfter(MAP_START, { do: 'place', place: found.key });
      expect(round).toEqual({ at: 'open', place: found.key });
      expect(chosenPlace(round)).toEqual(found.place);
    }
  });

  it('does not take a place that was not offered', () => {
    expect(mapAfter(MAP_START, { do: 'place', place: 'somewhere-else' })).toBe(MAP_START);
  });

  it('goes back a stage at a time, from the last page to the first', () => {
    let round = mapAt('end');
    const seen: MapStage[] = [round.at];
    for (let i = 0; i < MAP_STAGES.length; i++) {
      const back = mapAfter(round, { do: 'back' });
      if (back === round) break;
      round = back;
      seen.push(round.at);
    }
    expect(seen).toEqual([...MAP_STAGES].reverse());
    expect(round).toEqual(MAP_START);
  });

  it('goes on to the last page where the map could not be drawn, and back from there to the Map shortcut', () => {
    const failed = mapAfter(mapAt('look'), { do: 'seen', failed: true });
    expect(failed.at).toBe('end');
    expect(failed.noMap).toBe(true);
    expect(mapAfter(failed, { do: 'back' }).at).toBe('open');
    expect(mapAfter(mapAt('end'), { do: 'back' }).at).toBe('look');
  });
});

describe('the steps a person counts in the practice map', () => {
  it('are three, one for each stage before the last page', () => {
    expect(MAP_STEP_COUNT).toBe(3);
    expect(MAP_STAGES.map(mapStepsDone)).toEqual([0, 1, 2, 3]);
  });

  it('are said in words', () => {
    expect(mapStepLine('place')).toBe('Step 1 of 3');
    expect(mapStepLine('open')).toBe('Step 2 of 3');
    expect(mapStepLine('look')).toBe('Step 3 of 3');
    expect(mapStepLine('end')).toBe('All 3 steps done');
  });
});

describe('the words over each step of the practice map', () => {
  it('are a short title and a sentence or two', () => {
    for (const stage of MAP_STAGES) {
      const says = mapSays(mapAt(stage));
      expect(says.title.length).toBeGreaterThan(0);
      // A title longer than this wraps on a small phone.
      expect(says.title.length).toBeLessThanOrEqual(18);
      expect(says.words.length).toBeGreaterThan(20);
      expect(says.words.length).toBeLessThanOrEqual(150);
    }
  });

  it('say the one thing to tap at every stage that waits for a tap', () => {
    for (const stage of MAP_STAGES) {
      const says = mapSays(mapAt(stage));
      if (stage === 'end') expect(says.tap).toBeNull();
      else expect(says.tap).toMatch(/^Tap /);
    }
    expect(mapSays(mapAt('look')).tap).toContain(KEEP_GOING);
  });

  it('name the idea the place is for, and both ways onto the map', () => {
    expect(mapSays(mapAt('place')).words).toContain(MAP_IDEA.title);
    expect(mapSays(mapAt('open')).words).toContain(MAP_IDEA.title);
    expect(mapSays(mapAt('open')).words).toContain("at the top of your group's page");
    expect(mapSays(mapAt('open')).tap).toBe(`Tap ${MAP_BUTTONS.shortcut}`);
    expect(mapSays(mapAt('open')).words).toContain(MAP_BUTTONS.card);
  });

  it('use the same words for the ways onto the map as a real group does', () => {
    expect(MAP_BUTTONS).toEqual({ shortcut: 'Map', card: 'Map' });
  });

  it('never ask anyone to press Next, and have no long dashes', () => {
    for (const stage of MAP_STAGES) {
      const says = mapSays(mapAt(stage));
      const all = `${says.title} ${says.words} ${says.tap ?? ''}`;
      expect(all).not.toMatch(/\bnext\b/i);
      expect(all).not.toMatch(/[—–]/);
    }
  });

  it('end by going over the three steps again', () => {
    expect(MAP_RECAP).toHaveLength(MAP_STEP_COUNT);
    for (const line of MAP_RECAP) {
      expect(line.title.length).toBeGreaterThan(0);
      expect(line.words.length).toBeLessThanOrEqual(70);
      expect(`${line.title} ${line.words}`).not.toMatch(/[—–]/);
    }
  });
});

describe('the places to choose between', () => {
  it('are a few, each with a name and a key of its own', () => {
    expect(PRACTICE_PLACES.length).toBeGreaterThanOrEqual(2);
    expect(PRACTICE_PLACES.length).toBeLessThanOrEqual(5);
    expect(new Set(PRACTICE_PLACES.map((found) => found.key)).size).toBe(PRACTICE_PLACES.length);
    expect(new Set(PRACTICE_PLACES.map((found) => found.place.name)).size).toBe(PRACTICE_PLACES.length);
  });

  it('are each a place the app would keep on an idea', () => {
    for (const found of PRACTICE_PLACES) expect(placeOf(found.place)).toEqual(found.place);
  });

  it('are what a search for the idea would find, all in one town', () => {
    expect(MAP_IDEA.title.toLowerCase()).toContain(MAP_SEARCH);
    for (const found of PRACTICE_PLACES) {
      expect(found.place.name.toLowerCase()).toContain(MAP_SEARCH);
      expect(distanceKm(found.place, FIRST.place)).toBeLessThan(10);
    }
  });
});

describe("the pretend group's ideas on the map", () => {
  it('start with the idea from the first round, which has no place until one is chosen', () => {
    expect(PRACTICE_IDEAS).toContain(MAP_IDEA);
    const before = practiceMapIdea(MAP_START, NOW);
    expect(before.id).toBe(practiceIdeaId(MAP_IDEA.key));
    expect(before.added_by).toBe(PRACTICE_ME);
    expect(placeOf(before.place)).toBeNull();
    expect(placeOf(practiceMapIdea(mapAt('open'), NOW).place)).toEqual(FIRST.place);
  });

  it('are each on a list a new group starts with', () => {
    const lists = practiceLists();
    for (const idea of practiceMapIdeas(mapAt('look'), NOW)) {
      const list = lists.find((l) => l.id === idea.list_id);
      expect(list).toBeDefined();
      expect(STARTER_LISTS).toContain(list?.name);
    }
  });

  it('have places near each other, so one map shows them all', () => {
    const { placed, unplaced } = mapIdeas(practiceMapIdeas(mapAt('look'), NOW));
    expect(unplaced).toEqual([]);
    expect(placed.length).toBeGreaterThanOrEqual(3);
    for (const one of placed) expect(distanceKm(one.place, FIRST.place)).toBeLessThan(15);
    // No two on the same spot, where one daisy would hide the other.
    for (const one of placed) for (const other of placed) if (one !== other) expect(distanceKm(one.place, other.place)).toBeGreaterThan(0.5);
  });

  it('are added by the two friends, but for the one being placed', () => {
    const ideas = practiceMapIdeas(mapAt('look'), NOW, ['Sam', 'Leo']);
    expect(ideas.slice(1).every((idea) => idea.added_by === 'Sam' || idea.added_by === 'Leo')).toBe(true);
  });

  it('become pins as a real group\'s do: a pin for every idea with a place, in the colour of its list', () => {
    expect(practiceMapPins(MAP_START, NOW).map((pin) => pin.id)).not.toContain(practiceIdeaId(MAP_IDEA.key));
    const pins = practiceMapPins(mapAt('look'), NOW);
    expect(pins).toHaveLength(practiceMapIdeas(mapAt('look'), NOW).length);
    const mine = pins.find((pin) => pin.id === practiceIdeaId(MAP_IDEA.key));
    expect(mine).toMatchObject({ title: MAP_IDEA.title, lat: FIRST.place.lat, lng: FIRST.place.lng, planned: false, tag: null });
    expect(mine?.color).toBe(practiceLook(MAP_IDEA).color);
    // More than one colour, so it can be seen that a daisy takes its list's.
    expect(new Set(pins.map((pin) => pin.color)).size).toBeGreaterThan(1);
  });

  it('include one with a date still to come, so the map shows what a plan looks like', () => {
    const planned = practiceMapPins(mapAt('look'), NOW).filter((pin) => pin.planned);
    expect(planned).toHaveLength(1);
    expect(planned[0].tag).toBeTruthy();
    const idea = practiceMapIdeas(mapAt('look'), NOW).find((one) => one.id === planned[0].id);
    expect(new Date(idea?.planned_for ?? 0).getTime()).toBeGreaterThan(NOW.getTime());
  });
});

describe('what the map says about a daisy that was tapped', () => {
  it('says where the idea is, in a line that fits', () => {
    for (const idea of practiceMapIdeas(mapAt('look'), NOW)) {
      const line = pinSays(idea);
      expect(line).toContain(idea.title);
      expect(line.length).toBeLessThanOrEqual(70);
      expect(line).not.toMatch(/[—–]/);
    }
    expect(pinSays(practiceMapIdea(mapAt('look'), NOW))).toBe(`${MAP_IDEA.title} is at ${FIRST.place.name}.`);
  });

  it('says what the ring means on the one with a date', () => {
    const planned = practiceMapIdeas(mapAt('look'), NOW).find((idea) => idea.planned_for);
    expect(planned && pinSays(planned)).toContain('has a date');
  });
});
