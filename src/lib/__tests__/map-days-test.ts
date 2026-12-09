import type { Member, Reaction } from '../data';
import {
  chipLabel,
  dayPinIds,
  dayPins,
  dayStops,
  dayTitle,
  daysOf,
  dayWords,
  FREE_FROM,
  FREE_MINUTES,
  FREE_TO,
  freeBetween,
  isDay,
  MOST_NEARBY,
  nearbyLine,
  nearbySomeday,
  partHeading,
  partOf,
  partWords,
  placeInDay,
  planDay,
  runPlaces,
  settledWhen,
  sharedPlace,
  somedayNearWords,
  tookMinutes,
  whenChips,
  type DayIdea,
} from '../map-days';
import { mapIdeas } from '../map-pins';
import type { Place } from '../places';

// Wednesday 9 December 2026, half past ten in the morning.
const NOW = new Date(2026, 11, 9, 10, 30);
const TODAY = '2026-12-09';
const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).toISOString();

const place = (name: string, area: string, lat: number, lng: number): Place => ({ name, area, lat, lng, source: 'search' });
const PARK = place('Park Güell', 'Gràcia, Barcelona, Spain', 41.4145, 2.1527);
const TAPAS = place('El Xampanyet', 'El Born, Barcelona, Spain', 41.3847, 2.1816);
const FLAMENCO = place('Tablao Cordobés', 'Gothic Quarter, Barcelona, Spain', 41.3809, 2.1735);
const ROOFTOP = place('Rooftop bar', 'Barceloneta, Barcelona, Spain', 41.3784, 2.1925);
const VICENS = place('Casa Vicens', 'Gràcia, Barcelona, Spain', 41.4035, 2.1506);
const SEVILLE = place('Plaza de España', 'Seville, Spain', 37.3772, -5.9869);

const idea = (id: string, when: string | null, where: Place | null, more: Partial<DayIdea> = {}): DayIdea => ({ id, list_id: 'bcn', title: id, planned_for: when, planned_until: null, place: where, takes: null, ...more });

/** The day in the mock: one thing in the morning, a long gap, three in the evening. */
const today = [idea('park', at(9, 9), PARK), idea('tapas', at(9, 19), TAPAS, { takes: 'short' }), idea('flamenco', at(9, 20, 30), FLAMENCO, { takes: 'short' }), idea('rooftop', at(9, 22), ROOFTOP)];

describe('the days a plan covers', () => {
  it('is one day for a plan of one moment, and none for an idea with no date', () => {
    expect(daysOf(idea('a', at(9, 19), null))).toEqual([TODAY]);
    expect(daysOf(idea('a', null, null))).toEqual([]);
  });

  it('is every day of a plan that lasts several', () => {
    expect(daysOf(idea('a', at(9, 15), null, { planned_until: at(11, 15) }))).toEqual(['2026-12-09', '2026-12-10', '2026-12-11']);
  });

  it('tells a day from "all" and "someday"', () => {
    expect(isDay(TODAY)).toBe(true);
    expect(isDay('all')).toBe(false);
    expect(isDay('someday')).toBe(false);
    expect(isDay('2026-02-31')).toBe(false);
  });
});

