import { router, useFocusEffect, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ActionIcon } from '@/components/action-icons';
import { AddOptionSheet } from '@/components/add-option';
import { CloseIcon, PlusIcon } from '@/components/daisy';
import { Dialog } from '@/components/dialog';
import { ListChooser } from '@/components/list-chooser';
import { DashedButton, OptionPicture, OptionRow } from '@/components/poll-bits';
import { Button, ErrorNote, Field, Loading, Screen, Segmented, T, TopBar } from '@/components/ui';
import { fetchGroup, markChanged, type GroupData } from '@/lib/data';
import { siteName } from '@/lib/links';
import { cardPicture } from '@/lib/pictures';
import { NO_POLLS, startPoll } from '@/lib/poll-data';
import { borrowable, borrowedIn, canStart, draftFrom, keepKnown, roomIn, soFar, startNeeds, startPicking, takePicked, tidyQuestion, toStart, withIdeas, withNew, without, worthKeeping, type PollDraft } from '@/lib/poll-draft';
import { COUNTS, OPTIONS_MAX, QUESTION_MAX, type Each } from '@/lib/polls';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

// What each person picks, as the two choices of the switch.
const EACH: { key: 'one' | 'two'; label: string }[] = [
  { key: 'one', label: 'One' },
  { key: 'two', label: 'Their top two' },
];

/**
 * New poll: a question, the list the winner goes on, the options, and whether each person picks
 * one or their top two. Nothing is saved until "Start the poll", which makes the poll and its
 * new ideas in one go and tells the group. What is held until then is in `src/lib/poll-draft.ts`.
 *
 * The page's address can name the list the winner goes on to begin with (`list`), and a question
 * to fill in (`question`), which is how the Polls page starts a poll from one of its questions.
 */
