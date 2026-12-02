import { arrowTo, AT_END, moreEachWay } from '../sideways';

describe('moreEachWay', () => {
  it('says nothing is out of view until the row has been measured', () => {
    expect(moreEachWay(0, 0, 0)).toEqual({ before: false, after: false });
    expect(moreEachWay(0, 0, 900)).toEqual({ before: false, after: false });
  });

  it('says nothing is out of view when the whole row fits', () => {
    expect(moreEachWay(0, 300, 280)).toEqual({ before: false, after: false });
    expect(moreEachWay(0, 300, 300)).toEqual({ before: false, after: false });
    // A dot or two over is rounding, not a tab.
    expect(moreEachWay(0, 300, 300 + AT_END)).toEqual({ before: false, after: false });
  });

  it('at the start there is more after and nothing before', () => {
    expect(moreEachWay(0, 300, 900)).toEqual({ before: false, after: true });
  });

  it('in the middle there is more both ways', () => {
    expect(moreEachWay(250, 300, 900)).toEqual({ before: true, after: true });
  });

  it('at the end there is more before and nothing after', () => {
    expect(moreEachWay(600, 300, 900)).toEqual({ before: true, after: false });
  });

  it('counts a few dots short of an end as being there', () => {
    expect(moreEachWay(AT_END, 300, 900).before).toBe(false);
    expect(moreEachWay(AT_END + 1, 300, 900).before).toBe(true);
    expect(moreEachWay(600 - AT_END, 300, 900).after).toBe(false);
    expect(moreEachWay(600 - AT_END - 1, 300, 900).after).toBe(true);
  });

  it('copes with a row pulled past its start, as a phone lets it be', () => {
    expect(moreEachWay(-40, 300, 900)).toEqual({ before: false, after: true });
  });
});

describe('arrowTo', () => {
  it('moves on by most of what is in view, so the last tab seen is still there', () => {
    expect(arrowTo(0, 300, 900, 1)).toBe(210);
    expect(arrowTo(210, 300, 900, 1)).toBe(420);
  });

  it('moves back by as much', () => {
    expect(arrowTo(420, 300, 900, -1)).toBe(210);
  });

  it('never goes past either end', () => {
    expect(arrowTo(500, 300, 900, 1)).toBe(600);
    expect(arrowTo(100, 300, 900, -1)).toBe(0);
  });

  it('stays put when the whole row fits', () => {
    expect(arrowTo(0, 300, 200, 1)).toBe(0);
  });
});