describe('the "when" row', () => {
  it('names a day the way its chip says it', () => {
    expect(chipLabel('2026-12-09', NOW)).toBe('Today');
    expect(chipLabel('2026-12-10', NOW)).toBe('Tomorrow');
    expect(chipLabel('2026-12-11', NOW)).toBe('Fri 11');
    expect(chipLabel('2026-12-07', NOW)).toBe('Mon 7');
  });

  it('is All, then each day with a plan soonest first, then Someday, each with its count', () => {
    const ideas = [...today, idea('a', at(10, 13), null), idea('b', at(10, 15), VICENS), idea('c', at(11, 20), null), idea('d', null, VICENS), idea('e', null, null)];
    expect(whenChips(ideas, NOW)).toEqual([
      { when: 'all', label: 'All', count: null },
      { when: '2026-12-09', label: 'Today', count: 4 },
      { when: '2026-12-10', label: 'Tomorrow', count: 2 },
      { when: '2026-12-11', label: 'Fri 11', count: 1 },
      { when: 'someday', label: 'Someday', count: 2 },
    ]);
  });

  it('counts every plan of a day, with a place or without', () => {
    expect(whenChips([idea('a', at(9, 19), null)], NOW)[1]).toEqual({ when: TODAY, label: 'Today', count: 1 });
  });

  it('leaves out a chip that would hold nothing', () => {
    expect(whenChips([], NOW)).toEqual([{ when: 'all', label: 'All', count: null }]);
    expect(whenChips([idea('a', at(12, 19), null)], NOW).map((c) => c.label)).toEqual(['All', 'Sat 12']);
    expect(whenChips([idea('a', null, null)], NOW).map((c) => c.label)).toEqual(['All', 'Someday']);
  });

  it('keeps a plan whose day has gone by and is not done yet, before today', () => {
    expect(whenChips([idea('late', at(7, 19), null), idea('a', at(9, 19), null)], NOW).map((c) => c.label)).toEqual(['All', 'Mon 7', 'Today']);
  });

  it('gives a long plan a chip for the day it starts, and for today and tomorrow while it runs, and not one for every day', () => {
    const long = idea('challenge', at(1, 8), null, { planned_until: at(30, 8) });
    expect(whenChips([long], NOW).map((c) => c.label)).toEqual(['All', 'Tue 1', 'Today', 'Tomorrow']);
    const ahead = idea('trip', at(20, 8), null, { planned_until: at(24, 8) });
    expect(whenChips([ahead], NOW).map((c) => c.label)).toEqual(['All', 'Sun 20']);
  });

  it('counts a long plan on every day it covers that has a chip', () => {
    const trip = idea('trip', at(10, 8), null, { planned_until: at(12, 8) });
    const chips = whenChips([trip, idea('a', at(11, 19), null), idea('b', at(12, 19), null)], NOW);
    expect(chips.map((c) => [c.label, c.count])).toEqual([['All', null], ['Tomorrow', 1], ['Fri 11', 2], ['Sat 12', 2]]);
  });

  it('falls back to All when the day it was set to no longer has a chip', () => {
    const chips = whenChips(today, NOW);
    expect(settledWhen(TODAY, chips)).toBe(TODAY);
    expect(settledWhen('2026-12-25', chips)).toBe('all');
    expect(settledWhen('someday', chips)).toBe('all');
    expect(settledWhen('all', chips)).toBe('all');
  });
});

describe('the parts of a day', () => {
  it('is morning before noon, afternoon to 5 PM, and evening from then', () => {
    expect(partOf(0)).toBe('morning');
    expect(partOf(11 * 60 + 59)).toBe('morning');
    expect(partOf(12 * 60)).toBe('afternoon');
    expect(partOf(16 * 60 + 59)).toBe('afternoon');
    expect(partOf(17 * 60)).toBe('evening');
    expect(partOf(23 * 60 + 59)).toBe('evening');
  });

  it('has a heading for each, and says them differently for today', () => {
    expect((['morning', 'afternoon', 'evening'] as const).map((p) => partHeading(p, false))).toEqual(['Morning', 'Afternoon', 'Evening']);
    expect((['morning', 'afternoon', 'evening'] as const).map((p) => partHeading(p, true))).toEqual(['This morning', 'This afternoon', 'Tonight']);
    expect(partHeading('anytime', true)).toBe('Anytime');
    expect((['morning', 'afternoon', 'evening'] as const).map((p) => partWords(p, true))).toEqual(['this morning', 'this afternoon', 'tonight']);
    expect((['morning', 'afternoon', 'evening'] as const).map((p) => partWords(p, false))).toEqual(['the morning', 'the afternoon', 'the evening']);
  });
});

