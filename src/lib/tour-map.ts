// The practice map: a short practice round of its own, for finding out that an idea can have a
// place and that a group's ideas can be looked at on a map. It comes after the basics
// (src/lib/tour.ts), for anyone who wants it, and can be opened by itself from "Redo the
// tutorial" (src/lib/tour-rounds.ts).
//
// It keeps the rules of the first round. Each step asks for one tap, on a button that glows, and
// the tap is what moves it on. The map is the app's own map, drawn from made-up ideas, as the
// first round's garden is the app's own garden. Nothing in it is saved or sent anywhere, and
// like every map in the app it never asks where anyone is.
//
// The pretend group's ideas are in Barcelona, at well-known public places whose spots are taken
// from OpenStreetMap. A map has to be of somewhere, and nobody's own town can be known here.
//
// This file is the rules, with nothing in it that needs a phone. Drawing it is
// src/components/tour-map.tsx.

import type { Idea } from './data';
import { mapIdeas, toPins, type MapPin } from './map-pins';
import { placeOf, type Place } from './places';
import { KEEP_GOING, PRACTICE_IDEAS, PRACTICE_ME, practiceDays, practiceFriends, practiceIdeaId, practiceListId, practiceLists, stepWords, type PracticeIdea } from './tour';

/**
 * Where someone is in the practice map, in order. "place" waits for a place to be chosen for the
 * idea. "open" waits for a tap on the button that opens a group's map, and "look" is the map
 * itself, to look round. "end" is the last page.
 */
export const MAP_STAGES = ['place', 'open', 'look', 'end'] as const;

export type MapStage = (typeof MAP_STAGES)[number];

export type MapPractice = {
  at: MapStage;
  /** The place that was chosen for the idea, by its key. None until one is. */
  place: string | null;
  /** True once this device has turned out unable to draw the map. Going back then stops at the map's button. */
  noMap?: boolean;
};

/** How every practice map starts. */
export const MAP_START: MapPractice = { at: 'place', place: null };

/** One tap in the practice map. "seen" leaves the map: by its button, or with `failed` when the device could not draw it. */
export type MapMove = { do: 'place'; place: string } | { do: 'open' } | { do: 'seen'; failed?: boolean } | { do: 'back' };

/** The idea that is given a place: one of the three from the first round. */
export const MAP_IDEA: PracticeIdea = PRACTICE_IDEAS.find((idea) => idea.key === 'beach') ?? PRACTICE_IDEAS[0];

/** What was searched for, as the box on the form would show it. */
export const MAP_SEARCH = 'beach';

/** A place offered in the practice map. */
export type PracticePlace = { key: string; place: Place };

/** The places to choose between: what a search for a beach in Barcelona would find. */
export const PRACTICE_PLACES: PracticePlace[] = [
  { key: 'barceloneta', place: { name: 'Barceloneta Beach', area: 'La Barceloneta, Barcelona, Spain', lat: 41.37933, lng: 2.19297, source: 'search' } },
  { key: 'nova-icaria', place: { name: 'Nova Icària Beach', area: 'La Vila Olímpica, Barcelona, Spain', lat: 41.39021, lng: 2.20173, source: 'search' } },
  { key: 'bogatell', place: { name: 'Bogatell Beach', area: 'El Poblenou, Barcelona, Spain', lat: 41.39395, lng: 2.20667, source: 'search' } },
];

/** The pretend group's other ideas that have places already. One has a date, so the map shows what a plan's pin looks like. */
const MAP_OTHERS: (PracticeIdea & { place: Place; planned?: boolean })[] = [
  { key: 'park', title: 'Park picnic', list: 'Day trips', place: { name: 'Park Güell', area: 'La Salut, Barcelona, Spain', lat: 41.41423, lng: 2.15246, source: 'search' } },
  { key: 'market', title: 'Market lunch', list: 'Food', place: { name: 'La Boqueria Market', area: 'El Raval, Barcelona, Spain', lat: 41.38174, lng: 2.17155, source: 'search' } },
  { key: 'film', title: 'Open-air film', list: 'Movies', planned: true, place: { name: 'Montjuïc Castle', area: 'Montjuïc, Barcelona, Spain', lat: 41.36338, lng: 2.16614, source: 'search' } },
];

/** The place that was chosen, if one was. */
export function chosenPlace(practice: MapPractice): Place | null {
  return PRACTICE_PLACES.find((found) => found.key === practice.place)?.place ?? null;
}

/**
 * The practice map after a tap. A tap that does not belong to the step on show changes nothing,
 * and the very same round is handed back. "back" undoes one step, and changes nothing at the
 * first.
 */
