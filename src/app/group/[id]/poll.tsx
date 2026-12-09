import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';

import { ActionIcon } from '@/components/action-icons';
import { AddOptionSheet } from '@/components/add-option';
import { PlusIcon } from '@/components/daisy';
import { DashedButton, OptionPicture, StandingRow, VoteRow, type Picker } from '@/components/poll-bits';
import { Button, ErrorNote, Loading, Screen, T, TopBar } from '@/components/ui';
import { fetchGroup, markChanged, type GroupData, type Idea } from '@/lib/data';
import { gather, listenToGroup } from '@/lib/live';
import { cardPicture } from '@/lib/pictures';
import { addPollOptions, clearPollPicks, NO_POLLS, nudgePoll, savePollPicks } from '@/lib/poll-data';
import { askedLine, barPart, foldLabel, foldUnpicked, isAhead, nudgedLine, optionAbout, scoreParts, viewPoll, waitingLine, type PollView } from '@/lib/poll-page';
import { COUNTS, marksAmong, marksLine, markOf, OPTIONS_MAX, ruleWords, sameMarks, tapHint, tapMark, votedLine, type Marks, type Standing } from '@/lib/polls';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

// With more options than this, the marked rows may have scrolled away, so the picks are named over the button.
const NAME_PICKS_FROM = 5;

/**
 * A poll's own page. What it shows depends on the poll and on the person looking:
 *   - an open poll they have not voted in: every option, to tap a first choice and a second;
 *   - an open poll they have voted in: how it stands, and who it is waiting on.
 * Every change is made by a database function (`src/lib/poll-data.ts`), and the page then loads
 * the group again, as it does when anyone else changes something.
 */
