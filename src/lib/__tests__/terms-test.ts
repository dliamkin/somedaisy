import { CONTACT } from '../privacy';
import { INTRO, SECTIONS, UPDATED } from '../terms';

const words = [...INTRO, ...SECTIONS.flatMap((s) => [s.title, ...s.blocks.flat()])].join('\n');

describe('the terms of service', () => {
  it('says that using the app means agreeing to them', () => {
    expect(words).toContain('By using SomeDaisy you agree to them');
  });

  it('says who can use the app, with the same age as the privacy policy', () => {
    expect(words).toContain('You have to be 13 or older');
  });

  it('says that what people add stays theirs, and what it is used for', () => {
    expect(words).toContain('stay yours');
    expect(words).toContain('show it to the people in your groups');
    expect(words).toContain('We do not sell it');
  });

  it('says what is not allowed', () => {
    for (const thing of ['against the law', 'bullying or harassment', 'attacks people for who they are', 'children', 'Sexually explicit', 'Private information', 'no right to share', 'Spam']) {
      expect(words).toContain(thing);
    }
  });

  it('says how to report something, what else a person can do, and what happens to what breaks the terms', () => {
    expect(words).toContain('report it from inside SomeDaisy');
    // Where "Report" is, in the four places it can be found.
    expect(words).toContain("in an idea's menu, under the emoji you react to a comment with, behind the three dots on a poll, and behind the three dots beside each person in a group's settings");
    expect(words).toContain(`write to ${CONTACT}`);
    expect(words).toContain('We read every report');
    expect(words).toContain('A report comes to us with a copy of what was reported');
    expect(words).toContain('Nobody in the group is told who sent it');
    expect(words).toContain('You can also leave any group');
    expect(words).toContain("a group's owner can remove someone from it and replace its invite link");
    expect(words).toContain('We can remove anything that breaks these terms');
    expect(words).toContain('suspend or close the account');
  });

  it('says that a person can block someone, where, and what that does and does not do', () => {
    expect(words).toContain('You do not have to wait for us. You can block someone in one of your groups');
    expect(words).toContain("tap the three dots beside their name in the group's settings, or \"Block\" under a comment they wrote");
    expect(words).toContain('you get no notifications about what they do, their comments are folded away, and the words they add to a daily challenge are hidden');
    expect(words).toContain('They are not told, and nothing changes for anyone else');
    expect(words).toContain('Their ideas stay, since ideas belong to the group');
  });

  it('says where the map and its places come from, and that neither they nor the distances are promised', () => {
    expect(words).toContain('come from OpenStreetMap by way of OpenFreeMap and Geoapify');
    expect(words).toContain('A place can be out of date or in the wrong spot');
    expect(words).toContain('the distances the app shows are straight lines, not routes');
  });

  it('points to the privacy policy and to where an account is deleted', () => {
    expect(words).toContain('somedaisy.com/privacy');
    expect(words).toContain('somedaisy.com/account');
  });

  it('says what is not promised, without taking away rights the law gives', () => {
    expect(words).toContain('provided as it is');
    expect(words).toContain('As far as the law allows');
    expect(words).toContain('rights that terms like these cannot take away');
  });

  it('says how changes are told', () => {
    expect(words).toContain('we will update this page and the date at the top');
  });

  it('has a date, and no empty sections', () => {
    expect(UPDATED).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    for (const section of SECTIONS) {
      expect(section.blocks.length).toBeGreaterThan(0);
      for (const text of section.blocks.flat()) expect(text.trim().length).toBeGreaterThan(5);
    }
  });
});
