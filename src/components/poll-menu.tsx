import { useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import type { Idea } from '@/lib/data';
import { removePicture } from '@/lib/picture-files';
import { deletePoll, removePollOption, renamePoll } from '@/lib/poll-data';
import { tidyQuestion } from '@/lib/poll-draft';
import { deleteAsk, dropOptionsLabel, keepOptionsLabel, pickedByLine, removedLine, type PollMenu, type PollView } from '@/lib/poll-page';
import { QUESTION_MAX } from '@/lib/polls';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { Dialog } from './dialog';
import { Sheet, SheetRow } from './sheet';
import { Button, ErrorNote, Field, T } from './ui';

/**
 * What can be done with a poll, behind its "...": change the question, add an option, close it,
 * delete it, report it. `menu` says which of them this poll and this person have (`pollMenu` in
 * src/lib/poll-page.ts). Each row shuts the sheet and tells the page, which shows what comes next.
 *
 * Like any sheet, it has to be placed last in the page's outermost box.
 */
export function PollMenuSheet({
  question,
  menu,
  onRename,
  onAdd,
  onClosePoll,
  onDelete,
  onReport,
  onClose,
}: {
  question: string;
  menu: PollMenu;
  onRename: () => void;
  onAdd: () => void;
  onClosePoll: () => void;
  onDelete: () => void;
  onReport: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Sheet title={question} onClose={onClose}>
      <View style={{ gap: 2 }}>
        {menu.rename ? <SheetRow icon={<ActionIcon name="edit" />} label="Change the question" onPress={onRename} /> : null}
        {menu.add ? <SheetRow icon={<ActionIcon name="plus" />} label="Add an option" onPress={onAdd} /> : null}
        {menu.close ? <SheetRow icon={<ActionIcon name="tick" />} label="Close the poll" onPress={onClosePoll} /> : null}
        {menu.report ? <SheetRow icon={<ActionIcon name="flag" />} label="Report" onPress={onReport} /> : null}
        {menu.remove ? <SheetRow icon={<ActionIcon name="trash" color={colors.danger} />} label="Delete poll" onPress={onDelete} /> : null}
      </View>
    </Sheet>
  );
}

/**
 * Changing the question of an open poll. On a sheet, which rides above the keyboard. `onSaved` is
 * told once the database has the new words.
 */
export function RenamePollSheet({ pollId, question, onSaved, onClose }: { pollId: string; question: string; onSaved: () => void | Promise<void>; onClose: () => void }) {
  const [words, setWords] = useState(question);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const tidy = tidyQuestion(words);

  const save = async () => {
    if (busy || !tidy) return;
    if (tidy === question) {
      onClose();
      return;
    }
    setBusy(true);
    setRefused(null);
    try {
      await renamePoll(pollId, tidy);
      await onSaved();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not change the question. Try again.');
      setBusy(false);
    }
  };

  return (
    <Sheet title="Change the question" onClose={() => (busy ? undefined : onClose())}>
      <Field label="What are you deciding?" value={words} onChangeText={setWords} maxLength={QUESTION_MAX} autoFocus onSubmit={() => void save()} />
      <ErrorNote message={refused} />
      <Button label="Save" onPress={() => void save()} busy={busy} disabled={!tidy} />
      <Button label="Cancel" kind="ghost" small onPress={onClose} disabled={busy} />
    </Sheet>
  );
}

/**
 * What "Delete poll" asks, which depends on what the poll holds (`deleteAsk` in
 * src/lib/poll-page.ts). A poll that holds options made for it gives two choices, in the manner
 * of "Take it off the calendar" and "Delete the idea": the options can go on the poll's list as
 * ordinary ideas, or go for everyone with the poll. Any other poll gives one. A winner that is
 * already on a list is never touched.
 *
 * `listName` is the list the poll's winner goes on. `onGone` is told once the poll is deleted.
 *
 * Like any dialog, it has to be placed last in the page's outermost box.
 */
export function DeletePollDialog({ view, listName, onGone, onClose }: { view: PollView; listName: string | null; onGone: () => void | Promise<void>; onClose: () => void }) {
  const { colors } = useTheme();
  // Which of the two is being done, so only its button turns.
  const [busy, setBusy] = useState<'keep' | 'drop' | null>(null);
  const [refused, setRefused] = useState<string | null>(null);
  const ask = deleteAsk(view, listName);

  const goAhead = async (what: 'keep' | 'drop') => {
    if (busy) return;
    setBusy(what);
    setRefused(null);
    try {
      await deletePoll(view.poll.id, what === 'keep');
      // An option's own picture is a file, which nothing shows once the option is deleted.
      if (what === 'drop' && ask.kind === 'made') for (const idea of ask.options) void removePicture(idea.picture);
      await onGone();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not delete the poll. Try again.');
      setBusy(null);
    }
  };

  if (ask.kind === 'plain') {
    return (
      <Dialog title="Delete this poll?" onClose={onClose} locked={busy !== null}>
        <T size={15} weight="medium">
          {ask.says}
        </T>
        <T size={15} weight="extra" color={colors.danger}>
          This cannot be undone.
        </T>
        <ErrorNote message={refused} />
        <Button label="Delete poll" kind="danger" onPress={() => void goAhead('keep')} busy={busy === 'keep'} />
        <Button label="Keep the poll" kind="ghost" small onPress={onClose} disabled={busy !== null} />
      </Dialog>
    );
  }

  const count = ask.options.length;
  return (
    <Dialog title="Delete this poll?" onClose={onClose} locked={busy !== null}>
      <T size={15} weight="medium">
        {count === 1 ? 'It holds 1 option that was made for it.' : `It holds ${count} options that were made for it.`} You can put {count === 1 ? 'it' : 'them'} on {ask.listName ? `the ${ask.listName} list` : 'the list'} as{' '}
        {count === 1 ? 'an ordinary idea' : 'ordinary ideas'}.
      </T>
      <T size={15} weight="medium">
        Or delete {count === 1 ? 'it' : 'them'} with the poll. Then {count === 1 ? 'it goes' : 'they go'} for everyone in the group, with {count === 1 ? 'its' : 'their'} comments and pictures.
      </T>
      <T size={15} weight="extra" color={colors.danger}>
        Deleting {count === 1 ? 'the option' : 'the options'} cannot be undone.
      </T>
      <ErrorNote message={refused} />
      <Choice label={keepOptionsLabel(count, ask.listName)} onPress={() => void goAhead('keep')} busy={busy === 'keep'} disabled={busy === 'drop'} />
      <Choice label={dropOptionsLabel(count)} danger onPress={() => void goAhead('drop')} busy={busy === 'drop'} disabled={busy === 'keep'} />
      <Button label="Keep the poll" kind="ghost" small onPress={onClose} disabled={busy !== null} />
    </Dialog>
  );
}

/** One of two things a question could mean, as an outlined button whose words can run to two lines: it grows to hold them. */
function Choice({ label, danger, onPress, busy, disabled }: { label: string; danger?: boolean; onPress: () => void; busy: boolean; disabled: boolean }) {
  const { colors } = useTheme();
  const ink = danger ? colors.danger : colors.link;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: disabled || busy }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 56,
        borderRadius: 28,
        alignItems: 'center',
        justifyContent: 'center',
        paddingVertical: 10,
        paddingHorizontal: 20,
        backgroundColor: colors.card,
        borderWidth: 3,
        borderColor: danger ? colors.danger : colors.button,
        opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
      })}>
      {busy ? (
        <ActivityIndicator color={ink} />
      ) : (
        <T size={16} weight="extra" color={ink} center>
          {label}
        </T>
      )}
    </Pressable>
  );
}

