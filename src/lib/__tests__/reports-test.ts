import { CONTACT } from '../privacy';
import { canReport, cleanNote, MEANWHILE, NOTE_MAX, REASONS, reasonSays, refusal, reportTitle, sendReport, thanks, WHO_SEES } from '../reports';
import { db } from '../supabase';
import { SECTIONS } from '../terms';

jest.mock('../supabase', () => ({ db: jest.fn() }));

/** A stand-in for Supabase: `rpc` answers as the database would. */
function fakeClient(rpc: (name: string, args?: Record<string, unknown>) => Promise<{ data: unknown; error: unknown }>) {
  const client = { rpc: jest.fn(rpc) };
  jest.mocked(db).mockReturnValue(client as never);
  return client;
}

const GROUP = '0f0e0d0c-0b0a-4908-8706-050403020100';
const COMMENT = '11111111-2222-4333-8444-555555555555';

describe('what can be wrong with something', () => {
  it('offers the reasons the database takes, and no other', () => {
    // The same keys as the check on reports.reason in supabase/updates/030-reports.sql.
    expect(REASONS.map((r) => r.key).sort()).toEqual(['hateful', 'other', 'sexual', 'spam', 'unsafe']);
    expect(new Set(REASONS.map((r) => r.label)).size).toBe(REASONS.length);
  });

  it('ends with "Something else", for what the others do not cover', () => {
    expect(REASONS[REASONS.length - 1]).toEqual({ key: 'other', label: 'Something else' });
  });

  it('reads a reason back in words, and one it does not know as "Something else"', () => {
    expect(reasonSays('spam')).toBe('Spam or a scam');
    expect(reasonSays('hateful')).toBe('Threats, bullying or hate');
    for (const odd of ['boring', '', null, undefined]) expect(reasonSays(odd)).toBe('Something else');
  });
});

describe('cleanNote', () => {
  it('trims the words, and is nothing when there are none', () => {
    expect(cleanNote('  He keeps doing it \n')).toBe('He keeps doing it');
    expect(cleanNote('')).toBeNull();
    expect(cleanNote(' \n\t ')).toBeNull();
  });

  it('never sends more than the database takes', () => {
    expect(cleanNote('x'.repeat(NOTE_MAX + 50))).toHaveLength(NOTE_MAX);
    expect(cleanNote(`${'x'.repeat(NOTE_MAX - 1)}  y`)).toHaveLength(NOTE_MAX - 1);
  });
});

describe('reportTitle', () => {
  it('names what is being reported', () => {
    expect(reportTitle({ kind: 'idea', id: 'i', words: 'Picnic' })).toBe('Report this idea');
    expect(reportTitle({ kind: 'comment', id: 'c', words: 'Rude', name: 'Bo' })).toBe("Report Bo's comment");
    expect(reportTitle({ kind: 'person', id: 'p', words: 'Bo' })).toBe('Report Bo');
    expect(reportTitle({ kind: 'poll', id: 'q', words: 'Where do we stay?', name: 'Bo' })).toBe('Report this poll');
  });

  it('has words for a comment whose writer has left, and a person with no name', () => {
    expect(reportTitle({ kind: 'comment', id: 'c', words: 'Rude', name: null })).toBe('Report this comment');
    expect(reportTitle({ kind: 'comment', id: 'c', words: 'Rude', name: '  ' })).toBe('Report this comment');
    expect(reportTitle({ kind: 'person', id: 'p', words: ' ' })).toBe('Report this person');
  });
});

describe('canReport', () => {
  it('is for what somebody else added, never your own', () => {
    expect(canReport('bo', 'ann')).toBe(true);
    expect(canReport('ann', 'ann')).toBe(false);
  });

  it('is for something whose adder has gone', () => {
    expect(canReport(null, 'ann')).toBe(true);
    expect(canReport(undefined, 'ann')).toBe(true);
  });

  it('is not for someone who is not signed in', () => {
    expect(canReport('bo', null)).toBe(false);
    expect(canReport('bo', undefined)).toBe(false);
    expect(canReport(null, null)).toBe(false);
  });
});