describe('how long a plan lasts, and free time', () => {
  it('goes by the "Good for" tag', () => {
    expect([tookMinutes('short'), tookMinutes('medium'), tookMinutes('long'), tookMinutes(null), tookMinutes(undefined), tookMinutes('other')]).toEqual([60, 180, 360, 120, 120, 120]);
  });

  it('is the stretch from when one plan is taken to end until the next starts', () => {
    // 9 AM with no tag is taken to end at 11 AM.
    expect(freeBetween({ at: 9 * 60 }, { at: 19 * 60 })).toEqual({ from: 11 * 60, to: 19 * 60 });
    expect(freeBetween({ at: 9 * 60, takes: 'medium' }, { at: 19 * 60 })).toEqual({ from: 12 * 60, to: 19 * 60 });
  });

  it('has to be two hours or more', () => {
    expect(FREE_MINUTES).toBe(120);
    expect(freeBetween({ at: 9 * 60, takes: 'short' }, { at: 12 * 60 })).toEqual({ from: 10 * 60, to: 12 * 60 });
    expect(freeBetween({ at: 9 * 60, takes: 'short' }, { at: 11 * 60 + 59 })).toBeNull();
    expect(freeBetween({ at: 19 * 60, takes: 'short' }, { at: 20 * 60 + 30 })).toBeNull();
    // One plan that runs into the next leaves nothing free.
    expect(freeBetween({ at: 9 * 60, takes: 'long' }, { at: 12 * 60 })).toBeNull();
  });

  it('is only counted between 8 AM and 11 PM', () => {
    expect([FREE_FROM, FREE_TO]).toEqual([8 * 60, 23 * 60]);
    // A plan at 4 AM for an hour: the free time is counted from 8, not from 5.
    expect(freeBetween({ at: 4 * 60, takes: 'short' }, { at: 12 * 60 })).toEqual({ from: 8 * 60, to: 12 * 60 });
    expect(freeBetween({ at: 4 * 60, takes: 'short' }, { at: 9 * 60 + 30 })).toBeNull();
    // And up to 11 PM, not on to a plan at half past eleven.
    expect(freeBetween({ at: 20 * 60, takes: 'short' }, { at: 23 * 60 + 30 })).toEqual({ from: 21 * 60, to: 23 * 60 });
    expect(freeBetween({ at: 20 * 60 + 30, takes: 'short' }, { at: 23 * 60 + 30 })).toBeNull();
  });
});

describe('the plans of a day', () => {
  it('are in order of time, numbered, whatever order they came in', () => {
    const stops = dayStops([today[2], today[0], today[3], today[1]], TODAY, NOW);
    expect(stops.map((s) => [s.idea.id, s.number, s.at])).toEqual([['park', 1, 540], ['tapas', 2, 1140], ['flamenco', 3, 1230], ['rooftop', 4, 1320]]);
  });

  it('leave out plans of other days, ideas with no date, and nothing else', () => {
    const stops = dayStops([...today, idea('other', at(10, 9), PARK), idea('someday', null, PARK)], TODAY, NOW);
    expect(stops).toHaveLength(4);
    expect(dayStops(today, '2026-12-10', NOW)).toEqual([]);
  });

  it('keep a plan with no place in its place in the order, with no number', () => {
    const stops = dayStops([today[0], idea('call', at(9, 12), null), today[1]], TODAY, NOW);
    expect(stops.map((s) => [s.idea.id, s.number])).toEqual([['park', 1], ['call', null], ['tapas', 2]]);
    expect(stops[1].place).toBeNull();
  });

  it('give two plans at the same time each a number, in the order they came', () => {
    const stops = dayStops([idea('b', at(9, 19), TAPAS), idea('a', at(9, 19), ROOFTOP)], TODAY, NOW);
    expect(stops.map((s) => [s.idea.id, s.number])).toEqual([['b', 1], ['a', 2]]);
  });

  it('mark a plan whose time has gone by today, and never on another day', () => {
    const stops = dayStops(today, TODAY, NOW);
    expect(stops.map((s) => s.past)).toEqual([true, false, false, false]);
    expect(dayStops([idea('a', at(10, 9), PARK)], '2026-12-10', NOW)[0].past).toBe(false);
  });

  it('put a plan of several days on every day it covers, with its time only on the first', () => {
    const trip = idea('trip', at(9, 15), SEVILLE, { planned_until: at(11, 15) });
    expect(dayStops([trip], '2026-12-09', NOW)[0]).toMatchObject({ at: 15 * 60, number: 1, span: { day: 1, of: 3 } });
    expect(dayStops([trip], '2026-12-10', NOW)[0]).toMatchObject({ at: null, number: null, span: { day: 2, of: 3 } });
    expect(dayStops([trip], '2026-12-11', NOW)[0]).toMatchObject({ at: null, number: null, span: { day: 3, of: 3 } });
    expect(dayStops([trip], '2026-12-12', NOW)).toEqual([]);
  });

  it('put plans with no time of day first, with no number', () => {
    const anytime = idea('trip', at(9, 0), SEVILLE, { planned_until: at(10, 0) });
    const stops = dayStops([today[0], anytime], TODAY, NOW);
    expect(stops.map((s) => [s.idea.id, s.at, s.number])).toEqual([['trip', null, null], ['park', 540, 1]]);
  });
});

