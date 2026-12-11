import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, View } from 'react-native';

import { ActionIcon } from '@/components/action-icons';
import { AvatarStack } from '@/components/avatar-stack';
import { DidItCard } from '@/components/did-it-card';
import { CoverPage } from '@/components/cover-page';
import { Daisy } from '@/components/daisy';
import { Dialog } from '@/components/dialog';
import { GroupFoot } from '@/components/group-foot';
import { HelpPickSheet } from '@/components/help-pick';
import { IdeaCard } from '@/components/idea-card';
import { IdeaRow, ROW_GAP } from '@/components/idea-row';
import { IDEAS_REACH, IdeasHeading } from '@/components/ideas-heading';
import { EveryonesIn, NewTitle, RANK_REACH, RankLine, YouDidIt } from '@/components/together';
import { SlideIn } from '@/components/celebrate';
import { MutedNote } from '@/components/list-mute';
import { ListStrip } from '@/components/list-strip';
import { Shortcuts } from '@/components/shortcuts';
import { ListIcon } from '@/components/list-tile';
import { PeopleButton, PeopleCard, usePeopleCard } from '@/components/people-card';
import { RemovePlanDialog } from '@/components/remove-plan';
import { ReportSheet } from '@/components/report-sheet';
import { Sheet, SheetRow } from '@/components/sheet';
import { Button, Card, ErrorNote, GUTTER, Loading, Screen, SHOW_AT_ONCE, ShowMore, T } from '@/components/ui';
import { UpNext } from '@/components/up-next';
import { everyoneIn, fetchGroup, LIST_HAS_OPTIONS, LIST_HAS_POLL, markDone, newlyAllIn, onLateChange, removeList, setIdeaChecked, setListMuted, setReaction, takeChanged, takeListToOpen, type GroupData, type Idea } from '@/lib/data';
import { boardSummary } from '@/lib/board';
import { doneLast, progressLine, withCheck } from '@/lib/checklist';
import { useCoverPhotos } from '@/lib/cover-addresses';
import { startDive } from '@/lib/daisy-dive';
import { coverOf } from '@/lib/covers';
import { askSummary } from '@/lib/free-days';
import { dayIdeaLine, helpButton, helpWays, ideasForADay, opensSheet } from '@/lib/help-pick';
import { openLink } from '@/lib/links';
import { plannedIdeas } from '@/lib/plans';
import { newPollPage, openPollViews } from '@/lib/poll-page';
import { openPolls, pollWonBy } from '@/lib/polls';
import { blockAfterReport } from '@/lib/blocks';
import { canReport, type Reporting } from '@/lib/reports';
import { isChecklist, isToDo, optionsOf } from '@/lib/list-options';
import { hasPlaces } from '@/lib/map-pins';
import { useIdeaView } from '@/lib/idea-view-state';
import { followed, MUTE_ABOUT, mutedIds, mutedLine, withMute } from '@/lib/list-mutes';
import { gather, listenToGroup } from '@/lib/live';
import { lookFor } from '@/lib/looks';
import { levelFor, levelUp, TITLES, type Completion, type Level } from '@/lib/points';
import { FIND_MAX, findIdeas, findWords, foundLine, SEARCH_FROM } from '@/lib/search';
import { shortcutsFor } from '@/lib/shortcuts';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';
import { findingLine, upNext, type UpNextCard } from '@/lib/up-next';
import { fetchAgainPrompts, fetchFreshCompletion, setDoAgain, undoDone, type AgainPrompt } from '@/lib/together';

