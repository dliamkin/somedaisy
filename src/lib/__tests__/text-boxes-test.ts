import { dragHidesKeyboard, keyboardFor, SETTLING_MS, slideToTop } from '../text-boxes';

describe('keyboardFor', () => {
  it('gives plain words the ordinary keyboard everywhere', () => {
    for (const os of ['android', 'ios', 'web']) expect(keyboardFor(undefined, os)).toBe('default');
  });

  it('gives the sign-in boxes their own keyboards everywhere', () => {
    for (const os of ['android', 'ios', 'web']) {
      expect(keyboardFor('email', os)).toBe('email-address');
      expect(keyboardFor('code', os)).toBe('number-pad');
    }
  });

  it('gives a link the web-address keyboard on an iPhone and on the web', () => {
    expect(keyboardFor('link', 'ios')).toBe('url');
    expect(keyboardFor('link', 'web')).toBe('url');
  });

  it('gives a score a keyboard of numbers that has a point and a minus', () => {
    expect(keyboardFor('number', 'ios')).toBe('numbers-and-punctuation');
    expect(keyboardFor('number', 'android')).toBe('numeric');
    expect(keyboardFor('number', 'web')).toBe('numeric');
  });

  it('never asks Android for the web-address keyboard, which marks the box as a password', () => {
    // React Native builds that keyboard on Android from 0x10 alone, with the text mark taken away.
    // 0x10 is also what marks a box of numbers as a password, and a password is offered for saving.
    expect(keyboardFor('link', 'android')).toBe('default');
    for (const kind of [undefined, 'email', 'code', 'link'] as const) expect(keyboardFor(kind, 'android')).not.toBe('url');
  });
});

describe('slideToTop', () => {
  // A phone 800 tall whose page scrolls from the very top of the screen, with a bar 100 tall lying over it.
  const pageTop = 0;
  const above = 100;

  it('slides a box that is low on the screen up to just under the bar', () => {
    // The box is 640 down the screen and the page has not scrolled: 536 brings it to 104.
    expect(slideToTop(640, pageTop, above, 0)).toBe(536);
    // The same from a page that has already scrolled some way.
    expect(slideToTop(640, pageTop, above, 300)).toBe(836);
  });

  it('slides a box that has gone up under the bar back down to it', () => {
    expect(slideToTop(20, pageTop, above, 500)).toBe(416);
  });

  it('leaves a box that is already there, give or take a little', () => {
    expect(slideToTop(104, pageTop, above, 536)).toBeNull();
    expect(slideToTop(107, pageTop, above, 536)).toBeNull();
    expect(slideToTop(101, pageTop, above, 536)).toBeNull();
    // On the line itself is not clear of it.
    expect(slideToTop(100, pageTop, above, 536)).toBe(532);
  });

  it('rests the box clear of the line the page keeps a box below, so nothing moves once the keyboard is up', () => {
    const to = slideToTop(640, pageTop, above, 0) as number;
    // Where the box ends up on the screen after that slide.
    const restsAt = 640 - to;
    expect(restsAt).toBeGreaterThan(pageTop + above);
    // And asked again from there, there is nothing more to do.
    expect(slideToTop(restsAt, pageTop, above, to)).toBeNull();
  });

  it('has nowhere to go when the page is at its top and the box would have to move down', () => {
    expect(slideToTop(60, pageTop, above, 0)).toBeNull();
    // It goes as far as the top of the page and no further.
    expect(slideToTop(60, pageTop, above, 20)).toBe(0);
  });

  it('counts from where the part that scrolls begins, when that is not the top of the screen', () => {
    expect(slideToTop(640, 50, 40, 0)).toBe(546);
  });
});

describe('dragHidesKeyboard', () => {
  it('leaves the keyboard alone when no box is being typed in', () => {
    expect(dragHidesKeyboard(null, 5000)).toBe(false);
  });

  it('leaves it alone while it is still on its way up', () => {
    expect(dragHidesKeyboard(1000, 1000)).toBe(false);
    expect(dragHidesKeyboard(1000, 1000 + SETTLING_MS)).toBe(false);
  });

  it('puts it away after that', () => {
    expect(dragHidesKeyboard(1000, 1001 + SETTLING_MS)).toBe(true);
    expect(dragHidesKeyboard(1000, 60000)).toBe(true);
  });
});