export default function PollPage() {
  const { colors } = useTheme();
  const { id, poll: pollId } = useLocalSearchParams<{ id: string; poll?: string }>();
  const { userId } = useSession();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  // The marks being chosen. Null until a row is tapped: until then the saved vote is what shows.
  const [marks, setMarks] = useState<Marks | null>(null);
  // "Change my vote": someone who has voted is choosing again.
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  // The options nobody picked, unfolded.
  const [unfolded, setUnfolded] = useState(false);
  const [nudging, setNudging] = useState(false);
  const [nudged, setNudged] = useState<string | null>(null);
  const tell = useRef<() => void>(() => {});

  const load = useCallback(async () => {
    if (!id) return null;
    try {
      const g = await fetchGroup(id);
      setGroup(g);
      setError(null);
      return g;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the poll.');
      setGroup((had) => had ?? null);
      return null;
    }
  }, [id]);

  // A vote from anyone else moves the numbers here as it is saved (see the group's page).
  useEffect(() => {
    if (!supabase || !id) return;
    const reload = gather(() => void load());
    const live = listenToGroup(supabase, id, reload.ask);
    tell.current = live.tell;
    return () => {
      tell.current = () => {};
      reload.cancel();
      live.stop();
    };
  }, [id, load]);

  useFocusEffect(
    useCallback(() => {
      void load();
      const timer = setInterval(() => void load(), 20000);
      const back = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => {
        clearInterval(timer);
        back.remove();
      };
    }, [load]),
  );

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));

  if (group === undefined) return <Loading />;
  const view = group && pollId ? viewPoll(group, pollId, userId) : null;
  if (!group || !view) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="Poll" backTo={`/group/${id}`} />
        <ErrorNote message={error ?? (group && group.polls === null ? NO_POLLS : null)} />
        {group && group.polls === null ? null : (
          <T weight="medium" color={colors.textMuted}>
            {error ? 'The poll could not be loaded. Check your connection, then try again.' : group ? 'That poll is not here any more. Someone may have deleted it.' : 'That group could not be found.'}
          </T>
        )}
      </Screen>
    );
  }

  const { poll, each, options } = view;
  const ids = options.map((idea) => idea.id);
  const nameOf = (uid: string | null) => (uid === userId ? 'you' : (group.members.find((m) => m.user_id === uid)?.name ?? 'someone'));
  const listOf = (idea: Idea) => group.lists.find((l) => l.id === idea.list_id) ?? null;
  const openIdea = (idea: Idea) => router.push(`/group/${group.id}/comments?idea=${idea.id}&from=poll` as never);

  // After something was saved: show it here, and tell whoever else has the group open.
  const saved = async () => {
    markChanged(group.id);
    await load();
    tell.current();
  };

  const voting = !view.voted || changing;
  // An option that has left the poll since it was marked takes its mark with it.
  const chosen = marksAmong(marks ?? view.mine, ids);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setRefused(null);
    try {
      if (chosen.first) await savePollPicks(poll.id, chosen);
      else await clearPollPicks(poll.id);
      await saved();
      setChanging(false);
      setMarks(null);
      setNudged(null);
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not save your vote. Try again.');
    }
    setSaving(false);
  };

  const nudge = async () => {
    if (nudging) return;
    setNudging(true);
    setRefused(null);
    try {
      const told = await nudgePoll(poll.id);
      setNudged(nudgedLine(told.map((uid) => nameOf(uid))));
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not send the nudge. Try again.');
    }
    setNudging(false);
  };

  const head = (line: string) => (
    <View style={{ gap: 6 }}>
      <T size={24} weight="black" style={{ letterSpacing: -0.4, lineHeight: 28 }}>
        {poll.question}
      </T>
      <T size={14} color={colors.textMuted}>
        {line}
      </T>
    </View>
  );

  const addSheet = adding ? (
    <AddOptionSheet
      room={OPTIONS_MAX - options.length}
      onAdd={async (fresh) => {
        const fits = fresh.slice(0, Math.max(0, OPTIONS_MAX - options.length));
        if (fits.length === 0) return 0;
        await addPollOptions(poll.id, fits);
        await saved();
        return fits.length;
      }}
      onClose={() => setAdding(false)}
    />
  ) : null;

  if (voting) {
    const line = options.length > NAME_PICKS_FROM ? marksLine(chosen, (ideaId) => options.find((idea) => idea.id === ideaId)?.title) : null;
    // Someone who has not voted has to choose something. Someone changing their vote can also take it back.
    const nothing = !chosen.first;
    const same = view.voted && sameMarks(chosen, view.mine);
    return (
      <>
        <Screen
          footer={
            <>
              {line ? (
                <T size={13} weight="extra" center lines={2}>
                  {line}
                </T>
              ) : null}
              <Button label={view.voted && nothing ? 'Take my vote back' : 'Save my vote'} onPress={() => void save()} disabled={(nothing && !view.voted) || same} busy={saving} />
              {view.voted ? (
                <Button
                  label="Keep my vote as it was"
                  kind="ghost"
                  small
                  onPress={() => {
                    setChanging(false);
                    setMarks(null);
                    setRefused(null);
                  }}
                  disabled={saving}
                />
              ) : (
                <T size={12} color={colors.textMuted} center>
                  You can change it until the poll closes.
                </T>
              )}
            </>
          }>
          <TopBar title="Poll" backTo={`/group/${id}`} />
          {head(askedLine(poll.started_by ? nameOf(poll.started_by) : null, view.votedCount, view.of))}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.selected }}>
            <ActionIcon name="poll" size={18} color={colors.accentText} />
            <T size={14} weight="extra" style={{ flex: 1 }}>
              {tapHint(each)}
            </T>
          </View>
          <ErrorNote message={refused ?? error} />
          <View style={{ gap: 8 }}>
            {options.map((idea) => (
              <VoteRow
                key={idea.id}
                picture={<OptionPicture picture={cardPicture(idea)} list={listOf(idea)} all={group.lists} size={72} round={18} />}
                name={idea.title}
                about={optionAbout(idea)}
                mark={markOf(chosen, idea.id)}
                each={each}
                onTap={() => setMarks(tapMark(chosen, idea.id, each))}
                onOpen={() => openIdea(idea)}
              />
            ))}
            {options.length < OPTIONS_MAX ? (
              <View style={{ flexDirection: 'row' }}>
                <DashedButton label="Add an option" icon={<PlusIcon size={16} color={colors.link} />} onPress={() => setAdding(true)} />
              </View>
            ) : null}
          </View>
        </Screen>
        {addSheet}
      </>
    );
  }

  return (
    <>
      <Screen
        footer={
          <>
            <Button
              label="Change my vote"
              kind="outline"
              onPress={() => {
                setMarks(null);
                setChanging(true);
                setRefused(null);
              }}
            />
            {each === 2 ? (
              <T size={12} color={colors.textMuted} center>
                {COUNTS}
              </T>
            ) : null}
          </>
        }>
        <TopBar title="Poll" backTo={`/group/${id}`} />
        {head(`${ruleWords(each)} · ${votedLine(view.votedCount, view.of)}`)}
        <Waiting view={view} nameOf={nameOf} onNudge={() => void nudge()} busy={nudging} said={nudged} />
        <ErrorNote message={refused ?? error} />
        <Standings view={view} group={group} unfolded={unfolded} onUnfold={() => setUnfolded(true)} onOpen={openIdea} />
      </Screen>
      {addSheet}
    </>
  );
}

