// The words of the privacy policy, shown at /privacy (src/app/privacy.tsx).
//
// Keep this true. When the app starts keeping something new, or sends information to a new
// company, say so here in the same change and move UPDATED forward.

/** Where people write to about their information. This address has to reach a person. */
export const CONTACT = 'hello@somedaisy.com';

export const UPDATED = '9 December 2026';

/** A paragraph is a string. A list of points is an array of strings. */
export type Block = string | string[];
export type Section = { title: string; blocks: Block[] };

export const INTRO: string[] = [
  'SomeDaisy helps groups of friends collect ideas for things to do and pick the ones they want. This page says what the app keeps about you, why, and what you can do about it.',
  'The short version: we keep what the app needs to work. There are no ads. We do not sell your information or pass it on for advertising. The website counts its visits, but not who makes them.',
];

export const SECTIONS: Section[] = [
  {
    title: 'What we keep',
    blocks: [
      [
        'Your name and colour. You choose them, and the people in your groups see them.',
        'Your email address, if you add one. It is how you sign in. Other people using SomeDaisy never see it.',
        'If you continue with Google: your name, email address and profile picture from your Google account. The picture is shown as your circle unless you switch that off where you change your name. We never see your Google password.',
        'What you add to a group: the group itself, its lists, ideas (with any link, note or place), reactions, comments, the dates you plan things for, what you mark as done, the points and stamps your group earns for it, and your answer when asked whether you would do something again.',
        'If an idea has a link: the web address of that page\'s preview picture, so the idea\'s card can show it. We keep the address, not the picture.',
        'A picture you add to an idea yourself. You choose it from your photos, your device makes a smaller copy, and we keep that copy with the idea. The app never sees your other photos.',
        'A photo you add as a group\'s cover. It is chosen and made smaller in the same way, and we keep that copy for the group. A group keeps one cover photo: a new one takes the place of the old one.',
        'If a group\'s cover or an idea\'s picture is a photo found by search: the web address of that photo and the name of the person who took it. We keep those, not the photo.',
        'If an idea has a place: the name of the place, a line saying roughly where it is, and its position on the map. The people in your group see it. It is where the idea is, not where you are. The app never asks for your location and does not use it. An idea keeps its place once it is marked as done, so the map can show your group where it has been. Deleting it removes its place too.',
        'How your group has made its garden look: the colours of its house, how its lawn is kept, and which of the things it has earned are out.',
        'If someone in your group waters an idea to nudge you: who did, and when. We keep it so that you are not nudged about the same idea more than once a day.',
        'If your group is finding a day for an idea: who asked, and the days and times each of you said you are free. The people in your group see them. They are removed when the idea gets a date, when it is marked as done, or when anyone in the group stops the asking.',
        'If a plan in your group is a daily challenge: the check-in or the score each of you adds for each day, any words you add with it, the day you added it, the days we reminded you to add yours, and who was named the winner and by whom. The people in your group see them. Your entries are removed if you leave the group, and the whole scoreboard goes when the idea is deleted.',
        'If your group runs a poll: its question, its options, who started it and who closed it, that you voted, and what you chose. The people in your group see that you have voted as soon as you do. They see what you chose once they have voted themselves, and everyone in the group sees it once the poll is closed. Your votes are removed if you leave the group, and a poll goes with everything in it when someone in the group deletes it.',
        'If someone in your group nudges you to vote in a poll: who did, and when. We keep it so that you are not nudged about the same poll more than once a day.',
        'If you report an idea, a comment, a person or a poll: your report, with what you said was wrong and anything you added in your own words. A report also keeps a copy of what was reported, as it stood at that moment: an idea\'s name, note, link and the address of its picture, a comment\'s words, a person\'s name, or a poll\'s question.',
        'If you block a person: who you have blocked, and the name they had when you blocked them, so that your list of blocked people can still name someone you no longer share a group with. If you mute a group or a list: which ones.',
        'If you turn on notifications: an address that lets us send notifications to your phone, whether it is an Android phone or an iPhone, your time zone, and which kinds of notification you want.',
        'A sign-in kept on your phone or in your browser, so you stay signed in.',
      ],
      'You can use SomeDaisy without an email. The app then gives your device its own account, known only by the name you type in, so that your groups are yours.',
      'The website counts its visits, so we can see how many there are and which pages get used. For each page opened it notes the page, the site you came from, your country, and the kind of device and browser. The count uses no cookies and is not tied to your name or your account. The phone apps do no counting of this kind.',
      'We do not collect your contacts, or where you are beyond the country in that count. The only photos we keep are the ones you add to an idea or as a group\'s cover. The app has no advertising tools in it, and it sets no advertising cookies.',
    ],
  },
  {
    title: 'Who can see what',
    blocks: [
      [
        'People in your groups see your name, colour and picture, and everything added to the groups you share.',
        'Anyone who has a group\'s invite link can see that group\'s name, its colour and how many people are in it, and can join it. Share invite links only with people you want in the group. So that invite links cannot be guessed, we count how many links that did not work each person opens. We keep when each one was opened, not the link, and remove it within two days.',
        'A picture added to an idea is shown to the group. It also has a long web address of its own that nobody could guess, and anyone who is given that address can open the picture. The app only gives it to the group.',
        'A photo uploaded as a group\'s cover is shown only to the people in that group, while they are signed in. Someone holding the invite link sees the cover\'s colour, not the photo.',
        'Nobody else using SomeDaisy can see your groups.',
        'A report is seen only by the people who run SomeDaisy. Nobody in the group is told who sent it, or that it was sent.',
        'Who you have blocked, and what you have muted, is shown only to you. A person you block is not told, and neither is anyone else in the group.',
      ],
      'The people who run SomeDaisy can open a page that lists the people and groups using it. It shows names, email addresses, when each person joined, the names of groups and lists, and how much has been added, as numbers. It is there to keep SomeDaisy working and to help when you write in. It does not show ideas, notes, comments or pictures, except in a report: when someone reports an idea, a comment, a person or a poll, the page shows that report and its copy of what was reported.',
      'Like anyone who runs a service, they can also reach the database itself when something needs fixing.',
    ],
  },
  {
    title: 'Companies that help run SomeDaisy',
    blocks: [
      'A few companies handle information for us so that the app can work. They may use it only for that.',
      [
        'Supabase stores the app\'s information, the pictures added to ideas and the photos used as covers included, and handles signing in.',
        'Cloudflare delivers the website and counts its visits. Like any web host, it sees the internet address your device connects from.',
        'Resend sends the emails with sign-in codes, so it receives your email address.',
        'Google signs you in if you choose Continue with Google, and delivers notifications to Android phones. If you tap "Find one on the web" for a picture, your own browser opens a Google search for the idea\'s name.',
        'Unsplash provides the photos that can be searched for as a group\'s cover or an idea\'s picture. Our server sends it the words you search for, without your name or anything else about you. When a group starts using one of its photos, our server tells Unsplash that the photo was used, and not who chose it. So that search stays free for everyone to use, we count how many photo searches each person makes in an hour. We keep when each one was made, not the words, and remove it within a day.',
        'Geoapify finds places when you type where an idea is. Our server sends it the words you type and, so that places near your group\'s other ideas come first, the rough middle of the places your group already has. It is not sent your name, anything else about you, or where you are. So that search stays free for everyone to use, we count how many place searches each person makes in an hour. We keep when each one was made, not the words, and remove it within a day.',
        'OpenFreeMap provides the map. When a map is shown, your device fetches the pieces of it from OpenFreeMap, which sees the internet address your device connects from and which part of the map it asked for, as any website would. It is not sent your name, your group or your ideas: the pins are drawn on your own device. The map never asks where you are. When your group has no places yet, the map for dropping a pin opens on the part of the world your device\'s clock is set to. Your device works that out from its own time zone, and nothing is sent to us for it.',
        'Expo passes notifications on to phones. It receives the address for your phone and the words of the notification, which can include a friend\'s name, the title of an idea, the words of a comment and the question of a poll.',
      ],
      'These companies may keep information in countries other than yours, including the United States.',
      'When an idea has a link, our server reads that page once to find its preview picture. So that nobody can have our server read pages all day, we count how many links each person has read in an hour. We keep when each one was read, not the link, and remove it within a day. The picture itself comes from the website it lives on each time it is shown to someone in the group, on the idea or in a frame in the garden\'s house, so that website sees the internet address of whoever is looking, as it would for any picture on the web.',
      'If the link is one shared from a maps app, our server also follows it to the full address it stands for, and the app reads the idea\'s place from that address when it can.',
      'When you tap "Open in Maps" on an idea, your device opens that place in a maps app or on a maps website. Depending on your device that is Google Maps, Apple Maps or the maps app you have chosen. It is given the position of the place and its name, and nothing about you or your group. Opening a day\'s plans in a maps app gives it the positions of those stops, in order, and nothing else. What it does next, such as showing directions from where you are, is between you and that maps app.',
      'The same goes for photos from Unsplash. The photos in a search, and a cover or an idea\'s picture found by search, come from Unsplash each time they are shown, so Unsplash sees the internet address of whoever is looking.',
    ],
  },
  {
    title: 'How long we keep it',
    blocks: [
      'We keep your information for as long as you use SomeDaisy. When you delete your account it is removed straight away, as described below. Sign-in codes stop working after a short time.',
      'A report is kept, with its copy of what was reported, until a year after we have dealt with it. It stays when the thing reported, the group or an account is deleted, so that deleting something does not make a report about it disappear. If you delete your account, a report you sent, or one about something you added, stays with the name you had and no longer points to your account.',
    ],
  },
  {
    title: 'Your choices',
    blocks: [
      [
        'Change your name or colour, or hide your Google picture, from your account.',
        'Turn notifications off in the app, or in your phone\'s settings.',
        'Block someone in one of your groups, from the three dots beside their name in the group\'s settings or under a comment they wrote. Unblock them in the same places, or from "Blocked people" in your account.',
        'Sign out on a device from your account.',
        'Delete a group you own, from the menu on its card. Everything in it is removed straight away, for everyone in it: its ideas, comments, pictures and cover photo, and the record of what the group did.',
        'Delete your account, from your account in the app or at somedaisy.com/account. If you use SomeDaisy without an email, the same place lets you delete your data.',
        'Ask for a copy of your information, or ask us to correct it.',
      ],
      'When you delete your account, your name, email address, picture, reactions, comments, do-again answers, your votes in polls, the days and times you said you are free and notification details are removed straight away, and this cannot be undone. What you muted and who you blocked go with them, and so does a block someone else had put on you. Ideas you added stay in the group for your friends, without your name on them and with any picture or place you put on them, and so do polls you started and the record of what the group has done. To take a picture or a place away first, remove it from its idea, or delete the idea. A cover photo you added stays the group\'s cover until someone in the group changes it. A group where you are the only member is deleted with everything in it, its cover photo included. The one thing that stays after a group or an account is deleted is a report someone sent: see "How long we keep it".',
      `For a copy or a correction, or if you cannot get into your account to delete it, write to ${CONTACT} from the email address on your account. We aim to answer within 30 days.`,
      'Depending on where you live, the law may give you further rights over your information, including the right to complain to your data protection authority.',
    ],
  },
  {
    title: 'Children',
    blocks: [
      `SomeDaisy is not meant for children under 13, and we do not knowingly keep information about them. If you believe a child has given us information, write to ${CONTACT} and we will remove it.`,
    ],
  },
  {
    title: 'Keeping it safe',
    blocks: [
      'Information travels between your device and SomeDaisy over an encrypted connection, and the database only lets each person reach their own groups. No service can promise perfect security, but we take care with yours.',
    ],
  },
  {
    title: 'Changes to this page',
    blocks: [
      'If what we keep or who we share it with changes, we will update this page and the date at the top. If the change is a big one we will say so in the app.',
    ],
  },
];