export default function NewPoll() {
  const { colors } = useTheme();
  const { id, list, question } = useLocalSearchParams<{ id: string; list?: string; question?: string }>();
  const { userId } = useSession();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [draft, setDraft] = useState<PollDraft>(() => draftFrom(list ?? null, question));
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Leaving with options on the page is asked about first. `leave` goes on with the leaving that was stopped.
  const [started, setStarted] = useState(false);
  const leave = useRef<(() => void) | null>(null);
  const [asking, setAsking] = useState(false);

  useEffect(() => {
    if (!id) return;
    fetchGroup(id).then(
      (g) => {
        setGroup(g);
        if (g) setDraft((d) => (d.listId && g.lists.some((l) => l.id === d.listId) ? d : { ...d, listId: g.lists[0]?.id ?? null }));
      },
      (e: Error) => {
        setError(e.message);
        setGroup(null);
      },
    );
  }, [id]);

  // Back from "Pick from ideas": the ideas that were ticked there join the poll.
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      const picked = takePicked(id);
      if (picked.length > 0) setDraft((d) => withIdeas(d, picked));
    }, [id]),
  );

  const guard = !started && worthKeeping(draft);
  const allow = usePreventRemove(guard, ({ repeat }) => {
    leave.current = repeat;
    setAsking(true);
  });

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));

  if (group === undefined) return <Loading />;
  if (!group) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="New poll" backTo={`/group/${id}`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          {error ? 'The group could not be loaded. Check your connection, then try again.' : 'That group could not be found.'}
        </T>
      </Screen>
    );
  }
  if (group.polls === null || group.lists.length === 0) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="New poll" backTo={`/group/${id}`} />
        {group.polls === null ? (
          <ErrorNote message={NO_POLLS} />
        ) : (
          <T weight="medium" color={colors.textMuted}>
            A poll puts its winner on a list, and this group has no lists yet. Make a list first.
          </T>
        )}
      </Screen>
    );
  }

  // The ideas that can still be borrowed. One that was given a date or deleted since it was
  // picked is dropped from the poll when it starts, and is not shown as an option here.
  const asked = new Set((group.asks ?? []).map((a) => a.idea_id));
  const free = new Map(
    borrowable(group.ideas, [], asked)
      .filter((row) => !row.why)
      .map((row) => [row.idea.id, row.idea]),
  );
  const shown = keepKnown(draft, new Set(free.keys()));
  const winnerList = group.lists.find((l) => l.id === shown.listId) ?? null;
  const ready = canStart(shown);
  const room = roomIn(shown);

  const pickFromIdeas = () => {
    startPicking(group.id, { already: borrowedIn(shown), room });
    router.push(`/group/${group.id}/poll-ideas` as never);
  };

  const start = async () => {
    if (!ready || busy || !shown.listId) return;
    setBusy(true);
    setError(null);
    try {
      const { fresh, borrowed } = toStart(shown);
      const made = await startPoll({ groupId: group.id, question: tidyQuestion(shown.question), each: shown.each, listId: shown.listId, fresh, borrowed });
      markChanged(group.id);
      // The poll is saved, so leaving is no longer asked about. Its own page takes this one's place.
      setStarted(true);
      allow();
      router.replace(`/group/${group.id}/poll?poll=${made}` as never);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the poll. Try again.');
      setBusy(false);
    }
  };

  const needs = startNeeds(shown);
  const nameOf = (uid: string | null) => (uid === userId ? 'you' : (group.members.find((m) => m.user_id === uid)?.name ?? 'someone'));

  return (
    <>
      <Screen
        footer={
          <>
            <Button label="Start the poll" onPress={() => void start()} disabled={!ready} busy={busy} />
            <T size={13} color={colors.textMuted} center>
              {needs ?? (group.members.length > 1 ? 'Everyone in the group is told.' : 'You are the only one here so far.')}
            </T>
          </>
        }>
        <TopBar title="New poll" backTo={`/group/${id}`} />
        <Field label="What are you deciding?" value={shown.question} onChangeText={(question) => setDraft({ ...shown, question })} placeholder="Where do we stay?" maxLength={QUESTION_MAX} />

        <View style={{ gap: 8 }}>
          <ListChooser all={group.lists} lists={group.lists} chosenId={shown.listId} onChoose={(listId) => setDraft({ ...shown, listId })} heading="The winner goes on" />
          <T size={13} color={colors.textMuted}>
            Only the winner shows up on that list. The rest stay in the poll.
          </T>
        </View>

        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <T size={16} weight="extra">
              Options
            </T>
            <T size={13} weight="medium" color={colors.textMuted}>
              {soFar(shown.options.length)}
            </T>
          </View>
          {shown.options.map((option) => {
            const idea = option.kind === 'idea' ? (free.get(option.ideaId) ?? null) : null;
            const name = option.kind === 'new' ? option.title : (idea?.title ?? '');
            const from = idea ? (group.lists.find((l) => l.id === idea.list_id) ?? null) : null;
            // The site its link is on, or who added it.
            const link = option.kind === 'new' ? option.link : (idea?.link ?? null);
            const about = (link ? siteName(link) : '') || `Added by ${option.kind === 'new' ? 'you' : nameOf(idea?.added_by ?? null)}`;
            return (
              <OptionRow
                key={option.key}
                picture={<OptionPicture picture={option.kind === 'new' ? option.picture : idea ? cardPicture(idea) : null} list={option.kind === 'new' ? winnerList : from} all={group.lists} />}
                name={name}
                about={about}
                right={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${name}`}
                    onPress={() => setDraft(without(shown, option.key))}
                    hitSlop={6}
                    style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, opacity: pressed ? 0.6 : 1 })}>
                    <CloseIcon color={colors.textMuted} />
                  </Pressable>
                }
              />
            );
          })}
          {room > 0 ? (
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <DashedButton label="Add an option" icon={<PlusIcon size={16} color={colors.link} />} onPress={() => setAdding(true)} />
              <DashedButton label="Pick from ideas" icon={<ActionIcon name="poll" size={16} color={colors.link} />} onPress={pickFromIdeas} />
            </View>
          ) : (
            <T size={13} color={colors.textMuted}>
              {`That is ${OPTIONS_MAX} options, which is the most a poll can have.`}
            </T>
          )}
        </View>

        <View style={{ gap: 8 }}>
          <T size={16} weight="extra">
            Each person picks
          </T>
          <Segmented label="How many each person picks" options={EACH} value={shown.each === 2 ? 'two' : 'one'} onChange={(key) => setDraft({ ...shown, each: (key === 'two' ? 2 : 1) as Each })} />
          {shown.each === 2 ? (
            <T size={13} color={colors.textMuted}>
              {COUNTS}
            </T>
          ) : null}
        </View>
        <ErrorNote message={error} />
      </Screen>

      {adding ? (
        <AddOptionSheet
          room={room}
          onAdd={(options) => {
            const next = withNew(shown, options);
            setDraft(next.draft);
            return next.added;
          }}
          onClose={() => setAdding(false)}
        />
      ) : null}

      {asking ? (
        <Dialog title="Leave without starting?" onClose={() => setAsking(false)}>
          <T size={15} weight="medium">
            Your options will be lost.
          </T>
          <Button
            label="Leave"
            kind="danger"
            onPress={() => {
              setAsking(false);
              setStarted(true);
              const go = leave.current;
              leave.current = null;
              go?.();
            }}
          />
          <Button label="Keep going" kind="ghost" small onPress={() => setAsking(false)} />
        </Dialog>
      ) : null}
    </>
  );
}