describe('a day worked out', () => {
  const day = planDay(today, TODAY, NOW);

  it('is headed by the day and the place its stops share', () => {
    expect(day.title).toBe('Today in Barcelona');
    expect(day.line).toBe('4 plans, in order of time');
    expect(day.today).toBe(true);
  });

  it('has its timetable grouped by part of the day, with the free time between', () => {
    expect(day.rows.map((row) => (row.kind === 'stop' ? `${row.stop.number} ${row.stop.idea.id}` : row.label))).toEqual([
      'This morning',
      '1 park',
      'Free from 11 AM to 7 PM',
      'Tonight',
      '2 tapas',
      '3 flamenco',
      '4 rooftop',
    ]);
  });

  it('says how far the next stop is in a straight line, and for the last where it is', () => {
    const subs = Object.fromEntries(day.rows.flatMap((row) => (row.kind === 'stop' ? [[row.stop.idea.id, row.sub]] : [])));
    expect(subs.tapas).toMatch(/^\d\.\d km to the next stop$/);
    expect(subs.flamenco).toMatch(/^\d\.\d km to the next stop$/);
    expect(subs.rooftop).toBe('Barceloneta');
    // The one stop of the morning has no next stop to walk to: the evening's is not it.
    expect(subs.park).toBe('Gràcia');
  });

  it('says how long the stop before free time is taken to last, when it has a tag, since the free time is counted from that', () => {
    const tagged = planDay([idea('park', at(9, 9), PARK, { takes: 'medium' }), today[1]], TODAY, NOW);
    expect(tagged.rows.map((row) => (row.kind === 'stop' ? row.sub : row.label))).toEqual(['This morning', 'A few hours', 'Free from 12 PM to 7 PM', 'Tonight', 'El Born']);
  });

  it('says distances in miles where miles are used', () => {
    const miles = planDay(today, TODAY, NOW, true);
    expect(miles.rows.find((row) => row.kind === 'stop' && row.stop.idea.id === 'tapas')).toMatchObject({ sub: expect.stringMatching(/^\d\.\d mi to the next stop$/) });
  });

  it('remembers which stop each stretch of free time follows', () => {
    const free = day.rows.find((row) => row.kind === 'free');
    expect(free).toMatchObject({ from: 11 * 60, to: 19 * 60, part: 'morning' });
    expect(free?.kind === 'free' && free.before.idea.id).toBe('park');
  });

  it('has a run for each group of stops with no free time between them', () => {
    expect(day.runs.map((run) => [run.part, run.stops.map((s) => s.idea.id)])).toEqual([['morning', ['park']], ['evening', ['tapas', 'flamenco', 'rooftop']]]);
    expect(runPlaces(day.runs[1])).toEqual([TAPAS, FLAMENCO, ROOFTOP]);
  });

  it('names the run its button opens when there is more than one, and gives each earlier run a way in beside its heading', () => {
    expect(day.main).toEqual({ run: 1, label: 'Open tonight in Maps' });
    expect(day.rows.filter((row) => row.kind === 'part').map((row) => (row.kind === 'part' ? [row.label, row.open] : null))).toEqual([['This morning', 0], ['Tonight', null]]);
  });

  it('opens the whole day with one button when it is one run', () => {
    const evening = planDay(today.slice(1), TODAY, NOW);
    expect(evening.main).toEqual({ run: 0, label: 'Open the day in Maps' });
    expect(evening.rows.filter((row) => row.kind === 'part').every((row) => row.kind === 'part' && row.open === null)).toBe(true);
  });

  it('says the parts of another day without "this" and "tonight"', () => {
    const tomorrow = planDay([idea('a', at(10, 9), PARK), idea('b', at(10, 19), TAPAS)], '2026-12-10', NOW);
    expect(tomorrow.title).toBe('Tomorrow in Barcelona');
    expect(tomorrow.rows.filter((row) => row.kind === 'part').map((row) => (row.kind === 'part' ? row.label : ''))).toEqual(['Morning', 'Evening']);
    expect(tomorrow.main?.label).toBe('Open the evening in Maps');
    const friday = planDay([idea('a', at(11, 9), PARK)], '2026-12-11', NOW);
    expect(friday.title).toBe('Friday 11 December in Barcelona');
    expect(friday.line).toBe('1 plan');
  });

  it('joins the numbered stops with a line, faint where free time comes between two', () => {
    expect(day.lines.map((line) => line.faint)).toEqual([true, false, false]);
    expect(day.lines[0]).toMatchObject({ from: { lat: PARK.lat, lng: PARK.lng }, to: { lat: TAPAS.lat, lng: TAPAS.lng } });
    expect(day.lines[2].to).toEqual({ lat: ROOFTOP.lat, lng: ROOFTOP.lng });
  });

  it('keeps a plan with no place in the timetable, out of the line and out of the runs', () => {
    const withCall = planDay([today[1], idea('call', at(9, 19, 30), null), today[2]], TODAY, NOW);
    expect(withCall.rows.map((row) => (row.kind === 'stop' ? `${row.stop.number ?? '-'} ${row.stop.idea.id}: ${row.sub}` : row.label))).toEqual([
      'Tonight',
      expect.stringMatching(/^1 tapas: \d\.\d km to the next stop$/),
      '- call: No place yet',
      '2 flamenco: Gothic Quarter',
    ]);
    expect(withCall.lines).toHaveLength(1);
    expect(withCall.runs[0].stops.map((s) => s.idea.id)).toEqual(['tapas', 'flamenco']);
    expect(withCall.line).toBe('3 plans, in order of time');
  });

  it('puts plans with no time of day under "Anytime", out of the line, saying which day of a long plan this is', () => {
    const trip = idea('trip', at(8, 15), SEVILLE, { planned_until: at(10, 15) });
    const mixed = planDay([trip, today[1]], TODAY, NOW);
    expect(mixed.rows.map((row) => (row.kind === 'stop' ? `${row.stop.idea.id}: ${row.sub}` : row.label))).toEqual(['Anytime', 'trip: Day 2 of 3 · Seville', 'Tonight', 'tapas: El Born']);
    expect(mixed.lines).toEqual([]);
    expect(mixed.runs).toHaveLength(1);
  });

  it('drops the place from the heading when the stops are in two cities, or have no area to go by', () => {
    expect(planDay([today[0], idea('s', at(9, 19), SEVILLE)], TODAY, NOW).title).toBe('Today');
    expect(planDay([idea('pin', at(9, 19), { ...PARK, area: '', source: 'pin' })], TODAY, NOW).title).toBe('Today');
    expect(planDay([idea('call', at(9, 19), null)], TODAY, NOW).title).toBe('Today');
  });

  it('has nothing to open when no plan of the day has both a time and a place', () => {
    const none = planDay([idea('call', at(9, 19), null)], TODAY, NOW);
    expect(none.main).toBeNull();
    expect(none.runs).toEqual([]);
  });

  it('gives a second heading for the same part of the day after free time within it', () => {
    const morning = planDay([idea('a', at(9, 8), PARK, { takes: 'short' }), idea('b', at(9, 11, 30), VICENS)], TODAY, NOW);
    expect(morning.rows.map((row) => (row.kind === 'stop' ? row.stop.idea.id : row.label))).toEqual(['This morning', 'a', 'Free from 9 AM to 11:30 AM', 'This morning', 'b']);
    expect(morning.main?.label).toBe('Open this morning in Maps');
  });
});