describe('sendReport', () => {
  it('sends what was chosen, with the words tidied', async () => {
    const client = fakeClient(async () => ({ data: true, error: null }));
    expect(await sendReport({ kind: 'comment', groupId: GROUP, targetId: COMMENT, reason: 'hateful', note: '  Unkind  ' })).toBe('sent');
    expect(client.rpc).toHaveBeenCalledWith('report', { p_kind: 'comment', p_group: GROUP, p_target: COMMENT, p_reason: 'hateful', p_note: 'Unkind' });
  });

  it('sends no words when none were added', async () => {
    const client = fakeClient(async () => ({ data: true, error: null }));
    await sendReport({ kind: 'person', groupId: GROUP, targetId: COMMENT, reason: 'other', note: '   ' });
    expect(client.rpc).toHaveBeenCalledWith('report', expect.objectContaining({ p_note: null }));
  });

  it('says when this person had already reported it', async () => {
    fakeClient(async () => ({ data: false, error: null }));
    expect(await sendReport({ kind: 'idea', groupId: GROUP, targetId: COMMENT, reason: 'spam', note: '' })).toBe('already');
  });

  it('says in plain words why a report did not go', async () => {
    const send = () => sendReport({ kind: 'comment', groupId: GROUP, targetId: COMMENT, reason: 'spam', note: '' });
    fakeClient(async () => ({ data: null, error: { code: 'PGRST202', message: 'Could not find the function public.report' } }));
    await expect(send()).rejects.toThrow(`Reporting is not set up yet. Write to ${CONTACT} instead.`);
    fakeClient(async () => ({ data: null, error: { code: 'P0001', message: 'That is a lot of reports for one day' } }));
    await expect(send()).rejects.toThrow('That is a lot of reports for one day');
    fakeClient(async () => ({ data: null, error: { code: 'P0001', message: 'That is not in one of your groups' } }));
    await expect(send()).rejects.toThrow('That is no longer there to report');
    // The database refuses a poll's question from whoever started the poll.
    fakeClient(async () => ({ data: null, error: { code: 'P0001', message: 'You cannot report your own poll' } }));
    await expect(send()).rejects.toThrow('That one is your own, so there is nothing to report.');
    fakeClient(async () => {
      throw new Error('offline');
    });
    await expect(send()).rejects.toThrow(`We could not send your report. Try again, or write to ${CONTACT}.`);
  });
});

describe('refusal', () => {
  it('gives another way to reach us whenever a report cannot be sent', () => {
    for (const error of [{ code: 'PGRST202' }, { message: 'That is a lot of reports for one day' }, { message: 'something unexpected' }, null, undefined]) {
      expect(refusal(error)).toContain(CONTACT);
    }
  });

  it('never shows the database\'s own words for something unexpected', () => {
    expect(refusal({ code: '23505', message: 'duplicate key value violates unique constraint "reports_one_open"' })).not.toMatch(/duplicate|constraint/);
  });

  it('has words for a thing that is the person\'s own', () => {
    expect(refusal({ message: 'You cannot report your own comment' })).toBe('That one is your own, so there is nothing to report.');
    expect(refusal({ message: 'You cannot report yourself' })).toBe('That one is your own, so there is nothing to report.');
  });
});

describe('the words round a report', () => {
  it('thanks the person, and says so when the report was already in', () => {
    expect(thanks('sent').title).toBe('Thank you');
    expect(thanks('sent').words).toContain('We read every one');
    expect(thanks('already').title).toBe('You have already reported this');
    expect(thanks('already').words).toContain('no need to send it again');
  });

  it('says who sees a report, and what a person can do without waiting', () => {
    expect(WHO_SEES).toContain('Only the people who run SomeDaisy see a report');
    expect(WHO_SEES).toContain('Nobody in the group is told');
    expect(MEANWHILE).toContain('You can leave any group');
    expect(MEANWHILE).toContain("a group's owner can remove someone from it");
  });

  it('has no long dashes in anything a person reads', () => {
    const all = [...REASONS.map((r) => r.label), WHO_SEES, MEANWHILE, thanks('sent').words, thanks('already').words, refusal(null), refusal({ code: 'PGRST202' })].join(' ');
    expect(all).not.toMatch(/[–—]/);
  });

  it('is described the same way in the terms of service', () => {
    const terms = SECTIONS.flatMap((s) => s.blocks.flat()).join('\n');
    expect(terms).toContain('report it from inside SomeDaisy');
    expect(terms).toContain('Nobody in the group is told who sent it');
  });
});
