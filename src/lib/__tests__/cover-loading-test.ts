import { fadeFor, GIVE_UP, GLOW, keptBack, photoMark, WAIT_TOGETHER, WAITING_COLOR } from '../cover-loading';
import { photoKey } from '../cover-photos';
import { contrast, NAME_LIGHT, type Cover } from '../covers';

const uploaded: Cover = { kind: 'photo', background: '#CFE3FF', pattern: true, photo: { source: 'upload', path: 'abc/cover.jpg', version: 7 } };
const searched: Cover = {
  kind: 'photo',
  background: '#CFE3FF',
  pattern: true,
  photo: { source: 'search', url: 'https://images.unsplash.com/photo-1', credit: 'Someone', creditUrl: 'https://unsplash.com/@someone' },
};

describe('a cover while its photo is on its way', () => {
  it('is a colour the white name can be read on, glowing or not', () => {
    expect(contrast(NAME_LIGHT, WAITING_COLOR)).toBeGreaterThanOrEqual(4.5);
    // At its strongest the glow is a white layer over the colour. The name is big and bold, which needs 3 to 1.
    const glowing = WAITING_COLOR.replace(/[0-9a-f]{2}/gi, (part) =>
      Math.round(parseInt(part, 16) * (1 - GLOW.to) + 255 * GLOW.to).toString(16).padStart(2, '0'),
    );
    expect(contrast(NAME_LIGHT, glowing)).toBeGreaterThanOrEqual(3);
    expect(GLOW.from).toBeLessThan(GLOW.to);
  });

  it('stops waiting for an address long after Home has stopped waiting for photos', () => {
    expect(GIVE_UP).toBeGreaterThan(WAIT_TOGETHER * 2);
  });
});

describe('fadeFor', () => {
  it('fades a photo fetched just now, and one whose source is not known, the longest', () => {
    expect(fadeFor('none')).toBe(fadeFor(undefined));
    expect(fadeFor('none')).toBeGreaterThan(fadeFor('disk'));
  });

  it('fades a photo kept on the device for a shorter time', () => {
    expect(fadeFor('disk')).toBeGreaterThan(0);
  });

  it('does not fade a photo that was already in memory', () => {
    expect(fadeFor('memory')).toBe(0);
  });

  it('is never slow', () => {
    for (const from of ['none', 'disk', 'memory', undefined] as const) expect(fadeFor(from)).toBeLessThanOrEqual(300);
  });
});

describe('photoMark', () => {
  it('is what the photo is kept under, so a cover knows its photo before the address arrives', () => {
    expect(photoMark(uploaded)).toBe(photoKey({ path: 'abc/cover.jpg', version: 7 }));
    expect(photoMark(searched)).toBe('https://images.unsplash.com/photo-1');
  });

  it('changes when the photo does', () => {
    const next: Cover = { ...uploaded, photo: { source: 'upload', path: 'abc/cover.jpg', version: 8 } };
    expect(photoMark(next)).not.toBe(photoMark(uploaded));
  });

  it('is nothing for a cover with no photo', () => {
    expect(photoMark({ kind: 'classic', background: '#CFE3FF', pattern: true })).toBeNull();
    expect(photoMark({ kind: 'look', background: '#CDEFE0', shape1: '#CFE3FF', shape2: '#FFE08A', pattern: false })).toBeNull();
  });
});

describe('keptBack', () => {
  it('keeps photos back while any wanted one has not finished', () => {
    expect(keptBack(['a', 'b', 'c'], new Set(), false)).toBe(true);
    expect(keptBack(['a', 'b', 'c'], new Set(['a', 'c']), false)).toBe(true);
  });

  it('lets them on once every one has loaded or failed', () => {
    expect(keptBack(['a', 'b', 'c'], new Set(['c', 'a', 'b']), false)).toBe(false);
    // One that finished and is no longer wanted (its group was left) changes nothing.
    expect(keptBack(['a'], new Set(['a', 'gone']), false)).toBe(false);
  });

  it('lets them on when the wait is over, whatever is still loading', () => {
    expect(keptBack(['a', 'b', 'c'], new Set(), true)).toBe(false);
    expect(keptBack(['a', 'b', 'c'], new Set(['a']), true)).toBe(false);
  });

  it('keeps nothing back when no cover has a photo', () => {
    expect(keptBack([], new Set(), false)).toBe(false);
  });
});