describe('the place a day shares', () => {
  it('is the town every stop is in: not the part of town, and never the country', () => {
    expect(sharedPlace([PARK, TAPAS, ROOFTOP])).toBe('Barcelona');
    expect(sharedPlace([PARK, VICENS])).toBe('Barcelona');
    expect(sharedPlace([PARK])).toBe('Barcelona');
    expect(sharedPlace([PARK, SEVILLE])).toBeNull();
  });

  it('goes by the places that have an area, and is nothing when none has', () => {
    expect(sharedPlace([PARK, null, { ...TAPAS, area: '' }])).toBe('Barcelona');
    expect(sharedPlace([null, { ...TAPAS, area: '' }])).toBeNull();
    expect(sharedPlace([])).toBeNull();
    // An area of one part is all there is to go by.
    expect(sharedPlace([{ ...PARK, area: 'Barcelona' }, { ...TAPAS, area: 'El Born, Barcelona, Spain' }])).toBe('Barcelona');
  });
});

describe('a day in full', () => {
  it('is Today, Tomorrow, or the day written out', () => {
    expect(dayTitle('2026-12-09', NOW)).toBe('Today');
    expect(dayTitle('2026-12-10', NOW)).toBe('Tomorrow');
    expect(dayTitle('2026-12-11', NOW)).toBe('Friday 11 December');
    expect(dayTitle('2027-01-02', NOW)).toBe('Saturday 2 January');
  });
});

