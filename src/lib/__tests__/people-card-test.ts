import { CARD, HOVER_MS, nameInList, peopleLine, placeCard } from '../people-card';

const PHONE = { width: 390, height: 844 };
// The circles and the count beside them, where they sit on a phone's cover.
const CIRCLES = { x: 24, y: 168, width: 160, height: 30 };

describe('placeCard', () => {
  it('goes under the circles, starting at their left edge', () => {
    const card = placeCard(CIRCLES, PHONE);
    expect(card.left).toBe(24);
    expect(card.top).toBe(168 + 30 + CARD.gap);
    expect(card.width).toBe(CARD.width);
  });

  it('points at the first circles', () => {
    expect(placeCard(CIRCLES, PHONE).pointer).toBe(24);
    // Circles on their own are narrower than that, and the pointer goes to their middle.
    expect(placeCard({ ...CIRCLES, width: 30 }, PHONE).pointer).toBe(CARD.corner);
  });

  it('is given the room left under it, past which its names scroll', () => {
    const card = placeCard(CIRCLES, PHONE);
    expect(card.maxHeight).toBe(844 - card.top - CARD.margin);
  });

  it('keeps a least height when the circles are near the bottom of the page', () => {
    expect(placeCard({ ...CIRCLES, y: 800 }, PHONE).maxHeight).toBe(CARD.least);
  });

  it('is narrower on a page too narrow for it, and stays on the page', () => {
    const card = placeCard(CIRCLES, { width: 240, height: 600 });
    expect(card.width).toBe(240 - CARD.margin * 2);
    expect(card.left).toBe(CARD.margin);
    expect(card.left + card.width).toBeLessThanOrEqual(240 - CARD.margin);
  });

  it('moves left to stay on the page, and its pointer stays on the circles', () => {
    const card = placeCard({ x: 300, y: 100, width: 60, height: 30 }, PHONE);
    expect(card.left).toBe(390 - CARD.margin - CARD.width);
    // The circles' start, 24 in, measured from the card's new left edge.
    expect(card.left + card.pointer).toBe(300 + 24);
  });

  it('keeps the pointer off the rounded corners', () => {
    const card = placeCard({ x: 370, y: 100, width: 60, height: 30 }, PHONE);
    expect(card.pointer).toBe(card.width - CARD.corner);
    expect(placeCard({ x: 0, y: 100, width: 10, height: 30 }, PHONE).pointer).toBe(CARD.corner);
  });
});

describe('nameInList', () => {
  const dana = { user_id: 'u1', name: 'Dana' };

  it('is the name alone for anyone else', () => {
    expect(nameInList(dana, 'u2', 'u3')).toBe('Dana');
  });

  it('says which one is you, and which the owner', () => {
    expect(nameInList(dana, 'u1', 'u3')).toBe('Dana (you)');
    expect(nameInList(dana, 'u2', 'u1')).toBe('Dana (owner)');
    expect(nameInList(dana, 'u1', 'u1')).toBe('Dana (you, owner)');
  });

  it('adds nothing before it is known who is signed in or who the owner is', () => {
    expect(nameInList(dana, null, null)).toBe('Dana');
    expect(nameInList(dana, undefined, undefined)).toBe('Dana');
  });
});

describe('peopleLine', () => {
  it('counts the people', () => {
    expect(peopleLine(5)).toBe('5 people in this group');
    expect(peopleLine(2)).toBe('2 people in this group');
  });

  it('does not call one person "people"', () => {
    expect(peopleLine(1)).toBe('Just you so far');
  });
});

describe('HOVER_MS', () => {
  it('is half a second', () => {
    expect(HOVER_MS).toBe(500);
  });
});
