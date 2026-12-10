// Links people pass to each other.

import * as ExpoLinking from 'expo-linking';
import { Linking, Platform } from 'react-native';

/** Where the website lives. Links made on a phone point here, so they work for everyone. */
export const SITE = 'https://somedaisy.com';

/**
 * The link that invites someone to a group. It is always a web address: it opens the app on an
 * Android phone that has it (see intentFilters in app.json), and the website everywhere else.
 */
export function inviteLink(code: string): string {
  // On the website, use the address it is being served from, so trying it locally keeps working.
  if (Platform.OS === 'web') return ExpoLinking.createURL(`/join/${code}`);
  return `${SITE}/join/${code}`;
}

/** The words sent along with an invite link, in a chat or wherever the person chooses to share it. */
export function inviteMessage(groupName: string | null | undefined, link: string): string {
  const name = groupName?.trim();
  return name ? `Join "${name}" on SomeDaisy: ${link}` : `Join my group on SomeDaisy: ${link}`;
}

/**
 * What the Join page says in place of a group. `missing` is when the code belongs to no group.
 * Otherwise `problem` is what went wrong. The database stops someone who has used too many
 * invite codes that no group has (supabase/updates/043-invite-links.sql), and says so in words
 * that start "Too many invite links". Anything else is a connection that failed.
 */
export function joinTrouble(missing: boolean, problem: string | null | undefined): { title: string; body: string } {
  if (missing) return { title: 'This invite link is not valid', body: 'Ask your friend to send the link again.' };
  if (problem && /^too many invite links/i.test(problem.trim())) return { title: 'Try again later', body: 'You have opened too many invite links that did not work.' };
  return { title: 'Could not connect', body: problem?.trim() || 'Check your connection and try again.' };
}

/** The longest link and note an idea can carry. The database enforces the same limits (update 006). */
export const LINK_MAX = 2000;
export const NOTE_MAX = 1000;

const WEB_ADDRESS = /^https?:\/\/[^\s/?#:@]+\.[^\s/?#:@.]{2,}(:\d{1,5})?([/?#]\S*)?$/i;

/**
 * Tidy the link someone typed for an idea. People paste "youtube.com/watch..." without the
 * "https://", so that is added for them. Only ordinary web addresses are accepted: the link is
 * opened on friends' phones, so nothing that dials, texts or runs something gets through.
 * An empty box is fine and means no link.
 */
export function tidyLink(input: string): { ok: boolean; link: string | null } {
  const typed = input.trim();
  if (!typed) return { ok: true, link: null };
  const bad = { ok: false, link: null };
  let link = typed;
  if (/^https?:\/\//i.test(typed)) link = typed.replace(/^https?/i, (scheme) => scheme.toLowerCase());
  else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(typed) || /^(mailto|tel|sms|javascript|data|file|intent|about|blob):/i.test(typed)) return bad;
  else link = `https://${typed}`;
  if (link.length > LINK_MAX || !WEB_ADDRESS.test(link)) return bad;
  return { ok: true, link };
}

/** Whether what was typed is plainly a web address and nothing else, such as a link pasted into the box for an idea's name. */
export function looksLikeLink(text: string): boolean {
  const typed = text.trim();
  return /^(https?:\/\/|www\.)\S+\.\S+$/i.test(typed) && tidyLink(typed).ok;
}

/** The site a link goes to, as people say it: "example.com" for "https://www.example.com/menu". */
export function siteName(link: string): string {
  return (/^https?:\/\/([^/?#:@\s]+)/i.exec(link.trim())?.[1] ?? '').replace(/^www\./i, '').toLowerCase();
}

/** Open an idea's link, if it is a web address. Links saved before they were tidied are tidied now. */
export function openLink(link: string): void {
  const tidy = tidyLink(link);
  if (!tidy.ok || !tidy.link) return;
  // A phone with no browser, or a blocked pop-up, is not worth an error on the screen.
  Promise.resolve(Linking.openURL(tidy.link)).catch(() => {});
}