describe('a day in a few words', () => {
  const words = (ideas: DayIdea[], key = TODAY) => dayWords(dayStops(ideas, key, NOW));

  it('says when things start, with "then" across free time', () => {
    expect(words(today)).toBe('9 AM, then 7 PM to late');
    expect(words([today[0]])).toBe('9 AM');
    expect(words([today[1], today[2]])).toBe('Both in the evening');
    expect(words([today[0], idea('lunch', at(9, 13), TAPAS), today[1]])).toBe('9 AM, then 1 PM, then 7 PM');
  });

  it('says so when everything is in one part of the day', () => {
    expect(words([idea('a', at(10, 13), TAPAS), idea('b', at(10, 15), VICENS)], '2026-12-10')).toBe('Both in the afternoon');
    expect(words([idea('a', at(10, 13), TAPAS, { takes: 'short' }), idea('b', at(10, 14), VICENS, { takes: 'short' }), idea('c', at(10, 15), PARK)], '2026-12-10')).toBe('All in the afternoon');
  });

  it('says a stretch with no free time in it from its first start to its last', () => {
    expect(words([idea('a', at(9, 15), TAPAS), idea('b', at(9, 18), VICENS)])).toBe('3 PM to 6 PM');
  });

  it('says "Anytime" for a day with nothing at a set time, and adds plans with no time to one that has', () => {
    const trip = idea('trip', at(8, 15), SEVILLE, { planned_until: at(10, 15) });
    expect(words([trip])).toBe('Anytime');
    expect(words([trip, today[1]])).toBe('7 PM, and one at any time');
  });
});