/**
 * What can be done with one option of a poll, behind the "..." on its row: open its idea, take it
 * out of the poll, report it.
 *
 * Like any sheet, it has to be placed last in the page's outermost box.
 */
export function OptionMenuSheet({
  idea,
  canRemove,
  canReport,
  onOpen,
  onRemove,
  onReport,
  onClose,
}: {
  idea: Idea;
  canRemove: boolean;
  canReport: boolean;
  onOpen: () => void;
  onRemove: () => void;
  onReport: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Sheet title={idea.title} onClose={onClose}>
      <View style={{ gap: 2 }}>
        <SheetRow icon={<ActionIcon name="comment" />} label="Open the idea" onPress={onOpen} />
        {canReport ? <SheetRow icon={<ActionIcon name="flag" />} label="Report" onPress={onReport} /> : null}
        {canRemove ? <SheetRow icon={<ActionIcon name="trash" color={colors.danger} />} label="Remove from the poll" onPress={onRemove} /> : null}
      </View>
    </Sheet>
  );
}

/**
 * Taking one option out of an open poll, which asks first. An idea that came from a list goes
 * back to it. An option made for the poll is deleted for everyone, and the question says so.
 * `pickers` is how many people picked it, when the person looking can see that. `onGone` is told
 * what to say once it has left: the database answers with how many had picked it.
 *
 * Like any dialog, it has to be placed last in the page's outermost box.
 */
export function RemoveOptionDialog({
  pollId,
  idea,
  made,
  pickers,
  onGone,
  onClose,
}: {
  pollId: string;
  idea: Idea;
  made: boolean;
  pickers: number | null;
  onGone: (said: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const picked = pickers === null ? null : pickedByLine(pickers);

  const goAhead = async () => {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      const had = await removePollOption(pollId, idea.id);
      // Its own picture is a file, which nothing shows once the option is deleted.
      if (made) void removePicture(idea.picture);
      await onGone(removedLine(idea.title, made, had));
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not remove it. Try again.');
      setBusy(false);
    }
  };

  return (
    <Dialog title={made ? `Delete ${idea.title}?` : `Remove ${idea.title} from the poll?`} onClose={onClose} locked={busy}>
      <T size={15} weight="medium">
        {made ? 'It was made for this poll, so it goes for everyone in the group, with its comments and its picture.' : 'It goes back to its list.'}
        {picked ? ` ${picked} ${made ? 'Those picks go with it.' : 'Those picks are taken off.'}` : ''}
      </T>
      {made ? (
        <T size={15} weight="extra" color={colors.danger}>
          This cannot be undone.
        </T>
      ) : null}
      <ErrorNote message={refused} />
      <Button label={made ? 'Delete the option' : 'Remove from the poll'} kind="danger" onPress={() => void goAhead()} busy={busy} />
      <Button label="Keep it in the poll" kind="ghost" small onPress={onClose} disabled={busy} />
    </Dialog>
  );
}
