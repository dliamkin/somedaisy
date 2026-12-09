import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, View } from 'react-native';

import { ActionIcon } from '@/components/action-icons';
import { AddOptionSheet } from '@/components/add-option';
import { PlusIcon } from '@/components/daisy';
import { DashedButton, OptionPicture, StandingRow, VoteRow, type Picker } from '@/components/poll-bits';
import { ClosePollSheet } from '@/components/poll-close';
import { ClosedPoll } from '@/components/poll-closed';
import { DeletePollDialog, OptionMenuSheet, PollMenuSheet, RemoveOptionDialog, RenamePollSheet } from '@/components/poll-menu';
import { ReportSheet } from '@/components/report-sheet';
import { Button, CircleButton, ErrorNote, Loading, Screen, T, TopBar } from '@/components/ui';
import { blockAfterReport } from '@/lib/blocks';
import { fetchDone, fetchGroup, markChanged, type GroupData, type Idea } from '@/lib/data';
import { optionsOf as listOptions } from '@/lib/list-options';
import { gather, listenToGroup } from '@/lib/live';
import { cardPicture } from '@/lib/pictures';
import { addPollOptions, clearPollPicks, NO_POLLS, nudgePoll, reopenPoll, savePollPicks } from '@/lib/poll-data';
import {
  askedLine,
  barPart,
  closedLine,
  closedParts,
  foldLabel,
  foldUnpicked,
  isAhead,
  nudgedLine,
  optionAbout,
  pollMenu,
  scoreParts,
  undoMinutesLeft,
  viewPoll,
  waitingLine,
  type PollView,
} from '@/lib/poll-page';
import { COUNTS, marksAmong, marksLine, markOf, OPTIONS_MAX, ruleWords, sameMarks, tapHint, tapMark, votedLine, type Marks, type Standing } from '@/lib/polls';
import { canReport, type Reporting } from '@/lib/reports';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

// With more options than this, the marked rows may have scrolled away, so the picks are named over the button.
const NAME_PICKS_FROM = 5;

/**
 * A poll's own page. What it shows depends on the poll and on the person looking:
 *   - an open poll they have not voted in: every option, to tap a first choice and a second;
 *   - an open poll they have voted in: how it stands, who it is waiting on, and "Close the poll";
 *   - a closed poll: what the group picked, and the rest.
 * The "..." at the top has the rest of what can be done with the poll (src/components/poll-menu.tsx),
 * and opens straight away when the page is reached with `menu=1`, as it is from the "..." on a
 * poll's card.
 *
 * Every change is made by a database function (`src/lib/poll-data.ts`), and the page then loads
 * the group again, as it does when anyone else changes something.
 */