describe('filling free time', () => {
  const members: Member[] = ['ann', 'bo', 'cy'].map((user_id) => ({ user_id, name: user_id, color: '#fff', photo: null }));
  const up = (ideaId: string, who: string): Reaction => ({ idea_id: ideaId, user_id: who, emoji: '👍' });
  const down = (ideaId: string, who: string): Reaction => ({ idea_id: ideaId, user_id: who, emoji: '👎' });
  const gate = idea('gate', null, place('The gate', 'Gràcia, Barcelona, Spain', 41.4138, 2.153), { takes: 'short' });
  const vicens = idea('vicens', null, VICENS, { takes: 'medium' });
  const ideas = [vicens, gate, idea('far', null, SEVILLE), idea('nowhere', null, null), idea('dated', at(12, 9), VICENS)];

  it('finds the someday ideas within a short walk of the stop, nearest first', () => {
    const found = nearbySomeday(PARK, ideas, []);
    expect(found.map((f) => f.idea.id)).toEqual(['gate', 'vicens']);
    expect(found[0].km).toBeLessThan(found[1].km);
    expect(found[1].place).toEqual(VICENS);
  });

  it('leaves out an idea someone has said "Eh" to, as "Pick for us" does', () => {
    expect(nearbySomeday(PARK, ideas, [down('gate', 'bo'), up('gate', 'ann')]).map((f) => f.idea.id)).toEqual(['vicens']);
  });

  it('leaves out ideas that cannot be given a date', () => {
    expect(nearbySomeday(PARK, ideas, [], (i) => i.id !== 'vicens').map((f) => f.idea.id)).toEqual(['gate']);
  });

  it('offers five at most, and reaches as far as it is told to', () => {
    const many = Array.from({ length: 9 }, (_, n) => idea(`n${n}`, null, place(`Spot ${n}`, '', PARK.lat + n * 0.0005, PARK.lng)));
    expect(nearbySomeday(PARK, many, [])).toHaveLength(MOST_NEARBY);
    expect(nearbySomeday(PARK, ideas, [], () => true, 0.2).map((f) => f.idea.id)).toEqual(['gate']);
  });

  it('says how many there are near which stop', () => {
    expect(somedayNearWords(3, 'morning')).toBe('3 someday ideas are near your morning stop');
    expect(somedayNearWords(1, 'evening')).toBe('1 someday idea is near your evening stop');
    expect(somedayNearWords(0, 'afternoon')).toBeNull();
  });

  it('says how far each is, how long it takes, and how many are in', () => {
    const [nearGate, nearVicens] = nearbySomeday(PARK, ideas, []);
    expect(nearbyLine(nearVicens, members, [up('vicens', 'ann'), up('vicens', 'bo')])).toMatch(/^1\.\d km away · A few hours · 2 are in$/);
    expect(nearbyLine(nearGate, members, [up('gate', 'ann')])).toMatch(/^(under )?0\.1 km away · An hour or so · 1 is in$/);
    expect(nearbyLine(nearGate, members, members.map((m) => up('gate', m.user_id)))).toMatch(/ · All in$/);
    expect(nearbyLine(nearGate, members, [])).toMatch(/^(under )?0\.1 km away · An hour or so$/);
    expect(nearbyLine(nearVicens, members, [], true)).toMatch(/^0\.\d mi away · A few hours$/);
    // Someone who has left the group is not counted.
    expect(nearbyLine(nearGate, members, [up('gate', 'gone')])).not.toMatch(/in$/);
  });
});

