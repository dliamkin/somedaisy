import { useState } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import type { GroupData, Idea } from '@/lib/data';
import { cardPicture } from '@/lib/pictures';
import { closePoll } from '@/lib/poll-data';
import { closeAsk, closeRefusal, notVotedLine, optionAbout, winsLine, type PollView } from '@/lib/poll-page';
import { useTheme } from '@/lib/theme';

import { MarkCircle, OptionPicture, OptionRow } from './poll-bits';
import { Sheet } from './sheet';
import { Button, ErrorNote, T } from './ui';

// Roughly what the sheet has besides its list of tied options: its heading, its buttons and the room around them.
const AROUND_LIST = 300;

/**
 * What "Close the poll" asks before it closes anything. It depends on how the poll stands
 * (`closeAsk` in src/lib/poll-page.ts):
 *   - one option ahead: it says which wins, and who has not voted yet;
 *   - a tie at the top: the tied options, to choose the one that wins;
 *   - nobody has voted: whether to close with no winner;
 *   - people have voted and the person looking has not: they cannot see how it stands, so it says
 *     that whatever is ahead wins.
 * Closing is one call to the database, which works the winner out itself and refuses when the
 * votes have moved on since this sheet was drawn. `onClosed` is told once the poll is closed.
 *
 * Like any sheet, it has to be placed last in the page's outermost box.
 */
export function ClosePollSheet({
  view,
  group,
  nameOf,
  onClosed,
  onClose,
}: {
  view: PollView;
  group: Pick<GroupData, 'lists'>;
  nameOf: (userId: string | null) => string;
  onClosed: () => void | Promise<void>;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  // The tied option chosen to win.
  const [chosen, setChosen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  const ask = closeAsk(view);
  const waiting = notVotedLine(view.waiting.map((m) => nameOf(m.user_id)));
  // A tied option that has left the poll since it was chosen is no longer the choice.
  const winner = ask.kind === 'leader' ? ask.winner.id : ask.kind === 'tie' ? (ask.tied.some((idea) => idea.id === chosen) ? chosen : null) : null;

  const close = async () => {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      await closePoll(view.poll.id, winner);
      await onClosed();
    } catch (e) {
      setRefused(closeRefusal(e instanceof Error ? e.message : null, view.seesPicks));
      setBusy(false);
    }
  };

  const shut = () => {
    if (!busy) onClose();
  };

  const said = (words: string, quiet?: boolean) => (
    <T size={15} weight="medium" color={quiet ? colors.textMuted : undefined} style={{ paddingHorizontal: 4 }}>
      {words}
    </T>
  );

  const buttons = (ready: boolean) => (
    <>
      <ErrorNote message={refused} />
      <Button label="Close it" onPress={() => void close()} busy={busy} disabled={!ready} />
      <Button label="Not yet" kind="ghost" small onPress={shut} disabled={busy} />
    </>
  );

  if (ask.kind === 'tie') {
    const row = (idea: Idea) => (
      <OptionRow
        key={idea.id}
        picture={<OptionPicture picture={cardPicture(idea)} list={group.lists.find((l) => l.id === idea.list_id)} all={group.lists} />}
        name={idea.title}
        about={optionAbout(idea)}
        selected={winner === idea.id}
        label={winner === idea.id ? `${idea.title}. Chosen to win.` : `${idea.title}. Tap to choose it as the winner.`}
        right={<MarkCircle mark={winner === idea.id ? 1 : null} each={1} />}
        onPress={() => setChosen(idea.id)}
      />
    );
    return (
      <Sheet title="It's a tie. Which one wins?" onClose={shut}>
        {waiting ? said(waiting, true) : null}
        <ScrollView style={{ maxHeight: Math.max(150, height - AROUND_LIST) }} contentContainerStyle={{ gap: 8, paddingVertical: 2 }} keyboardShouldPersistTaps="handled">
          {ask.tied.map(row)}
        </ScrollView>
        {buttons(winner !== null)}
      </Sheet>
    );
  }

  return (
    <Sheet title="Close the poll?" onClose={shut}>
      <View style={{ gap: 6 }}>
        {ask.kind === 'leader' ? said(winsLine(ask.winner.title, ask.score, view.each)) : null}
        {ask.kind === 'nobody' ? said('Nobody has voted yet. Close it with no winner?') : null}
        {ask.kind === 'unseen' ? said('You have not voted, so you cannot see how it stands. Whatever is ahead wins.') : null}
        {ask.kind !== 'nobody' && waiting ? said(waiting, true) : null}
        {said('Nobody can vote once it is closed.', true)}
      </View>
      {buttons(true)}
    </Sheet>
  );
}