export default function PollPage() {
  const { colors } = useTheme();
  const { id, poll: pollId, menu: menuAsked } = useLocalSearchParams<{ id: string; poll?: string; menu?: string }>();
  const { userId } = useSession();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  // The group's finished ideas, read only when a closed poll has an option among them.
  const [done, setDone] = useState<Idea[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The marks being chosen. Null until a row is tapped: until then the saved vote is what shows.
  const [marks, setMarks] = useState<Marks | null>(null);
  // "Change my vote": someone who has voted is choosing again.
  const [changing, setChanging] = useState(false);
  const [saving, setSaving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  // Something that went well and is worth a line, such as an option that went back to its list.
  const [said, setSaid] = useState<string | null>(null);
  // The options nobody picked, unfolded.
  const [unfolded, setUnfolded] = useState(false);
  const [nudging, setNudging] = useState(false);
  const [nudged, setNudged] = useState<string | null>(null);
  // What is open over the page. One at a time.
  const [over, setOver] = useState<'menu' | 'add' | 'rename' | 'close' | 'delete' | null>(menuAsked === '1' ? 'menu' : null);
  // The option whose "..." is open, the one being taken out, and whatever is being reported.
  const [optionMenu, setOptionMenu] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [reporting, setReporting] = useState<Reporting | null>(null);
  const [undoing, setUndoing] = useState(false);
  // The time, for how long closing can still be undone. It moves on each time the page loads.
  const [now, setNow] = useState(() => new Date());
  const tell = useRef<() => void>(() => {});

  const load = useCallback(async () => {
    if (!id) return null;
    try {
      const g = await fetchGroup(id);
      // An option of a closed poll that the group has since done is not among its ideas any more.
      const here = new Set([...(g?.ideas ?? []), ...(g?.held ?? [])].map((idea) => idea.id));
      const missing = (g?.polls?.options ?? []).some((option) => option.poll_id === pollId && !here.has(option.idea_id));
      const did = missing ? await fetchDone(id).catch(() => []) : [];
      setGroup(g);
      setDone(did);
      setNow(new Date());
      setError(null);
      return g;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the poll.');
      setGroup((had) => had ?? null);
      return null;
    }
  }, [id, pollId]);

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
  const view = group && pollId ? viewPoll(group, pollId, userId, done) : null;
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
  // A name for a heading or a report, where "you" would not do. Null for someone who has left.
  const memberName = (uid: string | null) => group.members.find((m) => m.user_id === uid)?.name ?? null;
  const listOf = (idea: Idea) => group.lists.find((l) => l.id === idea.list_id) ?? null;
  const openIdea = (idea: Idea) => router.push(`/group/${group.id}/comments?idea=${idea.id}&from=poll` as never);

  // After something was saved: show it here, and tell whoever else has the group open.
  const saved = async () => {
    markChanged(group.id);
    await load();
    tell.current();
  };

  const voting = !view.closed && (!view.voted || changing);
  // An option that has left the poll since it was marked takes its mark with it.
  const chosen = marksAmong(marks ?? view.mine, ids);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setRefused(null);
    setSaid(null);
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

  const undo = async () => {
    if (undoing) return;
    setUndoing(true);
    setRefused(null);
    try {
      if (!(await reopenPoll(poll.id))) throw new Error('It is too late to undo that, so the poll stays closed.');
      await saved();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not undo that. Try again.');
      await load();
    }
    setUndoing(false);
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

  const menu = pollMenu(view, userId);
  const top = (
    <TopBar
      title="Poll"
      backTo={`/group/${id}`}
      right={
        <CircleButton label="More about this poll" onPress={() => setOver('menu')}>
          <ActionIcon name="more" size={22} color={colors.text} />
        </CircleButton>
      }
    />
  );
  const notes = (
    <>
      <ErrorNote message={refused ?? error} />
      {said ? (
        <T size={13} color={colors.textMuted}>
          {said}
        </T>
      ) : null}
    </>
  );

  const menuIdea = optionMenu ? (options.find((idea) => idea.id === optionMenu) ?? null) : null;
  const removingIdea = removing ? (options.find((idea) => idea.id === removing) ?? null) : null;
  // Whatever is open over the page, one thing at a time. Each is placed after the page, which it covers.
  const sheets = (
    <>
      {over === 'menu' ? (
        <PollMenuSheet
          question={poll.question}
          menu={menu}
          onRename={() => setOver('rename')}
          onAdd={() => setOver('add')}
          onClosePoll={() => setOver('close')}
          onDelete={() => setOver('delete')}
          onReport={() => {
            setOver(null);
            setReporting({ kind: 'poll', id: poll.id, words: poll.question, name: memberName(poll.started_by), by: poll.started_by });
          }}
          onClose={() => setOver(null)}
        />
      ) : null}
      {over === 'add' ? (
        <AddOptionSheet
          room={OPTIONS_MAX - options.length}
          onAdd={async (fresh) => {
            const fits = fresh.slice(0, Math.max(0, OPTIONS_MAX - options.length));
            if (fits.length === 0) return 0;
            await addPollOptions(poll.id, fits);
            await saved();
            return fits.length;
          }}
          onClose={() => setOver(null)}
        />
      ) : null}
      {over === 'rename' ? (
        <RenamePollSheet
          pollId={poll.id}
          question={poll.question}
          onSaved={async () => {
            await saved();
            setOver(null);
          }}
          onClose={() => setOver(null)}
        />
      ) : null}
      {over === 'close' ? (
        <ClosePollSheet
          view={view}
          group={group}
          nameOf={nameOf}
          onClosed={async () => {
            await saved();
            setOver(null);
            setChanging(false);
            setMarks(null);
            setSaid(null);
            setRefused(null);
          }}
          onClose={() => setOver(null)}
        />
      ) : null}
      {over === 'delete' ? (
        <DeletePollDialog
          view={view}
          listName={group.lists.find((l) => l.id === poll.list_id)?.name ?? null}
          onGone={() => {
            // The group's page reads everything afresh when it is next looked at, and tells the others.
            markChanged(group.id);
            tell.current();
            back();
          }}
          onClose={() => setOver(null)}
        />
      ) : null}
      {menuIdea ? (
        <OptionMenuSheet
          idea={menuIdea}
          canRemove={!view.closed}
          canReport={canReport(menuIdea.added_by, userId)}
          onOpen={() => {
            setOptionMenu(null);
            openIdea(menuIdea);
          }}
          onRemove={() => {
            setOptionMenu(null);
            setRemoving(menuIdea.id);
          }}
          onReport={() => {
            setOptionMenu(null);
            setReporting({ kind: 'idea', id: menuIdea.id, words: menuIdea.title, name: memberName(menuIdea.added_by), by: menuIdea.added_by });
          }}
          onClose={() => setOptionMenu(null)}
        />
      ) : null}
      {removingIdea ? (
        <RemoveOptionDialog
          pollId={poll.id}
          idea={removingIdea}
          made={view.made.has(removingIdea.id)}
          // Only someone who has voted can see who picked what.
          pickers={view.seesPicks ? new Set(view.standing.find((row) => row.ideaId === removingIdea.id)?.pickers.map((pick) => pick.userId) ?? []).size : null}
          onGone={async (line) => {
            await saved();
            setRemoving(null);
            setRefused(null);
            setSaid(line);
          }}
          onClose={() => setRemoving(null)}
        />
      ) : null}
      {reporting ? (
        <ReportSheet key={reporting.id} groupId={group.id} what={reporting} block={blockAfterReport(reporting, userId, group.blocked)} onBlocked={() => void load()} onClose={() => setReporting(null)} />
      ) : null}
    </>
  );

  if (view.closed) {
    const minutes = undoMinutesLeft(poll.closed_at, now);
    const { winner } = closedParts(view);
    // "Plan it", for a winner that can be given a date: its list gives dates and it has none yet.
    const plannable = winner && !view.finished.has(winner.id) && !winner.planned_for && listOptions(listOf(winner)).dates;
    return (
      <>
        <Screen>
          {top}
          {head(closedLine(poll.closed_by ? nameOf(poll.closed_by) : null, view.votedCount, view.of))}
          {notes}
          <ClosedPoll
            view={view}
            group={group}
            onOpen={openIdea}
            onPlan={plannable ? (idea) => router.push(`/group/${group.id}/plan?idea=${idea.id}` as never) : undefined}
            undo={minutes > 0 ? { minutes, busy: undoing, onUndo: () => void undo() } : null}
          />
        </Screen>
        {sheets}
      </>
    );
  }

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
          {top}
          {head(askedLine(poll.started_by ? nameOf(poll.started_by) : null, view.votedCount, view.of))}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.selected }}>
            <ActionIcon name="poll" size={18} color={colors.accentText} />
            <T size={14} weight="extra" style={{ flex: 1 }}>
              {tapHint(each)}
            </T>
          </View>
          {notes}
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
                onMore={() => setOptionMenu(idea.id)}
              />
            ))}
            {options.length < OPTIONS_MAX ? (
              <View style={{ flexDirection: 'row' }}>
                <DashedButton label="Add an option" icon={<PlusIcon size={16} color={colors.link} />} onPress={() => setOver('add')} />
              </View>
            ) : null}
          </View>
        </Screen>
        {sheets}
      </>
    );
  }

  // The two buttons share a row, so each is a little shorter and tighter than a button on its own.
  const PAIR = { flex: 1, height: 52, borderRadius: 26, paddingHorizontal: 10 };
  return (
    <>
      <Screen
        footer={
          <>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                label="Change my vote"
                kind="outline"
                small
                style={PAIR}
                onPress={() => {
                  setMarks(null);
                  setChanging(true);
                  setRefused(null);
                  setSaid(null);
                }}
              />
              <Button label="Close the poll" small style={PAIR} onPress={() => setOver('close')} />
            </View>
            {each === 2 ? (
              <T size={12} color={colors.textMuted} center>
                {COUNTS}
              </T>
            ) : null}
          </>
        }>
        {top}
        {head(`${ruleWords(each)} · ${votedLine(view.votedCount, view.of)}`)}
        <Waiting view={view} nameOf={nameOf} onNudge={() => void nudge()} busy={nudging} said={nudged} />
        {notes}
        <Standings view={view} group={group} unfolded={unfolded} onUnfold={() => setUnfolded(true)} onOpen={openIdea} onMore={(idea) => setOptionMenu(idea.id)} />
      </Screen>
      {sheets}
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
function Standings({
  view,
  group,
  unfolded,
  onUnfold,
  onOpen,
  onMore,
}: {
  view: PollView;
  group: GroupData;
  unfolded: boolean;
  onUnfold: () => void;
  onOpen: (idea: Idea) => void;
  onMore: (idea: Idea) => void;
}) {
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
        onMore={() => onMore(idea)}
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