/** Who the poll is waiting on, with the button that nudges them. Nothing once everyone has voted. */
function Waiting({ view, nameOf, onNudge, busy, said }: { view: PollView; nameOf: (uid: string | null) => string; onNudge: () => void; busy: boolean; said: string | null }) {
  const { colors } = useTheme();
  const line = waitingLine(view.waiting.map((m) => nameOf(m.user_id)));
  if (!line) return null;
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingLeft: 14, paddingRight: 12, borderRadius: 16, backgroundColor: colors.card }}>
        <ActionIcon name="poll" size={18} color={colors.textMuted} />
        <T size={14} weight="extra" style={{ flex: 1 }} lines={2}>
          {line}
        </T>
        <Button label="Nudge" kind="outline" small onPress={onNudge} busy={busy} style={{ height: 36, paddingHorizontal: 14 }} />
      </View>
      {said ? (
        <T size={13} color={colors.textMuted}>
          {said}
        </T>
      ) : null}
    </View>
  );
}

/** The options in order, the one ahead outlined, with the ones nobody picked folded away after the rest. */
function Standings({ view, group, unfolded, onUnfold, onOpen }: { view: PollView; group: GroupData; unfolded: boolean; onUnfold: () => void; onOpen: (idea: Idea) => void }) {
  const { shown, folded } = foldUnpicked(view.standing);
  const row = (standing: Standing) => {
    const idea = view.options.find((option) => option.id === standing.ideaId);
    if (!idea) return null;
    // Someone who leaves the group takes their vote with them, so everyone here is a member.
    const pickers: Picker[] = standing.pickers.flatMap((pick) => {
      const member = group.members.find((m) => m.user_id === pick.userId);
      return member ? [{ key: `${pick.userId}:${pick.place}`, name: member.name, color: member.color, photo: member.photo, place: pick.place }] : [];
    });
    return (
      <StandingRow
        key={idea.id}
        place={standing.place}
        picture={<OptionPicture picture={cardPicture(idea)} list={group.lists.find((l) => l.id === idea.list_id)} all={group.lists} size={40} round={12} />}
        name={idea.title}
        score={scoreParts(standing.score, view.each)}
        part={barPart(standing.score, view.ballots, view.each)}
        pickers={pickers}
        ahead={isAhead(standing)}
        each={view.each}
        onOpen={() => onOpen(idea)}
      />
    );
  };
  return (
    <View style={{ gap: 8 }}>
      {shown.map(row)}
      {folded.length > 0 && !unfolded ? <Button label={foldLabel(folded.length)} kind="ghost" small onPress={onUnfold} /> : null}
      {unfolded ? folded.map(row) : null}
    </View>
  );
}
