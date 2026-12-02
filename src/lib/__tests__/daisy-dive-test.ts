import { DIVE_MS, diveAfter, diveSize, HEART, LIFT_MS, NO_DIVE, SPIN_MS, WAIT_MOST, WAIT_SHOWS, zoomStops, type Dive, type DiveEvent } from '../daisy-dive';

// The daisy on a group's page, on an ordinary phone: 84 dots wide, near the top right.
const PHONE = { width: 390, height: 844 };
const DAISY = { x: 292, y: 139, size: 84 };

const START: DiveEvent = { is: 'start', from: DAISY, earned: 3, to: '/group/abc/garden', turn: 1 };

describe('how far the dive goes', () => {
  it('spreads the yellow past the corner of the screen farthest from the daisy', () => {
    const { reach } = diveSize(DAISY, PHONE.width, PHONE.height);
    const cx = DAISY.x + DAISY.size / 2;
    const cy = DAISY.y + DAISY.size / 2;
    for (const [x, y] of [[0, 0], [PHONE.width, 0], [0, PHONE.height], [PHONE.width, PHONE.height]]) expect(reach).toBeGreaterThan(Math.hypot(x - cx, y - cy));
    // And not wastefully far past it.
    expect(reach).toBeLessThan(Math.hypot(cx, PHONE.height - cy) * 1.1);
  });

  it("grows the daisy until its middle is that big", () => {
    const { reach, grows } = diveSize(DAISY, PHONE.width, PHONE.height);
    expect(DAISY.size * HEART * grows).toBeCloseTo(reach, 5);
    expect(grows).toBeGreaterThan(20);
  });

  it('covers the screen wherever the daisy is, even off the edge of it', () => {
    for (const from of [{ x: 0, y: 0, size: 84 }, { x: 600, y: 300, size: 84 }, { x: -200, y: -200, size: 84 }, { x: 150, y: 400, size: 64 }]) {
      const { reach } = diveSize(from, 1280, 800);
      const cx = from.x + from.size / 2;
      const cy = from.y + from.size / 2;
      for (const [x, y] of [[0, 0], [1280, 0], [0, 800], [1280, 800]]) expect(reach).toBeGreaterThan(Math.hypot(x - cx, y - cy));
    }
  });

  it('never divides by nothing for a daisy that was measured as having no size', () => {
    const { grows } = diveSize({ x: 10, y: 10, size: 0 }, PHONE.width, PHONE.height);
    expect(Number.isFinite(grows)).toBe(true);
    expect(grows).toBeGreaterThanOrEqual(1);
  });
});

describe('how the daisy grows through the dive', () => {
  const { at, scale } = zoomStops(64);

  it('starts at its own size and ends as big as asked', () => {
    expect(at[0]).toBe(0);
    expect(at[at.length - 1]).toBe(1);
    expect(scale[0]).toBe(1);
    expect(scale[scale.length - 1]).toBeCloseTo(64, 5);
    expect(scale).toHaveLength(at.length);
  });

  it('only ever grows, and by more each moment than the last', () => {
    for (let i = 1; i < scale.length; i++) {
      expect(at[i]).toBeGreaterThan(at[i - 1]);
      expect(scale[i]).toBeGreaterThan(scale[i - 1]);
      if (i > 1) expect(scale[i] - scale[i - 1]).toBeGreaterThan(scale[i - 1] - scale[i - 2]);
    }
  });

  it('starts gently: a tenth of the way in, the daisy is barely bigger', () => {
    const early = zoomStops(64, 10).scale[1];
    expect(early).toBeGreaterThan(1);
    expect(early).toBeLessThan(1.2);
  });

  it('stands still when there is nothing to grow to', () => {
    expect(zoomStops(1).scale.every((s) => s === 1)).toBe(true);
    expect(zoomStops(0.5).scale.every((s) => s === 1)).toBe(true);
  });
});

describe('where a dive has got to', () => {
  const diving = diveAfter(NO_DIVE, START);
  const covered = diveAfter(diving, { is: 'covered' });
  const lifting = diveAfter(covered, { is: 'arrived' });

  it('goes in, covers the screen, lifts off the garden, and is over', () => {
    expect(diving).toEqual({ stage: 'in', from: DAISY, earned: 3, to: '/group/abc/garden', turn: 1 });
    expect(covered.stage).toBe('covered');
    expect(lifting.stage).toBe('out');
    expect(diveAfter(lifting, { is: 'over' })).toBe(NO_DIVE);
  });

  it('keeps where it started, what the daisy looked like and where it leads, all the way', () => {
    for (const dive of [covered, lifting]) expect(dive).toMatchObject({ from: DAISY, earned: 3, to: '/group/abc/garden', turn: 1 });
  });

  it('does not start another while one is under way', () => {
    const again: DiveEvent = { ...START, to: '/group/other/garden', turn: 2 };
    for (const dive of [diving, covered, lifting]) expect(diveAfter(dive, again)).toBe(dive);
  });

  it('is not moved on by anything out of turn', () => {
    const steps: [Dive, DiveEvent['is'][]][] = [
      [NO_DIVE, ['covered', 'arrived', 'over']],
      [diving, ['arrived', 'over']],
      [covered, ['covered', 'over']],
      [lifting, ['covered', 'arrived']],
    ];
    for (const [dive, events] of steps) for (const is of events) expect(diveAfter(dive, { is } as DiveEvent)).toBe(dive);
  });

  it('does not hear a garden that says it has arrived when nobody dived', () => {
    expect(diveAfter(NO_DIVE, { is: 'arrived' })).toBe(NO_DIVE);
  });
});

describe('how long it all takes', () => {
  it('turns for about half a second, then dives for about as long', () => {
    expect(SPIN_MS).toBeGreaterThanOrEqual(400);
    expect(SPIN_MS).toBeLessThanOrEqual(600);
    expect(DIVE_MS).toBeGreaterThanOrEqual(400);
    expect(DIVE_MS).toBeLessThanOrEqual(700);
  });

  it('lifts in less than the three seconds the garden takes to bring its camera down', () => {
    expect(LIFT_MS).toBeLessThan(1000);
  });

  it('never leaves the screen covered for long, and says it is waiting well before giving up', () => {
    expect(WAIT_MOST).toBeLessThanOrEqual(5000);
    expect(WAIT_SHOWS).toBeLessThan(WAIT_MOST / 2);
  });
});
