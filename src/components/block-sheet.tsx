import { useState } from 'react';

import { BLOCK_ABOUT, BLOCK_QUIET, blockLabel, blockTitle, setBlocked, type Person } from '@/lib/blocks';
import { useTheme } from '@/lib/theme';

import { Sheet } from './sheet';
import { Button, ErrorNote, T } from './ui';

/**
 * What a sheet shows to ask "Block Sam?": what blocking does, what it does not do, and the two
 * buttons. It does the blocking itself and then calls `onDone`. It is the inside of a sheet and
 * not a sheet of its own, so that a sheet already open (a person's menu, the thanks after a
 * report) can turn into the question without sliding away and back.
 */
export function BlockConfirm({ person, onCancel, onDone }: { person: Person; onCancel: () => void; onDone: () => void }) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const block = async () => {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      await setBlocked(person.id, true);
      onDone();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not save that. Try again.');
      setBusy(false);
    }
  };

  return (
    <>
      <T size={15} weight="medium" style={{ paddingHorizontal: 4 }}>
        {BLOCK_ABOUT}
      </T>
      <T size={14} weight="medium" color={colors.textMuted} style={{ paddingHorizontal: 4 }}>
        {BLOCK_QUIET}
      </T>
      <ErrorNote message={refused} />
      <Button label={blockLabel(person.name, false)} kind="danger" onPress={() => void block()} busy={busy} />
      <Button label="Cancel" kind="ghost" small onPress={onCancel} disabled={busy} />
    </>
  );
}

/**
 * The question on a sheet of its own, for a page that has no sheet open to ask it on.
 *
 * Like any sheet, it has to be placed last in the page's outermost box.
 */
export function BlockSheet({ person, onClose, onDone }: { person: Person; onClose: () => void; onDone: () => void }) {
  return (
    <Sheet title={blockTitle(person.name)} onClose={onClose}>
      <BlockConfirm person={person} onCancel={onClose} onDone={onDone} />
    </Sheet>
  );
}