export function mapAfter(now: MapPractice, move: MapMove): MapPractice {
  switch (move.do) {
    case 'place':
      return now.at === 'place' && PRACTICE_PLACES.some((found) => found.key === move.place) ? { at: 'open', place: move.place } : now;
    case 'open':
      return now.at === 'open' ? { ...now, at: 'look' } : now;
    case 'seen':
      if (now.at !== 'look') return now;
      return move.failed ? { ...now, at: 'end', noMap: true } : { ...now, at: 'end' };
    case 'back':
      if (now.at === 'open') return MAP_START;
      if (now.at === 'look') return { ...now, at: 'open' };
      // From the last page, back onto the map. Where the map could not be drawn that would come
      // straight back here, so it is the step with the map's button.
      if (now.at === 'end') return { ...now, at: now.noMap ? 'open' : 'look' };
      return now;
  }
}

/** The practice map has three steps a person counts: give an idea a place, open the map, look round. */
export const MAP_STEP_COUNT = 3;

/** How many of the three steps are finished. */
export function mapStepsDone(at: MapStage): number {
  if (at === 'place') return 0;
  if (at === 'open') return 1;
  if (at === 'look') return 2;
  return MAP_STEP_COUNT;
}

/** The line beside the bar at the top: which step this is, or that they are all done. */
export function mapStepLine(at: MapStage): string {
  return stepWords(mapStepsDone(at), MAP_STEP_COUNT);
}

/**
 * What the two ways onto the map are called: `shortcut` is the word on its chip among the
 * shortcuts at the top of a group's page, and `card` is the word on an idea's card.
 */
export const MAP_BUTTONS = { shortcut: 'Map', card: 'Map' } as const;

/**
 * The words over each step, as in the first round: a short title, a sentence or two that say
 * why, and on a line of its own the one thing to tap.
 */
export function mapSays(practice: MapPractice): { title: string; words: string; tap: string | null } {
  const idea = MAP_IDEA.title;
  switch (practice.at) {
    case 'place':
      return { title: 'Give it a place', words: `An idea can say where it is. You search for the place when you add or change the idea. These are for ${idea}.`, tap: 'Tap a place' };
    case 'open':
      return { title: 'Open the map', words: `${idea} has a place now. Once an idea has one, a ${MAP_BUTTONS.shortcut} shortcut shows up at the top of your group's page. ${MAP_BUTTONS.card} on the card opens it too.`, tap: `Tap ${MAP_BUTTONS.shortcut}` };
    case 'look':
      return { title: 'Your ideas, mapped', words: 'Every idea with a place is a daisy in the colour of its list. Tap one to see which idea it is.', tap: `Tap ${KEEP_GOING} when you have looked` };
    case 'end':
      return { title: "That's the map", words: "Another way to look at your group's ideas. It works the same way with your own:", tap: null };
  }
}

/** What the last page lists: the three steps again, each in a line. */
export const MAP_RECAP: { title: string; words: string }[] = [
  { title: 'Give ideas a place', words: 'Search for it or drop a pin, as you add or edit an idea.' },
  { title: 'Open the map', words: `Tap ${MAP_BUTTONS.shortcut} at the top of your group's page.` },
  { title: 'Tap a daisy', words: 'See the idea, open it in your maps app, or plan it.' },
];

/**
 * The pretend group's ideas as a real group would have them, so the round can hand them to the
 * app's own card and the app's own map. The newcomer's idea comes first, with the place that was
 * chosen for it once one has been. The planned one is a week from this Saturday.
 */
export function practiceMapIdeas(practice: MapPractice, now: Date, friends: [string, string] = practiceFriends()): Idea[] {
  const moment = now.toISOString();
  const days = practiceDays(now);
  const planned = days[days.length - 1].when.toISOString();
  const idea = (from: PracticeIdea, place: Place | null, addedBy: string, when: string | null): Idea => ({
    id: practiceIdeaId(from.key),
    list_id: practiceListId(from.list),
    title: from.title,
    link: null,
    note: null,
    added_by: addedBy,
    planned_for: when,
    created_at: moment,
    place,
  });
  return [idea(MAP_IDEA, chosenPlace(practice), PRACTICE_ME, null), ...MAP_OTHERS.map((other, at) => idea(other, other.place, friends[at % friends.length], other.planned ? planned : null))];
}

/** The newcomer's idea among them. */
export function practiceMapIdea(practice: MapPractice, now: Date, friends?: [string, string]): Idea {
  return practiceMapIdeas(practice, now, friends)[0];
}

/** The pins of the practice map, made by the code that makes a real group's (`toPins`). */
export function practiceMapPins(practice: MapPractice, now: Date): MapPin[] {
  return toPins(mapIdeas(practiceMapIdeas(practice, now)).placed, practiceLists(), now);
}

/**
 * What the map says under it about the daisy that was tapped. A real map brings up the idea's
 * sheet there, with its votes and its buttons.
 */
export function pinSays(idea: Pick<Idea, 'title' | 'planned_for' | 'place'>): string {
  if (idea.planned_for) return `${idea.title} has a date, so its daisy has a ring and says the day.`;
  const place = placeOf(idea.place);
  return place ? `${idea.title} is at ${place.name}.` : idea.title;
}