export default function GroupScreen() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useSession();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [listId, setListId] = useState<string | null>(null);
  const [pickerFor, setPickerFor] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);
  const [slideFrom, setSlideFrom] = useState<1 | -1>(1);
  const [celebrate, setCelebrate] = useState<Idea | null>(null);
  // Which "mark as done" is asking to be sure: a plan's id for its card on its sheet, or "card:"
  // and the id for the same idea's card among what a search found, so only the one that was
  // tapped changes.
  const [confirmDone, setConfirmDone] = useState<string | null>(null);
  // The plan whose small card under "Up next" was tapped: its whole card shows on a sheet.
  const [planSheet, setPlanSheet] = useState<string | null>(null);
  // Big cards or small rows, as this person chose on this device. With small rows, the idea whose
  // row was tapped: its whole card shows on a sheet, as a plan's does.
  const { view, ready: viewKnown, choose: chooseView } = useIdeaView();
  const [ideaSheet, setIdeaSheet] = useState<string | null>(null);
  // Whether "Help us pick" was tapped, at the foot of the page: its sheet of ways to decide is open.
  const [helping, setHelping] = useState(false);
  // The plan whose "Delete" was tapped, in its menu, while the app asks which is meant: its date, or the idea itself.
  const [removingPlan, setRemovingPlan] = useState<string | null>(null);
  // The idea whose "..." was tapped: its menu shows on a sheet.
  const [menuFor, setMenuFor] = useState<string | null>(null);
  // The idea being reported to the people who run SomeDaisy, from its menu.
  const [reportFor, setReportFor] = useState<string | null>(null);
  // The list of who is in the group, opened from the circles on the cover.
  const { people, page, circles } = usePeopleCard();
  // The list whose menu is open, the list being asked about before it is removed, and why it could not be.
  const [listMenu, setListMenu] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  const [removeBusy, setRemoveBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  // What is typed in the search box, and how many ideas are on show before "Show more" is needed.
  const [find, setFind] = useState('');
  const [most, setMost] = useState(SHOW_AT_ONCE);
  // The "you did it" screen for the person who tapped "We did it", with their do-again answer.
  const [didIt, setDidIt] = useState<{ completion: Completion; total: number; reached: Level | null; again: boolean | null } | null>(null);
  // A new title the group reached while this person was looking, thanks to someone else.
  const [newTitle, setNewTitle] = useState<Level | null>(null);
  // Things the group did lately that this person has not said they would do again or not.
  const [prompts, setPrompts] = useState<AgainPrompt[]>([]);
  // The "would you do it again?" questions put off on this visit. They are asked again the next time the page is opened.
  const [later, setLater] = useState<string[]>([]);
  const pointsRef = useRef<number | null>(null);
  // True while a "mark as done" is being saved, so a second tap does nothing.
  const finishingRef = useRef(false);
  // The ideas on a checklist whose mark is being saved right now, for the same reason.
  const tickingRef = useRef(new Set<string>());
  // And the lists being muted or unmuted right now.
  const mutingRef = useRef(new Set<string>());
  // Who is signed in, for `load` to read without being rebuilt when it becomes known. Rebuilding
  // `load` would restart the live-updates channel below, and a channel restarted at once can go quiet.
  const userRef = useRef(userId);
  useEffect(() => {
    userRef.current = userId;
  }, [userId]);
  const [now, setNow] = useState(() => new Date());
  const notifyRef = useRef<() => void>(() => {});
  // The ideas still waiting on someone at the last load, to notice when one of them gets everyone in.
  const allInRef = useRef<Set<string> | null>(null);

  const load = useCallback(async () => {
    if (!id) return null;
    try {
      const g = await fetchGroup(id);
      if (g) {
        // Whoever gives the last thumbs up, every member with the group open sees the celebration.
        // Nothing is celebrated on the first load, and nothing for an idea that arrives already
        // agreed on (one brought back to be done again): those got there before this visit.
        // Only for things to go and do. A thumbs up from everyone on a list that is just for keeping
        // things, such as names for a band, is not a plan coming together. Nor is one on a list this
        // person has muted, which is not theirs to celebrate.
        const before = allInRef.current;
        const quiet = mutedIds(g.mutedLists);
        const next = newlyAllIn({ ...g, ideas: g.ideas.filter((i) => !quiet.has(i.list_id) && isToDo(g.lists.find((l) => l.id === i.list_id), i.planned_for)) }, before);
        allInRef.current = new Set(g.ideas.filter((i) => !everyoneIn(i.id, g.members, g.reactions)).map((i) => i.id));
        if (before && next) setCelebrate(next);
        // The same for points: notice when they carry the group past a new title.
        if (g.points !== null) {
          const had = pointsRef.current;
          pointsRef.current = g.points;
          const reached = had === null ? null : levelUp(had, g.points);
          if (reached) setNewTitle(reached);
        }
        const me = userRef.current;
        if (me) void fetchAgainPrompts(id, me).then(setPrompts, () => {});
      }
      setGroup(g);
      setNow(new Date());
      setError(null);
      return g;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the group.');
      return null;
    }
  }, [id]);

  // Live updates: a "something changed" signal arrives on the group's channel, and the group is
  // loaded again. The database sends one with every change (update 016), whoever made it, and
  // only people in the group can listen (update 045, see `src/lib/live.ts`).
  // Signals that arrive together are answered with one load.
  useEffect(() => {
    if (!supabase || !id) return;
    const reload = gather(() => void load());
    // The channel is shared with the garden, which opens on top of this page (see `listenToGroup`).
    const live = listenToGroup(supabase, id, reload.ask);
    notifyRef.current = live.tell;
    return () => {
      notifyRef.current = () => {};
      reload.cancel();
      live.stop();
    };
  }, [id, load]);

  // A change that lands just after its screen closed, such as a preview picture being found:
  // show it straight away and tell the other members.
  useEffect(() => {
    if (!id) return;
    return onLateChange(id, () => {
      void load().then(() => notifyRef.current());
    });
  }, [id, load]);

  // Reload when the screen comes back into view, and every 20 seconds as a safety net.
  useFocusEffect(
    useCallback(() => {
      // The page of every list, or the page that makes one, may have left word of which list to show.
      const open = id ? takeListToOpen(id) : null;
      if (open && 'id' in open) {
        setSlideFrom(1);
        setListId(open.id);
      }
      void load().then((g) => {
        if (id && takeChanged(id)) notifyRef.current();
        if (open && 'name' in open) {
          // A list that was just made is known by its name. The last of that name, should there be two.
          const made = [...(g?.lists ?? [])].reverse().find((l) => l.name === open.name);
          if (made) {
            setSlideFrom(1);
            setListId(made.id);
          }
        }
      });
      const timer = setInterval(() => void load(), 20000);
      // The countdown on a plan moves on once a minute, whether or not a load gets through.
      const tick = setInterval(() => setNow(new Date()), 60000);
      // And when the person comes back to the app, or to this browser tab, from somewhere else.
      // A phone stops listening while the app is in the background, so anything that changed
      // in the meantime was missed.
      const back = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => {
        clearInterval(timer);
        clearInterval(tick);
        back.remove();
      };
    }, [id, load]),
  );

  // No list picked means "Newest": every list's ideas together, most recent first.
  const activeList = useMemo(() => {
    if (!group || !listId) return null;
    return group.lists.find((l) => l.id === listId) ?? null;
  }, [group, listId]);

  // Where the cover's photo loads from, when the group has one.
  const photoOf = useCoverPhotos(group ? [coverOf(group)] : []);

  // A phone takes a moment to say which of big cards and small rows was chosen. The page waits for
  // it, so it does not draw one and then turn into the other.
  if ((group === undefined && !error) || !viewKnown) return <Loading />;
  if (group === undefined) {
    // The group may well exist: it just could not be fetched, for example with no connection.
    return (
      <Screen
        footer={
          <>
            <Button label="Try again" onPress={() => void load()} />
            <Button label="Back to groups" kind="ghost" small onPress={() => router.replace('/')} />
          </>
        }>
        <T size={26} weight="black">
          Could not load this group
        </T>
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          Check your connection, then try again.
        </T>
      </Screen>
    );
  }
  if (!group || !userId) {
    return (
      <Screen footer={<Button label="Back to groups" kind="soft" onPress={() => router.replace('/')} />}>
        <T size={26} weight="black">
          Group not found
        </T>
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          You may need an invite link to see this group.
        </T>
      </Screen>
    );
  }

  const react = async (idea: Idea, emoji: string) => {
    const mine = group.reactions.some((r) => r.idea_id === idea.id && r.user_id === userId && r.emoji === emoji);
    setPickerFor(null);
    try {
      await setReaction(group.id, idea.id, userId, emoji, !mine);
      // Loading notices when this was the thumbs up that got everyone in.
      await load();
      notifyRef.current();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your reaction.');
    }
  };

  // Mark an idea on a checklist as done, or take the mark off. The card answers at once, moving
  // under what is still to do or back up, and the mark is saved behind that.
  const tick = async (idea: Idea, done: boolean) => {
    if (tickingRef.current.has(idea.id)) return;
    tickingRef.current.add(idea.id);
    setError(null);
    setGroup((current) => (current ? { ...current, ideas: current.ideas.map((i) => (i.id === idea.id ? withCheck(i, done, userId, new Date()) : i)) } : current));
    try {
      await setIdeaChecked(idea.id, done);
      await load();
      notifyRef.current();
    } catch (e) {
      // Back to what the database has, and then why it could not be saved.
      await load();
      setError(e instanceof Error ? e.message : done ? 'Could not mark it as done.' : 'Could not undo that.');
    } finally {
      tickingRef.current.delete(idea.id);
    }
  };

  // Mute a list for this person, or unmute it (see `src/lib/list-mutes.ts`). The page answers at
  // once and the choice is saved behind that. Nobody else is told: nothing changes for them.
  const muteList = async (listId: string, on: boolean) => {
    if (mutingRef.current.has(listId)) return;
    mutingRef.current.add(listId);
    setError(null);
    setGroup((current) => (current && current.mutedLists ? { ...current, mutedLists: withMute(current.mutedLists, listId, on) } : current));
    try {
      await setListMuted(listId, on);
      await load();
    } catch (e) {
      // Back to what the database has, and then why it could not be saved.
      await load();
      setError(e instanceof Error ? e.message : on ? 'Could not mute the list.' : 'Could not unmute the list.');
    } finally {
      mutingRef.current.delete(listId);
    }
  };

  const finish = async (idea: Idea) => {
    // The confirmation stays as it is while this is saved: the card goes when the idea is done,
    // and the "You did it" screen takes over. Turning the buttons back first would only flicker.
    if (finishingRef.current) return;
    finishingRef.current = true;
    const before = group.points;
    try {
      await markDone(idea.id);
      // The database has just worked out what this earned. Nothing comes back when points are
      // not set up yet, and then the idea is simply done, as before.
      const completion = await fetchFreshCompletion(idea.id).catch(() => null);
      const fresh = await load();
      notifyRef.current();
      if (completion) {
        const total = fresh?.points ?? (before ?? 0) + completion.points;
        setDidIt({ completion, total, reached: before === null ? null : levelUp(before, total), again: null });
      }
      setConfirmDone(null);
    } catch (e) {
      // It was not marked as done, so the buttons go back to how they were.
      setConfirmDone(null);
      setError(e instanceof Error ? e.message : 'Could not mark it as done.');
    } finally {
      finishingRef.current = false;
    }
  };

  // "We did it" was tapped by mistake: the idea goes back on its list and its points and stamp go.
  const undoDidIt = async () => {
    const ideaId = didIt?.completion.idea_id;
    if (!ideaId || undoing) return;
    setUndoing(true);
    try {
      const undone = await undoDone(ideaId);
      setDidIt(null);
      setNewTitle(null);
      if (!undone) setError('It is too late to undo that one, so it stays done.');
      await load();
      notifyRef.current();
    } catch (e) {
      setDidIt(null);
      setError(e instanceof Error ? e.message : 'Could not undo that.');
    } finally {
      setUndoing(false);
    }
  };

  // Save this person's answer to "would you do it again?" and let the others know.
  const answerAgain = async (ideaId: string, again: boolean) => {
    try {
      await setDoAgain(group.id, ideaId, userId, again);
      setPrompts((current) => current.filter((p) => p.id !== ideaId));
      notifyRef.current();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your answer.');
    }
  };
  // One question at a time, and not the one already being asked on the "you did it" screen, nor one put off for now.
  const prompt = prompts.find((p) => p.id !== didIt?.completion.idea_id && !later.includes(p.id)) ?? null;
  const promptPlace = prompt ? group.lists.findIndex((l) => l.id === prompt.list_id) : -1;
  const promptList = promptPlace === -1 ? null : group.lists[promptPlace];

  // Which side the ideas slide in from: the right when moving to a tab further along, else the left.
  const pickList = (next: string | null) => {
    const placeOf = (listKey: string | null) => (listKey ? group.lists.findIndex((l) => l.id === listKey) + 1 : 0);
    setSlideFrom(placeOf(next) >= placeOf(activeList?.id ?? null) ? 1 : -1);
    setListId(next);
    // A different list starts from its top.
    setMost(SHOW_AT_ONCE);
  };
  // So does a different search.
  const search = (typed: string) => {
    setFind(typed);
    setMost(SHOW_AT_ONCE);
  };

  const openPlan = (idea: Idea) => router.push(`/group/${group.id}/plan?idea=${idea.id}` as never);
  // The calendar where everyone marks the days they are free for an idea.
  const openWhen = (idea: Idea) => router.push(`/group/${group.id}/when?idea=${idea.id}` as never);
  // The board where everyone adds something for each day of a plan that lasts several.
  const openBoard = (idea: Idea, add: boolean) => router.push(`/group/${group.id}/board?idea=${idea.id}${add ? '&add=1' : ''}` as never);
  const memberIds = group.members.map((m) => m.user_id);
  const openComments = (idea: Idea) => router.push(`/group/${group.id}/comments?idea=${idea.id}` as never);
  // The same page, with the box for a comment ready to type in.
  const writeComment = (idea: Idea) => router.push(`/group/${group.id}/comments?idea=${idea.id}&write=1` as never);
  const openEdit = (idea: Idea) => router.push(`/group/${group.id}/edit?idea=${idea.id}` as never);
  // A list is made on a page of its own, so its form is never mixed up with the ideas under it.
  const openNewList = () => router.push(`/group/${group.id}/new-list` as never);

  const openEditList = (list: string) => router.push(`/group/${group.id}/edit-list?list=${list}` as never);
  // Remove a list that has nothing on it. If it was the one on show, the page goes back to "Newest".
  const removeTheList = async (list: string) => {
    if (removeBusy) return;
    setRemoveBusy(true);
    setRefused(null);
    try {
      await removeList(list);
      if (activeList?.id === list) pickList(null);
      setRemoving(null);
      await load();
      notifyRef.current();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not remove the list.');
    } finally {
      setRemoveBusy(false);
    }
  };

  // The lists this person has muted. Their ideas stay out of "Newest" and "Up next" for them,
  // except while one of those lists is the one they have opened: opening it is asking to see it.
  // Lists can only be muted once the database has update 038.
  const muted = mutedIds(group.mutedLists);
  const canMute = group.mutedLists !== null;
  const mine = followed(group.ideas, muted, activeList?.id ?? null);
  const plans = plannedIdeas(mine);
  const newestFirst = [...mine].sort((a, b) => b.created_at.localeCompare(a.created_at));
  // What is marked as done on a checklist goes under everything still to do. A checklist on its own
  // also turns round, so whatever has waited longest is at its top. "Newest" stays newest first.
  const ticks = Boolean(activeList && isChecklist(activeList));
  const onList = doneLast(activeList ? newestFirst.filter((i) => i.list_id === activeList.id) : newestFirst, ticks);
  // An idea with a date is shown once, under "Up next" at the top, whichever list is picked. It is
  // not also among the ideas under it. Its list's tab still counts it.
  const undated = onList.filter((i) => !i.planned_for);
  const dated = onList.length - undated.length;
  // Search looks where the person is looking: in the list that is picked, or in every list on
  // "Newest". In a list, it also counts what the other lists hold, so nothing seems to be missing.
  // It finds an idea with a date as well, since by then "Up next" may be off the top of the screen.
  const searching = findWords(find).length > 0;
  const ideas = searching ? findIdeas(find, onList, group.lists) : undated;
  const elsewhere = searching && activeList ? findIdeas(find, newestFirst, group.lists).length - ideas.length : 0;
  // On "Newest": what is being left out because its list is muted, and how much of that a search would have found.
  const leftOut = activeList ? null : mutedLine(group.lists, group.ideas, muted);
  const mutedFound = searching && !activeList ? findIdeas(find, group.ideas.filter((i) => muted.has(i.list_id)), group.lists).length : 0;
  // The ideas an open poll holds are in the poll and not here. A search says how many of them it would have found.
  const pollsOpen = new Set(openPolls(group.polls?.polls ?? []).map((p) => p.id));
  const inPolls = group.held.filter((i) => i.poll_id && pollsOpen.has(i.poll_id) && (!activeList || i.list_id === activeList.id));
  const pollFound = searching ? findIdeas(find, inPolls, group.lists).length : 0;
  // A long list shows its first few. "Show more" brings the next few.
  const shown = ideas.slice(0, most);
  // With small rows: the idea whose sheet is open. The sheet goes when its row does: the idea given
  // a date, which moves it up to "Up next", or removed, or the page turned back to big cards. So
  // does the note of it, or the sheet would open by itself if the idea came back.
  const sheetIdea = view === 'rows' ? (ideas.find((idea) => idea.id === ideaSheet) ?? null) : null;
  if (ideaSheet && !sheetIdea) {
    setIdeaSheet(null);
    if (pickerFor === ideaSheet) setPickerFor(null);
  }
  const closeIdeaSheet = () => {
    // A "We did it!" left unanswered, or the grid of emoji left open, is not waiting there the next time.
    if (ideaSheet && confirmDone === `card:${ideaSheet}`) setConfirmDone(null);
    if (pickerFor === ideaSheet) setPickerFor(null);
    setIdeaSheet(null);
  };
  // Whether the ideas on a list can be given a date. A list such as "Song titles" may say no.
  const canDate = (idea: Idea) => optionsOf(group.lists.find((l) => l.id === idea.list_id)).dates;

  const cover = coverOf(group);
  // One petal for each rank the group has reached. Without points, the whole daisy.
  const petals = group.points !== null ? levelFor(group.points).index + 1 : TITLES.length;
  // How many ideas each list holds, for its tab.
  const counts: Record<string, number> = {};
  for (const idea of group.ideas) counts[idea.list_id] = (counts[idea.list_id] ?? 0) + 1;
  const go = (page: string) => router.push(`/group/${group.id}/${page}` as never);
  // The group's open polls, newest first. Each is a small card under "Up next". The ones this
  // person has not voted in are counted on the Polls shortcut, which opens the page that has
  // every poll, open and closed.
  const pollViews = openPollViews(group, userId);
  const toVote = pollViews.filter((view) => !view.voted).length;
  // A poll started from "Help us pick". Its winner's list starts on the list that is showing.
  const newPoll = () => go(newPollPage({ listId: activeList?.id }));
  // Why the list being removed cannot be: a poll holds ideas on it, or an open poll puts its winner on it.
  const pollKeeps = (listId: string) =>
    group.held.some((i) => i.list_id === listId) ? LIST_HAS_OPTIONS : (group.polls?.polls ?? []).some((p) => !p.closed_at && p.list_id === listId) ? LIST_HAS_POLL : null;
  // The plan being deleted, and the idea whose "..." was tapped. Each goes when its idea does.
  const planGoing = plans.find((plan) => plan.id === removingPlan) ?? null;
  const menuIdea = group.ideas.find((idea) => idea.id === menuFor) ?? null;
  const reportIdea = group.ideas.find((idea) => idea.id === reportFor) ?? null;
  // What the report sheet is given: the idea, and who added it, so that it can offer to block them once the report is in.
  const reportAdder = reportIdea ? (group.members.find((m) => m.user_id === reportIdea.added_by) ?? null) : null;
  const reportWhat: Reporting | null = reportIdea ? { kind: 'idea', id: reportIdea.id, words: reportIdea.title, name: reportAdder?.name ?? null, by: reportAdder?.user_id ?? null } : null;
  // The same for a list: its menu, and the question before it is removed, go when the list does.
  const menuList = group.lists.find((l) => l.id === listMenu) ?? null;
  const removingList = group.lists.find((l) => l.id === removing) ?? null;
  const menuMuted = menuList ? muted.has(menuList.id) : false;

  // What an idea's card is given, wherever it is drawn: among the ideas, or for an idea with a date as
  // a plan on the sheet its small card under "Up next" opens (`comingUp`), where the same card has the
  // date and the buttons a plan needs. What the card saves (a vote, a tick, "done") is given beside
  // this, where the card is drawn.
  const cardProps = (idea: Idea, comingUp: boolean) => {
    const place = group.lists.findIndex((l) => l.id === idea.list_id);
    const ideaList = place === -1 ? null : group.lists[place];
    const latest = group.latestComments[idea.id] ?? [];
    const board = boardSummary(idea, group.checkIns, memberIds, userId, now);
    const winner = idea.winner ? (idea.winner === userId ? 'you' : (group.members.find((m) => m.user_id === idea.winner)?.name ?? null)) : null;
    const asking = comingUp ? idea.id : `card:${idea.id}`;
    const wonPoll = idea.group_pick_at ? pollWonBy(group.polls?.polls ?? [], idea.id) : null;
    return {
      idea,
      comingUp,
      listName: ideaList?.name ?? null,
      look: lookFor(ideaList, Math.max(0, place)),
      members: group.members,
      reactions: group.reactions.filter((r) => r.idea_id === idea.id),
      userId,
      now,
      // Something to go and do is answered with "I'm in" and can be planned. Something that is only
      // kept on a list, such as a name for a band, gets a thumbs up or down.
      toDo: isToDo(ideaList, idea.planned_for),
      canDate: canDate(idea),
      checkable: isChecklist(ideaList),
      allIn: everyoneIn(idea.id, group.members, group.reactions),
      comments: group.commentCounts[idea.id] ?? 0,
      latest: latest[latest.length - 1] ?? null,
      pickerOpen: pickerFor === idea.id,
      confirming: confirmDone === asking,
      ask: askSummary(group.asks, group.freeDays, idea.id, group.members, userId),
      onWhen: () => openWhen(idea),
      board: board ? { ...board, winner } : null,
      onBoard: () => openBoard(idea, Boolean(board?.todo)),
      onPickEmoji: () => setPickerFor(pickerFor === idea.id ? null : idea.id),
      onPlan: () => openPlan(idea),
      onComments: () => openComments(idea),
      onAddComment: () => writeComment(idea),
      onMore: () => setMenuFor(idea.id),
      onOpenLink: () => idea.link && openLink(idea.link),
      onAskDone: () => setConfirmDone(asking),
      onNotYet: () => setConfirmDone(null),
      // The line that says where an idea is opens the map on it.
      onMap: () => go(`map?idea=${idea.id}`),
      // The winner of a poll says so, and its label opens the poll it won, while that poll is still there.
      groupPick: Boolean(idea.group_pick_at),
      onGroupPick: wonPoll ? () => go(`poll?poll=${wonPoll.id}`) : undefined,
    };
  };

  // What an idea's small row is drawn from: the part of its card that a row has room for.
  const rowProps = (idea: Idea) => {
    const { listName, look, members, reactions, toDo, checkable, comments } = cardProps(idea, false);
    return {
      idea,
      listName,
      look,
      members,
      reactions,
      userId,
      toDo,
      checkable,
      comments,
      onOpen: () => setIdeaSheet(idea.id),
      onReact: (emoji: string) => void react(idea, emoji),
      onCheck: (done: boolean) => void tick(idea, done),
    };
  };

  // "Up next": a small card for each plan, for each idea without a date that the group is
  // finding a day for, and for each open poll. What the cards say and their order is `upNext`.
  // A daily challenge is its plan's card.
  const upNextCards = upNext(
    {
      plans: plans.map((plan) => ({ id: plan.id, title: plan.title, planned_for: plan.planned_for, planned_until: plan.planned_until, board: boardSummary(plan, group.checkIns, memberIds, userId, now) })),
      asks: newestFirst
        .filter((idea) => !idea.planned_for)
        .flatMap((idea) => {
          const ask = askSummary(group.asks, group.freeDays, idea.id, group.members, userId);
          return ask ? [{ id: idea.id, title: idea.title, ...ask }] : [];
        }),
      polls: pollViews.map((view) => ({ id: view.poll.id, question: view.poll.question, created_at: view.poll.created_at, voted: view.voted, votedCount: view.votedCount, of: view.of })),
    },
    now,
  );
  // "Help us pick", at the foot of the page: the ways this group can decide (`helpWays`), and the
  // ideas a day could be found for, the ones the group is already asking about first. With
  // "Surprise us" as the only way, the button keeps its old name and opens "Pick for us" itself.
  const dayIdeas = ideasForADay(newestFirst, group.lists, new Set((group.asks ?? []).map((ask) => ask.idea_id)));
  const ways = helpWays({ polls: group.polls !== null, days: group.asks !== null, people: group.members.length, toDate: dayIdeas.length });
  // The plan whose sheet is open. The sheet goes when its plan does: marked as done, its date taken
  // off, the idea deleted. So does the note of it, or the sheet would open by itself if the idea
  // were given a date again.
  const sheetPlan = plans.find((plan) => plan.id === planSheet) ?? null;
  if (planSheet && !sheetPlan) {
    setPlanSheet(null);
    if (confirmDone === planSheet) setConfirmDone(null);
  }
  const closePlanSheet = () => {
    // A "We did it!" left unanswered, or the grid of emoji left open, is not waiting there the next time.
    if (confirmDone === planSheet) setConfirmDone(null);
    if (pickerFor === planSheet) setPickerFor(null);
    setPlanSheet(null);
  };
  // A tap on a small card opens what it is about: a plan's whole card on a sheet, the page where
  // everyone marks the days they are free, a poll.
  const openUpNext = (card: UpNextCard) => {
    if (card.kind === 'poll') return go(`poll?poll=${card.id}`);
    const idea = group.ideas.find((i) => i.id === card.id);
    if (!idea) return;
    if (card.kind === 'ask') return openWhen(idea);
    setPlanSheet(idea.id);
  };
  // A tap on its button does the one thing the card is waiting on this person for. "We did it!"
  // opens the plan's sheet with the question already asked, so the answer is one more tap and
  // "Not yet" is beside it, as on the plan's card.
  const actUpNext = (card: UpNextCard) => {
    if (card.kind === 'poll') return go(`poll?poll=${card.id}`);
    const idea = group.ideas.find((i) => i.id === card.id);
    if (!idea) return;
    if (card.action === 'days') return openWhen(idea);
    if (card.action === 'board') return openBoard(idea, true);
    setConfirmDone(idea.id);
    setPlanSheet(idea.id);
  };

  return (
    <View ref={page} style={{ flex: 1 }}>
      <CoverPage
        cover={cover}
        name={group.name}
        earned={petals}
        photo={photoOf(cover)}
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/'))}
        actions={[
          { label: 'Invite people', icon: (color) => <ActionIcon name="invite" color={color} />, onPress: () => go('invite') },
          { label: 'Group settings', icon: (color) => <ListIcon name="sliders" size={22} color={color} />, onPress: () => go('settings') },
        ]}
        under={(ink, shade) => (
          // The circles and the count are one button: it opens the list of who is in the group.
          <PeopleButton people={people} at={circles} count={group.members.length}>
            <AvatarStack members={group.members} size={30} most={4} ring={colors.white} ink={ink} />
            <T size={14} weight="extra" color={ink} style={shade}>
              {group.members.length === 1 ? "It's just you" : `${group.members.length} people`}
            </T>
          </PeopleButton>
        )}
        // The daisy leads to the garden, once there is something that could grow in it, as the Garden
        // shortcut under the cover does: it turns, and the screen dives into its middle and comes out
        // in the garden. With less motion asked for, it simply opens the garden.
        onDaisy={group.ideas.length > 0 ? (from) => (from ? startDive(from, petals, `/group/${group.id}/garden`) : go('garden')) : undefined}
        footer={
          group.lists.length > 0 ? (
            // "Help us pick" is there as soon as there is a list: it is also the way to a group's first poll.
            <GroupFoot pick={helpButton(ways)} onPick={() => (opensSheet(ways) ? setHelping(true) : go('pick'))} onAdd={() => go(`add${activeList ? `?list=${activeList.id}` : ''}`)} />
          ) : null
        }>
        {/* A group of one has nobody to plan with. Until someone joins, the way to invite them stays in
            plain sight here, for anyone who skipped past it when the group was made. */}
        {group.members.length === 1 ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T size={16} weight="black">
                It is just you in here
              </T>
              <T size={13} color={colors.textMuted}>
                Send your people the invite link so they can join in.
              </T>
            </View>
            <Button label="Invite" small onPress={() => go('invite')} />
          </Card>
        ) : null}
        {/* The group's rank on one line, which opens its stamps, and under it the shortcuts: one chip for
            each other page of the group. They are at the top so nobody has to scroll past every idea to
            reach them, and they scroll away with the page. Both have tap targets taller than what
            is drawn, and the row of chips reaches both edges of the screen. This box is bigger than
            what it holds by those amounts and takes the room back, so that no tap target hangs out
            of the box it is in, where Android would not feel it. */}
        <View style={{ gap: 12, marginVertical: -RANK_REACH, paddingVertical: RANK_REACH, marginHorizontal: -GUTTER, paddingHorizontal: GUTTER }}>
          <RankLine points={group.points} onPress={() => go('stamps')} />
          {/* A shortcut's key is the name of the page it opens. */}
          <Shortcuts items={shortcutsFor({ ideas: group.ideas.length > 0, places: hasPlaces(group.ideas), polls: group.polls !== null, toVote })} onOpen={go} />
        </View>
        <ErrorNote message={error} />

        {/* What is up next, under its heading: a small card for each plan, each idea the group is
            finding a day for and each open poll, with what needs this person first. A plan is here
            and not among the ideas further down, and a tap on its small card opens its whole card
            on a sheet. A poll's small card opens the poll. More than one go in a row that slides
            sideways. With none there is nothing here, not even the heading. Every poll, open and
            closed, is on the Polls page, behind its shortcut above. */}
        <UpNext cards={upNextCards} onOpen={openUpNext} onAct={actUpNext} />

        {/* Something the group did that this person has not said whether they would do again. It comes
            after what is up next, which is the more pressing, and can be put off until the next visit. */}
        {prompt && !didIt ? (
          <DidItCard
            prompt={prompt}
            listName={promptList?.name ?? null}
            look={lookFor(promptList, Math.max(0, promptPlace))}
            now={now}
            onAnswer={(again) => void answerAgain(prompt.id, again)}
            onLater={() => setLater((ids) => [...ids, prompt.id])}
          />
        ) : null}

        {/* The ideas start the way the plans do, under a heading. At its right is search, once there are
            enough ideas to lose one among them. Under it, the tabs that pick a list, with the button for
            the page of every list at their start. The numbers place the heading's words 24 under
            what is above them, the tabs 14 under the words and the first idea 16 under the tabs, given
            the page's own 18 between things and how far the heading's tap targets reach past its words. */}
        {group.lists.length > 0 ? (
          <View style={{ marginTop: 24 - IDEAS_REACH - 18, gap: 14 - IDEAS_REACH, marginBottom: 16 - 18 }}>
            <IdeasHeading
              find={find}
              onFind={group.ideas.length >= SEARCH_FROM || find ? search : undefined}
              searchLabel={activeList ? `Search ${activeList.name}` : 'Search ideas'}
              maxLength={FIND_MAX}
              // The switch between big cards and small rows, once there is an idea to show either way.
              view={group.ideas.length > 0 ? view : undefined}
              onView={chooseView}
            />
            <ListStrip
              lists={group.lists}
              counts={counts}
              total={followed(group.ideas, muted).length}
              activeId={activeList?.id ?? null}
              muted={muted}
              onPick={pickList}
              onNew={openNewList}
              onMenu={setListMenu}
              listsLabel={group.lists.length === 1 ? 'All lists, and new list' : `All ${group.lists.length} lists, and new list`}
              onLists={() => go(`lists${activeList ? `?list=${activeList.id}` : ''}`)}
            />
          </View>
        ) : null}

        {group.lists.length === 0 ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', padding: 18 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T size={18} weight="extra">
                Add your first list
              </T>
              <T weight="medium" color={colors.textMuted}>
                Lists are categories like Movies or Places.
              </T>
            </View>
            <Button label="Add a list" small onPress={openNewList} />
          </Card>
        ) : null}

        {/* The ideas slide in afresh each time a different list is picked, from the side that list's tab is on. */}
        <SlideIn key={activeList?.id ?? 'newest'} from={slideFrom} style={{ gap: 14 }}>
          {/* A muted list that has been opened says so first, with the way to unmute it. */}
          {activeList && muted.has(activeList.id) ? <MutedNote name={activeList.name} onUnmute={() => void muteList(activeList.id, false)} /> : null}
          {searching && ideas.length > 0 ? (
            <T size={13} weight="extra" color={colors.textMuted}>
              {foundLine(ideas.length)}
              {activeList ? ` in ${activeList.name}` : ''}
            </T>
          ) : null}
          {/* A checklist says how far along it is, over its ideas. */}
          {ticks && !searching && ideas.length > 0 ? (
            <T size={13} weight="extra" color={colors.textMuted}>
              {progressLine(ideas)}
            </T>
          ) : null}
          {searching && ideas.length === 0 ? (
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 24 }}>
              <T size={20} weight="black" center>
                Nothing found
              </T>
              <T weight="medium" color={colors.textMuted} center>
                {activeList ? `No idea in ${activeList.name} matches "${find.trim()}".` : `No idea matches "${find.trim()}".`}
              </T>
            </View>
          ) : null}

          {/* Every idea here has a date, so they are all at the top of the page and none is under this. */}
          {!searching && ideas.length === 0 && dated > 0 ? (
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 24 }}>
              <T size={20} weight="black" center>
                {activeList ? `Everything in ${activeList.name} has a date` : 'Every idea has a date'}
              </T>
              <T weight="medium" color={colors.textMuted} center>
                {dated === 1 ? 'It is under "Up next", at the top of the page.' : 'They are under "Up next", at the top of the page.'}
              </T>
            </View>
          ) : null}

          {/* Everything the group has is on lists this person muted, so "Newest" has nothing of its own to show. */}
          {!searching && ideas.length === 0 && dated === 0 && leftOut ? (
            <View style={{ alignItems: 'center', gap: 6, paddingVertical: 24 }}>
              <T size={20} weight="black" center>
                Nothing but muted lists
              </T>
              <T weight="medium" color={colors.textMuted} center>
                {leftOut} Open it from its tab to see it or unmute it.
              </T>
            </View>
          ) : null}

          {!searching && group.lists.length > 0 && ideas.length === 0 && dated === 0 && !leftOut ? (
            <View style={{ alignItems: 'center', gap: 10, paddingVertical: 32 }}>
              <Daisy size={64} petal={colors.today} />
              <T size={22} weight="black" center>
                {activeList ? `Nothing in ${activeList.name} yet` : 'No ideas yet'}
              </T>
              <T weight="medium" color={colors.textMuted} center>
                {ticks ? 'Add the first thing, and mark it as done when it is.' : 'Add the first idea and see who else is in.'}
              </T>
            </View>
          ) : null}

          {view === 'rows' ? (
            // Small rows, closer together than the cards are. Each has one thing to tap, and the rest of
            // it brings up the idea's whole card on a sheet (below).
            shown.length > 0 ? (
              <View style={{ gap: ROW_GAP }}>
                {shown.map((idea) => (
                  <IdeaRow key={idea.id} {...rowProps(idea)} />
                ))}
              </View>
            ) : null
          ) : (
            shown.map((idea) => (
              <IdeaCard key={idea.id} {...cardProps(idea, false)} onCheck={(done) => void tick(idea, done)} onReact={(emoji) => void react(idea, emoji)} onDone={() => void finish(idea)} />
            ))
          )}
          <ShowMore shown={shown.length} total={ideas.length} onMore={() => setMost(most + SHOW_AT_ONCE)} />
          {/* At the foot of "Newest", so nobody wonders where a muted list's ideas went. A search says how much of what it looked for is there. */}
          {searching && mutedFound > 0 ? (
            <T size={13} color={colors.textMuted} center>
              {mutedFound === 1 ? '1 more is on a list you muted.' : `${mutedFound} more are on lists you muted.`} Open the list from its tab to see {mutedFound === 1 ? 'it' : 'them'}.
            </T>
          ) : null}
          {/* And how much of it is an option in an open poll, which shows in the poll and not here. */}
          {pollFound > 0 ? (
            <T size={13} color={colors.textMuted} center>
              {pollFound === 1 ? '1 more is in a poll. Open the poll to see it.' : `${pollFound} more are in a poll. Open the poll to see them.`}
            </T>
          ) : null}
          {!searching && leftOut && shown.length >= ideas.length && ideas.length > 0 ? (
            <T size={13} color={colors.textMuted} center>
              {leftOut}
            </T>
          ) : null}
          {/* What the search also found on other lists, which "Newest" shows together. */}
          {elsewhere > 0 ? (
            <Button
              label={`Show ${elsewhere}${ideas.length > 0 ? ' more' : ''} from other lists`}
              kind="ghost"
              small
              onPress={() => pickList(null)}
            />
          ) : null}
        </SlideIn>
      </CoverPage>

      {/* Who is in the group, on a small card under the circles on the cover, and the way to add more. */}
      <PeopleCard people={people} members={group.members} me={userId} owner={group.owner} onAdd={() => go('invite')} />

      {/* "Help us pick": the ways a group can decide. Each leads to a page, and the sheet is put away
          first, so coming back finds the group's page. "Find a day" asks which idea before it goes. */}
      {helping ? (
        <HelpPickSheet
          ways={ways}
          ideas={dayIdeas}
          lists={group.lists}
          lineFor={(idea) => {
            const ask = askSummary(group.asks, group.freeDays, idea.id, group.members, userId);
            return dayIdeaLine(group.lists.find((l) => l.id === idea.list_id)?.name, ask ? findingLine(ask.answered, ask.of) : null);
          }}
          onWay={(way) => {
            setHelping(false);
            if (way === 'poll') newPoll();
            else go('pick');
          }}
          onIdea={(idea) => {
            setHelping(false);
            openWhen(idea);
          }}
          onClose={() => setHelping(false)}
        />
      ) : null}

      {/* A plan's whole card, on a sheet: what a tap on its small card under "Up next" opens. Everything
          the card does is here: the votes, "Did it early" or "We did it!", "Change date", the comments
          and the "..." menu. It stays open under whatever one of those opens, a page or the menu, so
          coming back finds the plan again. It is placed before the menu and the questions a card can
          open, which are drawn over it. */}
      {sheetPlan ? (
        <Sheet page onClose={closePlanSheet}>
          {/* Why something on the card could not be saved is said here too: the page's own note is behind the sheet. */}
          <View style={{ gap: 12 }}>
            <ErrorNote message={error} />
            <IdeaCard {...cardProps(sheetPlan, true)} onCheck={(done) => void tick(sheetPlan, done)} onReact={(emoji) => void react(sheetPlan, emoji)} onDone={() => void finish(sheetPlan)} />
          </View>
        </Sheet>
      ) : null}

      {/* With small rows: an idea's whole card, on a sheet. It is the card the page shows when it is set
          to big cards, with everything that card does, and it stays open under whatever one of those
          opens, as a plan's sheet does. */}
      {sheetIdea ? (
        <Sheet page onClose={closeIdeaSheet}>
          <View style={{ gap: 12 }}>
            <ErrorNote message={error} />
            <IdeaCard {...cardProps(sheetIdea, false)} onCheck={(done) => void tick(sheetIdea, done)} onReact={(emoji) => void react(sheetIdea, emoji)} onDone={() => void finish(sheetIdea)} />
          </View>
        </Sheet>
      ) : null}

      {/* "Delete" in a plan's menu: take it off the calendar, or delete the idea itself. */}
      {planGoing ? (
        <RemovePlanDialog
          groupId={group.id}
          plan={planGoing}
          onClose={() => setRemovingPlan(null)}
          onGone={async () => {
            // The page is read afresh first, so the plan is gone from behind the question as it shuts.
            await load();
            setRemovingPlan(null);
            // The others are told now, so the mark the question left for this page's next visit is taken back.
            takeChanged(group.id);
            notifyRef.current();
          }}
        />
      ) : null}

      {/* What else can be done with an idea, behind its "..." button. */}
      {menuIdea ? (
        <Sheet title={menuIdea.title} onClose={() => setMenuFor(null)}>
          <View style={{ gap: 2 }}>
            {menuIdea.link ? (
              <SheetRow
                icon={<ActionIcon name="link" />}
                label="Open the link"
                onPress={() => {
                  setMenuFor(null);
                  openLink(menuIdea.link as string);
                }}
              />
            ) : null}
            <SheetRow
              icon={<ActionIcon name="share" />}
              label="Share as a picture"
              onPress={() => {
                setMenuFor(null);
                go(`share?idea=${menuIdea.id}`);
              }}
            />
            <SheetRow
              icon={<ActionIcon name="edit" />}
              label="Edit"
              onPress={() => {
                setMenuFor(null);
                openEdit(menuIdea);
              }}
            />
            {/* An idea with a date: take it off the calendar, or delete the idea itself. The question says which. */}
            {menuIdea.planned_for ? (
              <SheetRow
                icon={<ActionIcon name="trash" color={colors.danger} />}
                label="Delete"
                onPress={() => {
                  setMenuFor(null);
                  setRemovingPlan(menuIdea.id);
                }}
              />
            ) : null}
            {/* Not on an idea of your own, which you can change or remove yourself. */}
            {canReport(menuIdea.added_by, userId) ? (
              <SheetRow
                icon={<ActionIcon name="flag" />}
                label="Report"
                onPress={() => {
                  setMenuFor(null);
                  setReportFor(menuIdea.id);
                }}
              />
            ) : null}
          </View>
        </Sheet>
      ) : null}

      {reportWhat ? (
        <ReportSheet key={reportWhat.id} groupId={group.id} what={reportWhat} block={blockAfterReport(reportWhat, userId, group.blocked)} onBlocked={() => void load()} onClose={() => setReportFor(null)} />
      ) : null}

      {/* What can be done with a list, behind the dots on its tab, or by holding a finger on the tab. */}
      {menuList ? (
        <Sheet title={menuList.name} onClose={() => setListMenu(null)}>
          <View style={{ gap: 2 }}>
            {/* First, since it is the one thing here that is for this person alone. */}
            {canMute ? (
              <SheetRow
                icon={<ActionIcon name={menuMuted ? 'bell' : 'muted'} />}
                label={menuMuted ? 'Unmute' : 'Mute for me'}
                about={menuMuted ? 'Its ideas come back to your Newest and Up next, and so do its notifications.' : MUTE_ABOUT}
                onPress={() => {
                  setListMenu(null);
                  void muteList(menuList.id, !menuMuted);
                }}
              />
            ) : null}
            <SheetRow
              icon={<ActionIcon name="edit" />}
              label="Edit list"
              onPress={() => {
                setListMenu(null);
                openEditList(menuList.id);
              }}
            />
            <SheetRow
              icon={<ActionIcon name="trash" color={colors.danger} />}
              label="Remove list"
              onPress={() => {
                setListMenu(null);
                setRefused(null);
                setRemoving(menuList.id);
              }}
            />
          </View>
        </Sheet>
      ) : null}

      {removingList ? (
        (counts[removingList.id] ?? 0) > 0 ? (
          // Said before trying, where it can be told: a list with ideas on it is never removed.
          <Dialog title={`${removingList.name} still has ideas on it`} onClose={() => setRemoving(null)}>
            <T size={15} weight="medium">
              Only a list with nothing on it can be removed, so no idea is ever lost with it. Move its ideas to another list first: open an idea, tap Edit, and choose the list.
            </T>
            <Button label="OK" kind="soft" onPress={() => setRemoving(null)} />
          </Dialog>
        ) : pollKeeps(removingList.id) ? (
          // The same for a list a poll needs: said before trying.
          <Dialog title={`${removingList.name} is needed by a poll`} onClose={() => setRemoving(null)}>
            <T size={15} weight="medium">
              {pollKeeps(removingList.id)}
            </T>
            <Button label="OK" kind="soft" onPress={() => setRemoving(null)} />
          </Dialog>
        ) : (
          <Dialog title={`Remove ${removingList.name}?`} onClose={() => setRemoving(null)} locked={removeBusy}>
            <T size={15} weight="medium">
              The list goes for everyone in the group. It has no ideas on it.
            </T>
            <ErrorNote message={refused} />
            <Button label="Remove list" kind="danger" onPress={() => void removeTheList(removingList.id)} busy={removeBusy} />
            <Button label="Keep it" kind="ghost" small onPress={() => setRemoving(null)} disabled={removeBusy} />
          </Dialog>
        )
      ) : null}

      {didIt ? (
        <YouDidIt
          completion={didIt.completion}
          lists={group.lists}
          total={didIt.total}
          reached={didIt.reached}
          answer={didIt.completion.idea_id ? didIt.again : undefined}
          onAnswer={(again) => {
            const ideaId = didIt.completion.idea_id;
            if (!ideaId) return;
            setDidIt({ ...didIt, again });
            void answerAgain(ideaId, again);
          }}
          onUndo={didIt.completion.idea_id ? () => void undoDidIt() : undefined}
          undoing={undoing}
          onClose={() => {
            // This screen already announced any new title.
            setDidIt(null);
            setNewTitle(null);
          }}
        />
      ) : newTitle ? (
        <NewTitle level={newTitle} onClose={() => setNewTitle(null)} />
      ) : celebrate ? (
        <EveryonesIn
          title={celebrate.title}
          onPlan={
            celebrate.planned_for || !canDate(celebrate)
              ? undefined
              : () => {
                  const idea = celebrate;
                  setCelebrate(null);
                  openPlan(idea);
                }
          }
          onClose={() => setCelebrate(null)}
        />
      ) : null}
    </View>
  );
}
