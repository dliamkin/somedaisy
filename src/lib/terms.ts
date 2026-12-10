// The words of the terms of service, shown at /terms (src/app/terms.tsx).
//
// Keep this true, like the privacy policy beside it (src/lib/privacy.ts). When what people may
// add changes, or how something is reported or removed, say so here in the same change and move
// UPDATED forward.

import { CONTACT, type Section } from './privacy';

export const UPDATED = '9 December 2026';

export const INTRO: string[] = [
  'These are the terms for using SomeDaisy: the app, and the website at somedaisy.com. By using SomeDaisy you agree to them. If you do not agree, please do not use it.',
  'The short version: SomeDaisy is free, and what you add stays yours. Add only what you have the right to add, and nothing that is against the law or meant to hurt someone. We can remove things, and close accounts, when these terms are broken.',
];

export const SECTIONS: Section[] = [
  {
    title: 'Who can use SomeDaisy',
    blocks: [
      'You have to be 13 or older to use SomeDaisy. If you are under 18, a parent or guardian has to agree to these terms for you.',
      'SomeDaisy is made for making plans with friends, family or a partner. It is not for advertising, or for collecting information about other people.',
    ],
  },
  {
    title: 'Your account',
    blocks: [
      'You can use SomeDaisy with only a name. The app then gives your device its own account, and your groups live on that device alone. If you lose the device, or clear the app or your browser, we cannot give them back. Add an email or continue with Google to reach your groups from any phone or browser.',
      'If you add an email or continue with Google, look after that email or Google account. Whoever can get into it can get into your SomeDaisy account.',
      'You can delete your account whenever you like, from your account in the app or at somedaisy.com/account.',
    ],
  },
  {
    title: 'What you add',
    blocks: [
      'Your ideas, links, notes, comments and pictures stay yours.',
      'By adding something you let us keep it, make the copies needed to run SomeDaisy, and show it to the people in your groups, for as long as it is in SomeDaisy. That is all we use it for. We do not sell it, and we do not use it for advertising.',
      'What you add to a group is shared with everyone in it. Ideas you added stay with the group when you delete your account, without your name on them. The privacy policy says what is kept and what is removed.',
      'Add only what you have the right to add. A picture has to be one you took, or one you are allowed to use. You are responsible for what you add.',
    ],
  },
  {
    title: 'What is not allowed',
    blocks: [
      'Do not put any of these into SomeDaisy, whether in an idea, a note, a comment, a picture, a link, the question of a poll, the name of a group or a list, or your own name:',
      [
        'Anything against the law, or that helps someone break it.',
        'Threats, bullying or harassment.',
        'Anything that attacks people for who they are: their race, religion, sex, sexuality, disability or where they come from.',
        'Anything that sexualises or harms children. We remove it, close the account, and tell the authorities where the law asks us to.',
        'Sexually explicit pictures, or pictures of serious violence.',
        'Private information about someone else, or a picture of them, added to hurt or embarrass them.',
        'Things you have no right to share, such as someone else\'s photos or writing used without their permission.',
        'Spam, scams or advertising, or links to pages that try to trick people or harm their devices.',
      ],
      'And do not:',
      [
        'Pretend to be someone else in order to mislead people.',
        'Get into a group or an account that is not yours, or try to.',
        'Use a program to add things, to copy what is in SomeDaisy, or to put a heavy load on it.',
        'Try to break SomeDaisy, or to get around its limits.',
      ],
    ],
  },
  {
    title: 'Reporting, and what we do about it',
    blocks: [
      `If someone in one of your groups adds something that breaks these terms, report it from inside SomeDaisy. "Report" is in an idea's menu, under the emoji you react to a comment with, behind the three dots on a poll, and behind the three dots beside each person in a group's settings. You can also write to ${CONTACT}. We read every report.`,
      'A report comes to us with a copy of what was reported. Nobody in the group is told who sent it, or that it was sent. To look into it we may need to look at what else was added to that group.',
      'You do not have to wait for us. You can block someone in one of your groups: tap the three dots beside their name in the group\'s settings, or "Block" under a comment they wrote. Once you block them, you get no notifications about what they do, their comments are folded away, and the words they add to a daily challenge are hidden. They are not told, and nothing changes for anyone else. Their ideas stay, since ideas belong to the group.',
      'You can also leave any group, and a group\'s owner can remove someone from it and replace its invite link, which stops the old link working.',
      'We can remove anything that breaks these terms. We can also suspend or close the account of someone who breaks them, or who puts other people or SomeDaisy at risk. Where we have a way to reach you, we will tell you why.',
    ],
  },
  {
    title: 'Other people and other websites',
    blocks: [
      [
        'Your groups are made up of people you or your friends invited. We do not check what they add before it is shown, and they are responsible for it.',
        'Anyone who has a group\'s invite link can join the group. Share it only with people you want there.',
        'Ideas can link to other websites, and a preview picture comes from the website it lives on. We do not run those websites and are not responsible for what is on them.',
        'Photos found by search come from Unsplash. They belong to the people who took them, and are used under Unsplash\'s licence.',
        'The map, and the places found by search, come from OpenStreetMap by way of OpenFreeMap and Geoapify. A place can be out of date or in the wrong spot, and the distances the app shows are straight lines, not routes. Check before you set off.',
        'The plans you make are between you and your friends. Where you go, what you do and who you go with are your own choices, made at your own risk.',
      ],
    ],
  },
  {
    title: 'Your information',
    blocks: ['What SomeDaisy keeps about you, why, and what you can do about it is in the privacy policy, at somedaisy.com/privacy.'],
  },
  {
    title: 'SomeDaisy itself',
    blocks: [
      'SomeDaisy is free to use. If that ever changes for any part of it, we will tell you before you are asked to pay anything.',
      'The SomeDaisy name and its daisy are ours. Please do not use them in a way that suggests something of yours comes from us.',
      'We may change SomeDaisy, add to it or take things out of it, and one day we may stop running it. If we plan to close it, we will try to say so in the app beforehand, so that you can save what matters to you.',
    ],
  },
  {
    title: 'What we do not promise',
    blocks: [
      'SomeDaisy is provided as it is. We work to keep it running and to keep what you add safe, but we do not promise that it will always be there, that it has no mistakes, or that nothing will ever be lost. Keep your own copy of anything you could not bear to lose.',
      'As far as the law allows, the people who run SomeDaisy are not responsible for loss or harm that comes from using it, from not being able to use it, or from what other people add or do.',
      'The law where you live may give you rights that terms like these cannot take away. Nothing here takes them away.',
    ],
  },
  {
    title: 'Changes to these terms',
    blocks: [
      'If these terms change, we will update this page and the date at the top. If the change is a big one we will say so in the app. If you keep using SomeDaisy after a change, you agree to the terms as changed.',
    ],
  },
];