describe('one plan among the others of its day', () => {
  it('says where it comes in order of time', () => {
    expect(placeInDay(today[2], today, NOW)).toBe('3rd of 4 plans that day');
    expect(placeInDay(today[0], today, NOW)).toBe('1st of 4 plans that day');
    expect(placeInDay(today[1], today, NOW)).toBe('2nd of 4 plans that day');
    expect(placeInDay(today[3], today, NOW)).toBe('4th of 4 plans that day');
  });

  it('says nothing for the only plan of a day, one with no time of day, or an idea with no date', () => {
    expect(placeInDay(today[0], [today[0]], NOW)).toBeNull();
    expect(placeInDay(idea('x', null, PARK), today, NOW)).toBeNull();
    const anytime = idea('trip', at(9, 0), SEVILLE, { planned_until: at(10, 0) });
    expect(placeInDay(anytime, [...today, anytime], NOW)).toBeNull();
  });

  it('counts eleventh, twelfth and thirteenth properly', () => {
    const many = Array.from({ length: 13 }, (_, n) => idea(`p${n}`, at(9, 8 + n), PARK));
    expect(placeInDay(many[10], many, NOW)).toBe('11th of 13 plans that day');
    expect(placeInDay(many[11], many, NOW)).toBe('12th of 13 plans that day');
    expect(placeInDay(many[12], many, NOW)).toBe('13th of 13 plans that day');
  });
});

describe('a day on the map', () => {
  const lists = [{ id: 'bcn', name: 'Barcelona', color: '#D12C6A' }];
  const someday = idea('vicens', null, VICENS);
  const anytime = idea('trip', at(8, 15), SEVILLE, { planned_until: at(10, 15) });
  const noPlace = idea('call', at(9, 12), null);
  const all = [...today, someday, anytime, noPlace, idea('other', at(12, 9), ROOFTOP)];
  const placed = mapIdeas(all).placed;
  const day = planDay(all, TODAY, NOW);
  const pins = dayPins(day, placed, lists, NOW);
  const pin = (id: string) => pins.find((p) => p.id === id);

  it("draws the day's plans as numbered stops, each with its time", () => {
    expect(pin('park')).toMatchObject({ kind: 'stop', number: 1, time: '9 AM', color: '#D12C6A' });
    expect(pin('tapas')).toMatchObject({ kind: 'stop', number: 2, time: '7 PM' });
    expect(pin('flamenco')).toMatchObject({ kind: 'stop', number: 3, time: '8:30 PM' });
    expect(pin('rooftop')).toMatchObject({ kind: 'stop', number: 4, time: '10 PM' });
  });

  it('draws a stop whose time has gone by fainter', () => {
    expect(pin('park')?.faded).toBe(true);
    expect(pin('tapas')?.faded).toBe(false);
  });

  it('draws a plan of the day with no time of day as a ringed daisy, with no number and no tag', () => {
    expect(pin('trip')).toMatchObject({ planned: true, tag: null });
    expect(pin('trip')?.kind).toBeUndefined();
    expect(pin('trip')?.number).toBeUndefined();
  });

  it('shrinks every other idea to a dot, a plan of another day included, with no tag', () => {
    expect(pin('vicens')).toMatchObject({ kind: 'dot', planned: false, tag: null });
    expect(pin('other')).toMatchObject({ kind: 'dot', planned: false, tag: null });
  });

  it('has no pin for a plan with no place', () => {
    expect(pin('call')).toBeUndefined();
    expect(pins).toHaveLength(placed.length);
  });

  it('rings the someday ideas offered for free time, so they can be found', () => {
    const offered = dayPins(day, placed, lists, NOW, new Set(['vicens']));
    expect(offered.find((p) => p.id === 'vicens')).toMatchObject({ marked: true, planned: false, tag: null });
    expect(offered.find((p) => p.id === 'vicens')?.kind).toBeUndefined();
    // A stop stays a stop, whatever is marked.
    expect(dayPins(day, placed, lists, NOW, new Set(['park'])).find((p) => p.id === 'park')?.kind).toBe('stop');
  });

  it("is fitted to the day's plans that have a place, not to the dots round them", () => {
    expect(dayPinIds(day).sort()).toEqual(['flamenco', 'park', 'rooftop', 'tapas', 'trip']);
  });
});
