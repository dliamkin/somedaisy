import { CONTACT, INTRO, SECTIONS, UPDATED } from '../privacy';

const words = [...INTRO, ...SECTIONS.flatMap((s) => [s.title, ...s.blocks.flat()])].join('\n');

describe('the privacy policy', () => {
  it('names every company the app sends information to', () => {
    for (const company of ['Supabase', 'Cloudflare', 'Resend', 'Google', 'Unsplash', 'Geoapify', 'OpenFreeMap', 'Expo']) {
      expect(words).toContain(company);
    }
  });

  it('covers what the app keeps', () => {
    for (const thing of ['name', 'email address', 'picture', 'reactions', 'comments', 'notifications', 'time zone']) {
      expect(words).toContain(thing);
    }
  });

  it('says that the website counts its visits, who does the counting, and that the apps do not', () => {
    expect(words).toContain('The website counts its visits');
    expect(words).toContain('Cloudflare delivers the website and counts its visits');
    expect(words).toContain('uses no cookies');
    expect(words).toContain('The phone apps do no counting of this kind');
    expect(words).not.toContain('no advertising or analytics tools');
  });

  it('says that pictures added to ideas are kept, who keeps them and who can open them', () => {
    expect(words).toContain('A picture you add to an idea yourself');
    expect(words).toContain('The only photos we keep are the ones you add to an idea or as a group');
    expect(words).toContain('anyone who is given that address can open the picture');
    expect(words).toContain('the pictures added to ideas and the photos used as covers included');
    expect(words).not.toContain('We do not collect your contacts or your photos');
  });

  it('says that a cover photo is kept, that only the group sees it, and what becomes of it', () => {
    expect(words).toContain('A photo you add as a group');
    expect(words).toContain('A group keeps one cover photo');
    expect(words).toContain('shown only to the people in that group');
    expect(words).toContain('its cover photo included');
  });

  it("says that an idea's picture can be a photo found by search too, kept and shown the same way", () => {
    expect(words).toContain("If a group's cover or an idea's picture is a photo found by search");
    expect(words).toContain("searched for as a group's cover or an idea's picture");
    expect(words).toContain("a cover or an idea's picture found by search, come from Unsplash each time they are shown");
  });

  it('says what a cover photo found by search means: what is kept, and what Unsplash learns', () => {
    expect(words).toContain('the web address of that photo and the name of the person who took it');
    expect(words).toContain('Unsplash provides the photos that can be searched for');
    expect(words).toContain('without your name or anything else about you');
    expect(words).toContain('Unsplash sees the internet address of whoever is looking');
  });

  it('says that photo searches are counted for each person, and what is kept of them', () => {
    expect(words).toContain('we count how many photo searches each person makes in an hour');
    expect(words).toContain('We keep when each one was made, not the words, and remove it within a day');
  });

  it('says that the days and times people are free are kept, who sees them, and when they go', () => {
    expect(words).toContain('the days and times each of you said you are free');
    expect(words).toContain('The people in your group see them');
    expect(words).toContain('removed when the idea gets a date');
    expect(words).toContain('the days and times you said you are free and notification details are removed straight away');
  });

  it('says that a daily challenge is kept, who sees it, and when its entries go', () => {
    expect(words).toContain('the check-in or the score each of you adds for each day');
    expect(words).toContain('who was named the winner and by whom');
    expect(words).toContain('Your entries are removed if you leave the group');
  });

  it('says that a nudge is kept, and why,and that the garden\'s look is kept for the group', () => {
    expect(words).toContain('waters an idea to nudge you: who did, and when');
    expect(words).toContain('not nudged about the same idea more than once a day');
    expect(words).toContain('How your group has made its garden look');
  });

  it('says that a group\'s owner can delete it, and what goes with it', () => {
    expect(words).toContain('Delete a group you own, from the menu on its card');
    expect(words).toContain('its ideas, comments, pictures and cover photo');
  });

  it('says what the people who run the app can see, and what their page leaves out', () => {
    expect(words).toContain('The people who run SomeDaisy can open a page that lists the people and groups using it');
    expect(words).toContain('names, email addresses, when each person joined');
    expect(words).toContain('It does not show ideas, notes, comments or pictures');
    expect(words).toContain('they can also reach the database itself');
    // Neither of these is true of the people who run it, so both say who they are about.
    expect(words).toContain('Other people using SomeDaisy never see it');
    expect(words).toContain('Nobody else using SomeDaisy can see your groups');
  });

  it('says what a report keeps, who sees it, and that it outlives what it is about', () => {
    expect(words).toContain('If you report an idea, a comment, a person or a poll: your report');
    expect(words).toContain('A report also keeps a copy of what was reported');
    expect(words).toContain("or a poll's question");
    expect(words).toContain('A report is seen only by the people who run SomeDaisy');
    expect(words).toContain('Nobody in the group is told who sent it');
    // The page for the people who run the app shows what people wrote in this one case.
    expect(words).toContain('except in a report');
    expect(words).toContain('until a year after we have dealt with it');
    expect(words).toContain('It stays when the thing reported, the group or an account is deleted');
    expect(words).toContain('The one thing that stays after a group or an account is deleted is a report');
  });

  it('says what a poll keeps, who sees a vote and when, and what goes with an account', () => {
    expect(words).toContain('If your group runs a poll: its question, its options, who started it and who closed it, that you voted, and what you chose');
    expect(words).toContain('The people in your group see that you have voted as soon as you do');
    expect(words).toContain('They see what you chose once they have voted themselves, and everyone in the group sees it once the poll is closed');
    expect(words).toContain('Your votes are removed if you leave the group');
    expect(words).toContain('so that you are not nudged about the same poll more than once a day');
    expect(words).toContain('your votes in polls');
    expect(words).toContain('and so do polls you started');
    // A notification about a poll carries its question through the company that delivers it.
    expect(words).toContain('the question of a poll');
  });

  it('says what a block and a mute keep, that only you see them, and that they go with your account', () => {
    expect(words).toContain('If you block a person: who you have blocked, and the name they had when you blocked them');
    expect(words).toContain('so that your list of blocked people can still name someone you no longer share a group with');
    expect(words).toContain('If you mute a group or a list: which ones');
    expect(words).toContain('Who you have blocked, and what you have muted, is shown only to you');
    expect(words).toContain('A person you block is not told, and neither is anyone else in the group');
    expect(words).toContain("Block someone in one of your groups, from the three dots beside their name in the group's settings or under a comment they wrote");
    expect(words).toContain('from "Blocked people" in your account');
    expect(words).toContain('What you muted and who you blocked go with them, and so does a block someone else had put on you');
  });

  it("says that an idea's place is kept, that it is not where anyone is, and who helps find it", () => {
    expect(words).toContain('ideas (with any link, note or place)');
    expect(words).toContain('If an idea has a place: the name of the place, a line saying roughly where it is, and its position on the map');
    expect(words).toContain('It is where the idea is, not where you are');
    expect(words).toContain('The app never asks for your location and does not use it');
    expect(words).toContain('Geoapify finds places when you type where an idea is');
    expect(words).toContain('the rough middle of the places your group already has');
    expect(words).toContain('It is not sent your name, anything else about you, or where you are');
    // Still true with places in the app: a place belongs to an idea, never to a person.
    expect(words).toContain('We do not collect your contacts, or where you are beyond the country in that count');
  });

  it('says that links read for their pictures are counted for each person, and what is kept of them', () => {
    expect(words).toContain('we count how many links each person has read in an hour');
    expect(words).toContain('We keep when each one was read, not the link, and remove it within a day');
  });

  it('says that invite links that did not work are counted, why, and what is kept of them', () => {
    expect(words).toContain('So that invite links cannot be guessed, we count how many links that did not work each person opens');
    expect(words).toContain('We keep when each one was opened, not the link, and remove it within two days');
  });

  it('says that place searches are counted for each person, and what is kept of them', () => {
    expect(words).toContain('we count how many place searches each person makes in an hour');
  });

  it('says what a maps app is handed, and that a map link is followed to read its place', () => {
    expect(words).toContain('When you tap "Open in Maps" on an idea');
    expect(words).toContain('Google Maps, Apple Maps or the maps app you have chosen');
    expect(words).toContain('It is given the position of the place and its name, and nothing about you or your group');
    expect(words).toContain('our server also follows it to the full address it stands for');
  });

  it('says that a place stays on an idea once it is done, and when an account is deleted', () => {
    expect(words).toContain('An idea keeps its place once it is marked as done, so the map can show your group where it has been');
    expect(words).toContain('Deleting it removes its place too');
    expect(words).toContain('with any picture or place you put on them');
    // An idea that is done can no longer be changed, so deleting it is the one way left.
    expect(words).toContain('To take a picture or a place away first, remove it from its idea, or delete the idea');
  });

  it('says what a maps app is handed for a whole day of plans', () => {
    expect(words).toContain("Opening a day's plans in a maps app gives it the positions of those stops, in order, and nothing else");
  });

  it('says who provides the map, what they see, and that the map never asks where anyone is', () => {
    expect(words).toContain('OpenFreeMap provides the map');
    expect(words).toContain('which sees the internet address your device connects from and which part of the map it asked for');
    expect(words).toContain('It is not sent your name, your group or your ideas: the pins are drawn on your own device');
    expect(words).toContain('The map never asks where you are');
  });

  it('says where the map for dropping a pin opens when a group has no places, and that it is the time zone and not a location', () => {
    expect(words).toContain("the map for dropping a pin opens on the part of the world your device's clock is set to");
    expect(words).toContain('Your device works that out from its own time zone, and nothing is sent to us for it');
  });

  it('says how to have an account deleted, and gives a way to write in', () => {
    expect(words).toContain('delete your account');
    expect(words).toContain(CONTACT);
    expect(CONTACT).toMatch(/^[^@\s]+@somedaisy\.com$/);
  });

  it('has a date, and no empty sections', () => {
    expect(UPDATED).toMatch(/^\d{1,2} [A-Z][a-z]+ \d{4}$/);
    for (const section of SECTIONS) {
      expect(section.blocks.length).toBeGreaterThan(0);
      for (const text of section.blocks.flat()) expect(text.trim().length).toBeGreaterThan(20);
    }
  });
});
