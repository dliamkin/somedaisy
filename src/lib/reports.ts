// Reporting an idea, a comment, a person or a poll's question to the people who run SomeDaisy,
// from inside the app.
// The rules and the words, with nothing in them that needs a phone. The sheet that asks is
// src/components/report-sheet.tsx, and the database side is supabase/updates/030-reports.sql.
//
// A report goes to the admin page (src/lib/admin.ts) and to nobody else. The group is not told,
// and neither is whoever it is about.

import { CONTACT } from './privacy';
import { db } from './supabase';

export type ReportKind = 'idea' | 'comment' | 'person' | 'poll';
export type ReportReason = 'hateful' | 'sexual' | 'unsafe' | 'spam' | 'other';

/**
 * What can be wrong with something, in the order the sheet offers them. The keys are what the
 * database keeps (it refuses any other), so a key is never renamed: change its words instead.
 * Between them they cover "What is not allowed" in the terms of service (src/lib/terms.ts).
 */
export const REASONS: { key: ReportReason; label: string }[] = [
  { key: 'hateful', label: 'Threats, bullying or hate' },
  { key: 'sexual', label: 'Sexual or violent' },
  { key: 'unsafe', label: 'Against the law, or harms someone' },
  { key: 'spam', label: 'Spam or a scam' },
  { key: 'other', label: 'Something else' },
];

/** The words for a reason, for a report read back on the admin page. An unknown one is "Something else". */
export function reasonSays(key: string | null | undefined): string {
  return REASONS.find((reason) => reason.key === key)?.label ?? 'Something else';
}

/** The most a person can add in their own words. The database refuses more. */
export const NOTE_MAX = 500;

/** What will be sent of the person's own words: trimmed, and null when there are none. */
export function cleanNote(text: string): string | null {
  const words = text.trim().slice(0, NOTE_MAX).trim();
  return words ? words : null;
}

/**
 * The thing being reported. `words` is what the sheet shows of it: an idea's name, a comment's
 * words, a person's name, or a poll's question. `name` is who an idea or a comment is by, when that is known, and
 * `by` is that person's id. Neither is sent with the report: the name is for the heading, and
 * both are for offering to block that person once the report is in (src/lib/blocks.ts).
 */
export type Reporting = { kind: ReportKind; id: string; words: string; name?: string | null; by?: string | null };

/** What the sheet is headed with: "Report this idea", "Report Bo's comment", "Report Bo", "Report this poll". */
export function reportTitle(what: Reporting): string {
  if (what.kind === 'idea') return 'Report this idea';
  if (what.kind === 'poll') return 'Report this poll';
  if (what.kind === 'person') return `Report ${what.words.trim() || 'this person'}`;
  const name = what.name?.trim();
  return name ? `Report ${name}'s comment` : 'Report this comment';
}

/**
 * Whether this person is offered "Report" for something. Not for themselves, their own comment
 * or a poll they started, which the database refuses too, and not for an idea they added, which
 * they can change or remove. `by` is whoever added the idea, wrote the comment or started the
 * poll, or the person's own id.
 */
export function canReport(by: string | null | undefined, me: string | null | undefined): boolean {
  return Boolean(me) && by !== me;
}

/** How sending went: taken, or this person had already reported the same thing. */
export type Sent = 'sent' | 'already';

/** What the sheet says once a report is in. */
export function thanks(sent: Sent): { title: string; words: string } {
  return sent === 'already'
    ? { title: 'You have already reported this', words: 'We have your report and will look at it. There is no need to send it again.' }
    : { title: 'Thank you', words: 'Your report has been sent to the people who run SomeDaisy. We read every one, and remove what breaks the terms.' };
}

/** Said under the thanks: what a person can do themselves, without waiting. */
export const MEANWHILE = 'You do not have to wait for us. You can leave any group, and a group\'s owner can remove someone from it.';

/** Said on the sheet before sending: who will see the report. */
export const WHO_SEES = 'Only the people who run SomeDaisy see a report. Nobody in the group is told who sent it, or that it was sent.';

/**
 * Why a report did not go, in words for the person, from what the database answered. Every one
 * ends with another way to reach us, since someone reporting has something that matters to say.
 */
export function refusal(error: { code?: string; message?: string } | null | undefined): string {
  // PGRST202 is the database saying it has no such function: update 030 has not been run.
  if (error?.code === 'PGRST202') return `Reporting is not set up yet. Write to ${CONTACT} instead.`;
  const said = error?.message ?? '';
  if (/a lot of reports/i.test(said)) return `That is a lot of reports for one day. For anything more, write to ${CONTACT}.`;
  if (/not in one of your groups/i.test(said)) return 'That is no longer there to report. It may just have been removed.';
  if (/your own comment|your own poll|report yourself/i.test(said)) return 'That one is your own, so there is nothing to report.';
  return `We could not send your report. Try again, or write to ${CONTACT}.`;
}

/**
 * Send a report. `targetId` is the id of the idea, the comment or the person. Answers whether it
 * was taken or was already there. Throws, with words for the person, when it did not go.
 */
export async function sendReport(input: { kind: ReportKind; groupId: string; targetId: string; reason: ReportReason; note: string }): Promise<Sent> {
  let answer: { data: unknown; error: { code?: string; message?: string } | null };
  try {
    answer = await db().rpc('report', { p_kind: input.kind, p_group: input.groupId, p_target: input.targetId, p_reason: input.reason, p_note: cleanNote(input.note) });
  } catch {
    throw new Error(refusal(null));
  }
  if (answer.error) throw new Error(refusal(answer.error));
  return answer.data === false ? 'already' : 'sent';
}
