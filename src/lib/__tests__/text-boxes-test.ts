import { keyboardFor } from '../text-boxes';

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

  it('never asks Android for the web-address keyboard, which marks the box as a password', () => {
    // React Native builds that keyboard on Android from 0x10 alone, with the text mark taken away.
    // 0x10 is also what marks a box of numbers as a password, and a password is offered for saving.
    expect(keyboardFor('link', 'android')).toBe('default');
    for (const kind of [undefined, 'email', 'code', 'link'] as const) expect(keyboardFor(kind, 'android')).not.toBe('url');
  });
});
