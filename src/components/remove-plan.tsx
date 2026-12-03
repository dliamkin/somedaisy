import { useState } from 'react';

import { deleteIdea, markChanged, planIdea } from '@/lib/data';
import { removePicture } from '@/lib/picture-files';
import { useTheme } from '@/lib/theme';

import { Dialog } from './dialog';
import { Button, ErrorNote, T } from './ui';

/** A plan, as far as taking it off the calendar goes: which idea, what to call it, and where its own picture is kept. */
export type Removable = { id: string; title: string; picture?: string | null };

/**
 * What "Delete" on a plan in the calendar asks: a plan is an idea with a date, so there are two
 * things it could mean. Taking the date off leaves the idea on its list for another day. Deleting
 * the idea removes it for everyone, with its comments and answers, and cannot be undone.
 *
 * `onGone` is told once either has been done, to read the page afresh.
 *
 * Like any dialog, it has to be placed last in the page's outermost box.
 */
export function RemovePlanDialog({ groupId, plan, onGone, onClose }: { groupId: string; plan: Removable; onGone: () => void | Promise<void>; onClose: () => void }) {
  const { colors } = useTheme();
  // Which of the two is being done, so only its button turns.
  const [busy, setBusy] = useState<'date' | 'idea' | null>(null);
  const [refused, setRefused] = useState<string | null>(null);

  const goAhead = async (what: 'date' | 'idea') => {
    if (busy) return;
    setBusy(what);
    setRefused(null);
    try {
      if (what === 'date') {
        await planIdea(plan.id, null);
      } else {
        await deleteIdea(plan.id);
        // Its own picture is a file, which nothing shows any more.
        void removePicture(plan.picture);
      }
      // The group's page tells the other members when it is next looked at.
      markChanged(groupId);
      await onGone();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : what === 'date' ? 'Could not take it off the calendar.' : 'Could not delete the idea.');
      setBusy(null);
    }
  };

  return (
    <Dialog title={`Delete ${plan.title}?`} onClose={onClose} locked={busy !== null}>
      <T size={15} weight="medium">
        Take it off the calendar, and it stays on its list as an idea without a date.
      </T>
      <T size={15} weight="medium">
        Or delete the idea itself. Then it goes for everyone in the group, with its comments, its picture and everyone&apos;s answers.
      </T>
      <T size={15} weight="extra" color={colors.danger}>
        Deleting the idea cannot be undone.
      </T>
      <ErrorNote message={refused} />
      <Button label="Take it off the calendar" kind="outline" onPress={() => void goAhead('date')} busy={busy === 'date'} disabled={busy === 'idea'} />
      <Button label="Delete the idea" kind="danger" onPress={() => void goAhead('idea')} busy={busy === 'idea'} disabled={busy === 'date'} />
      <Button label="Cancel" kind="ghost" small onPress={onClose} disabled={busy !== null} />
    </Dialog>
  );
}
