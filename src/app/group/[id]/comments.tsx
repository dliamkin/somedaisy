import { Image } from 'expo-image';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform, Pressable, View } from 'react-native';

import { ActionIcon } from '@/components/action-icons';
import { BlockSheet } from '@/components/block-sheet';
import { ForwardIcon } from '@/components/daisy';
import { ListChooser } from '@/components/list-chooser';
import { ListIcon } from '@/components/list-tile';
import { PlaceCard } from '@/components/place-card';
import { CommentEditor, EditCommentPill } from '@/components/comment-editor';
import { AddReaction, afterHold, CLUSTER_HANGS, ReactionCluster, ReactionPeople, ReactionPicker } from '@/components/comment-reactions';
import { PhotoCredit } from '@/components/cover-credit';
import { ReportSheet } from '@/components/report-sheet';
import { Sheet } from '@/components/sheet';
import { Avatar, Button, Card, Chip, ErrorNote, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { DOUBLE_TAP_EMOJI, fetchCommentReactions, isDoubleTap, nextReaction, setCommentReaction, summarize, tapOn, withReaction, type CommentReaction, type Tap } from '@/lib/comment-reactions';
import { blockAfterReport, blockedIds, blockLabel, canBlock, foldedLine, setBlocked, type Person } from '@/lib/blocks';
import { boardSummary, type CheckIn } from '@/lib/board';
import { doneWords } from '@/lib/checklist';
import { addComment, arrived, cleanComment, COMMENT_MAX, editComment, fetchComments, removeComment, timeAgo, wasEdited, type Comment } from '@/lib/comments';
import { fetchGroup, findIdea, markChanged, type Idea, type List, type Member } from '@/lib/data';
import { openLink, siteName } from '@/lib/links';
import { gather } from '@/lib/live';
import { PICTURE_SHAPE } from '@/lib/picture-crop';
import { cardCredit, cardPicture } from '@/lib/pictures';
import { chipLabel, dayPins, daysOf, placeInDay, planDay } from '@/lib/map-days';
import { ideasNearby, mapIdeas, nearbyWords, toPins } from '@/lib/map-pins';
import { placeOf } from '@/lib/places';
import { formatSpan, formatStart } from '@/lib/plans';
import { releasePollOption } from '@/lib/poll-data';
import { isHeld, pollHolding, type Poll } from '@/lib/polls';
import { canReport, type Reporting } from '@/lib/reports';
import { useSession } from '@/lib/session';
import { somedayLabel } from '@/lib/someday';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

// `ideas` is every idea the group still has on a list, for the ones near this idea's place.
// `blocked` is who the person looking has blocked, or null when blocking is not set up (update 041).
// `poll` is the poll that holds the idea, when one does, and `made` says the idea was made for that
// poll and so has no list of its own yet.
type Thread = {
  idea: Idea | null;
  members: Member[];
  lists: List[];
  ideas: Idea[];
  comments: Comment[];
  reactions: CommentReaction[];
  checkIns: CheckIn[] | null;
  blocked: string[] | null;
  poll: Poll | null;
  made: boolean;
};
const NOTHING: Thread = { idea: null, members: [], lists: [], ideas: [], comments: [], reactions: [], checkIns: null, blocked: null, poll: null, made: false };

// The corners of the card the idea is shown on, which its picture is cut to.
const RADIUS = 26;
/**
 * How long a finger is held on a comment before the emoji to react with come up, in milliseconds.
 * Longer than a tap takes, and shorter than a phone's own press and hold.
 */
const HOLD_MS = 250;
// A browser already waits 50 milliseconds before it counts a press as begun, and adds this to that.
const HOLD_WAIT = Platform.OS === 'web' ? HOLD_MS - 50 : HOLD_MS;
// In a phone's browser, holding a finger on words selects them and brings up the browser's own
// menu. On a comment, holding is for reacting, so there the words are not selectable.
const TOUCH_WEB = Platform.OS === 'web' && typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
// Whether a finger is what points: the phone app, or a browser on a phone or a tablet. Holding a
// comment and tapping it twice are for a finger. With a mouse they would get in the way of
// selecting its words, and the small face under the comment is there instead.
const FINGER = Platform.OS !== 'web' || TOUCH_WEB;

/**
 * An idea's own page: what it is (its picture, its name, who added it, its note, its link and its
 * date), then the conversation about it, with the box to add to that pinned at the bottom.
 * Tapping an idea's card on the group's page opens this. Tapping "Add a comment" on the card opens
 * it with the box at the bottom ready to type in.
 *
 * "Edit", beside the idea's name, opens the form that changes the idea: its name, note, link,
 * picture and list. Any member can, as from the "..." on the idea's card. Someone who deletes the
 * idea on that form is taken on back to the group, since there is no idea left to come back to.
 *
 * A comment can be reacted to with an emoji: tap the small face that hangs off its bottom left
 * corner or, with a finger, press and hold it. Tapping it twice with a finger leaves a heart. Its
 * reactions are gathered at its bottom right corner, and tapping them shows who reacted.
 *
 * Your own comments have a small pencil beside that face. It opens the comment, to change its
 * words or delete it. A comment whose words were changed says "edited" under them, for everyone.
 *
 * A comment from someone the person looking has blocked is folded away: a line says whose it is,
 * with "Show" beside it, which opens that one comment until the page is left. The way to block
 * or unblock whoever wrote a comment is under "Report this comment" (src/lib/blocks.ts).
 *
 * When a comment arrives, your own or someone else's while you are looking, the page slides down
 * to it. The page opens at the top, on the idea, and does not slide for the comments already there.
 *
 * An idea that is an option in a poll (src/lib/polls.ts) opens here from the poll, and says so in
 * a line at the top that goes back to the poll. Everything else about it works as on any idea.
 * Once its poll is closed and it did not win, that line has "Put on a list" under it, which asks
 * which list and makes it an ordinary idea.
 */
export default function IdeaComments() {
  const { colors } = useTheme();
  // `write` is there when "Add a comment" was tapped on the idea's card: the box is then ready to type in.
  // `from` is "poll" when the page was opened from the poll the idea is an option in, which is then one step back.
  const { id, idea: ideaId, write, from } = useLocalSearchParams<{ id: string; idea?: string; write?: string; from?: string }>();
  const { userId } = useSession();
  const [thread, setThread] = useState<Thread | undefined>(undefined);
  const [now, setNow] = useState(() => new Date());
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // The picture that would not load, so the card is not left with an empty frame.
  const [broken, setBroken] = useState<string | null>(null);
  // The comment the emoji are open for, and the comment whose reactions are being looked through.
  const [picking, setPicking] = useState<string | null>(null);
  const [looking, setLooking] = useState<string | null>(null);
  // The comment of the person's own that is open to be changed or deleted.
  const [editing, setEditing] = useState<string | null>(null);
  // Somebody else's comment being reported, as it read when "Report" was tapped. Kept whole, so
  // the sheet stays up if the comment is changed or deleted while it is open.
  const [reporting, setReporting] = useState<Reporting | null>(null);
  // The person being asked about on "Block Sam?", and the comments from blocked people that "Show" has opened.
  const [blocking, setBlocking] = useState<Person | null>(null);
  const [opened, setOpened] = useState<string[]>([]);
  // "Put on a list", for an option a closed poll still holds: whether the lists are on show, and the one chosen.
  const [putting, setPutting] = useState(false);
  const [toList, setToList] = useState<string | null>(null);
  const notifyRef = useRef<() => void>(() => {});
  // The comment that has just arrived, which the page slides down to, and the comments the last
  // look found, by idea, to tell an arrival by.
  const [newest, setNewest] = useState<string | null>(null);
  const known = useRef<{ idea: string; ids: string[] } | null>(null);
  // The last tap on a comment, to tell when the next one makes it a double tap.
  const lastTap = useRef<Tap | null>(null);
  // True from when "Edit" is tapped until this page is back in view.
  const atEdit = useRef(false);

  // `fromEdit` is for the look taken on coming back from the form that changes the idea.
  const load = useCallback(async (fromEdit = false) => {
    if (!id || !ideaId) return;
    try {
      const [group, comments, reactions] = await Promise.all([fetchGroup(id), fetchComments(ideaId), fetchCommentReactions(ideaId)]);
      // Deleted on that form: on back to the group, not to a page that says the idea has gone.
      if (fromEdit && group && !findIdea(group, ideaId)) {
        if (router.canGoBack()) router.back();
        else router.replace(`/group/${id}` as never);
        return;
      }
      const ids = comments.map((comment) => comment.id);
      const came = arrived(known.current?.idea === ideaId ? known.current.ids : null, ids);
      known.current = { idea: ideaId, ids };
      if (came) setNewest(came);
      // On a list, or held by a poll: either way it has a page.
      const found = findIdea(group, ideaId);
      setThread({
        idea: found,
        members: group?.members ?? [],
        lists: group?.lists ?? [],
        ideas: group?.ideas ?? [],
        comments,
        reactions,
        checkIns: group?.checkIns ?? null,
        blocked: group?.blocked ?? null,
        poll: pollHolding(group?.polls?.polls ?? [], found),
        made: Boolean(found?.poll_id && group?.polls?.options.some((option) => option.poll_id === found.poll_id && option.idea_id === found.id && option.made)),
      });
      setNow(new Date());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the comments.');
      setThread((current) => current ?? NOTHING);
    }
  }, [id, ideaId]);

  // Live updates: a signal arrives when a comment here changes, or a reaction to one, from the
  // database (updates 016 and 026) and from the phone that wrote it, and the comments are loaded again.
  useEffect(() => {
    if (!supabase || !ideaId) return;
    const client = supabase;
    const reload = gather(() => void load());
    const channel = client.channel(`idea:${ideaId}`, { config: { broadcast: { self: false } } });
    channel.on('broadcast', { event: 'changed' }, reload.ask);
    channel.subscribe();
    notifyRef.current = () => {
      void channel.send({ type: 'broadcast', event: 'changed', payload: {} });
    };
    return () => {
      notifyRef.current = () => {};
      reload.cancel();
      void client.removeChannel(channel);
    };
  }, [ideaId, load]);

  // Reload when the screen comes into view, and every 20 seconds as a safety net.
  useFocusEffect(
    useCallback(() => {
      const fromEdit = atEdit.current;
      atEdit.current = false;
      void load(fromEdit);
      const timer = setInterval(() => void load(), 20000);
      // And when the person comes back to the app or the browser tab, having missed what was sent meanwhile.
      const back = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => {
        clearInterval(timer);
        back.remove();
      };
    }, [load]),
  );

  // Tell the others, here and on the group page (which shows the comment count).
  const changed = async () => {
    if (id) markChanged(id);
    await load();
    notifyRef.current();
  };

  const send = async () => {
    if (!id || !ideaId || !userId || busy || !cleanComment(text)) return;
    setBusy(true);
    setError(null);
    try {
      await addComment({ groupId: id, ideaId, userId, text });
      setText('');
      await changed();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not send your comment.');
    } finally {
      setBusy(false);
    }
  };

  // Both are for the comment that is open. When one fails, the sheet it is open in says why.
  const saveWords = async (comment: Comment, words: string) => {
    await editComment(comment.id, words);
    setEditing(null);
    await changed();
  };
  const remove = async (comment: Comment) => {
    await removeComment(comment.id);
    setEditing(null);
    await changed();
  };

  // Leave a reaction on a comment, change it, or with null take it away. It shows at once and is saved behind that.
  const react = async (commentId: string, emoji: string | null) => {
    if (!id || !ideaId || !userId) return;
    setError(null);
    const before = thread?.reactions ?? [];
    setThread((current) => (current ? { ...current, reactions: withReaction(current.reactions, commentId, userId, emoji, new Date()) } : current));
    try {
      await setCommentReaction({ groupId: id, ideaId, commentId, userId, emoji });
      await load();
      notifyRef.current();
    } catch (e) {
      // Back to what was there, with why it could not be saved.
      setThread((current) => (current ? { ...current, reactions: before } : current));
      setError(e instanceof Error ? e.message : 'Could not save your reaction.');
    }
  };
  // Pressing and holding a comment brings up the emoji to react with.
  const held = (commentId: string) => {
    afterHold();
    setPicking(commentId);
  };
  // Tapping a comment twice, quickly, leaves a heart on it. It never takes one away.
  const tapped = (commentId: string) => {
    const tap = tapOn(commentId);
    const twice = isDoubleTap(lastTap.current, tap);
    lastTap.current = twice ? null : tap;
    if (!twice) return;
    const mine = thread?.reactions.find((r) => r.comment_id === commentId && r.user_id === userId)?.emoji;
    if (mine !== DOUBLE_TAP_EMOJI) void react(commentId, DOUBLE_TAP_EMOJI);
  };

  // Someone was blocked or unblocked. It is for this person alone, so nobody else is told: the
  // page is read again, and so is the group's page when it is gone back to.
  const blockChanged = async () => {
    if (id) markChanged(id);
    await load();
  };
  const unblock = async (person: Person) => {
    setError(null);
    try {
      await setBlocked(person.id, false);
      await blockChanged();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that. Try again.');
    }
  };

  // Put an option that a closed poll still holds on a list. It is an ordinary idea from then on.
  const putOnList = async (listId: string) => {
    if (!ideaId || busy) return;
    setBusy(true);
    setError(null);
    try {
      await releasePollOption(ideaId, listId);
      setPutting(false);
      await changed();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not put it on that list. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));
  const openEdit = () => {
    atEdit.current = true;
    router.push(`/group/${id}/edit?idea=${ideaId}` as never);
  };

  if (thread === undefined) return <Loading />;
  if (!thread.idea || !userId) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="Comments" backTo={`/group/${id}`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          That idea is no longer in the group.
        </T>
      </Screen>
    );
  }

  const { idea, members, lists, comments, reactions } = thread;
  const who = (uid: string) => members.find((m) => m.user_id === uid);
  const gathered = summarize(reactions, userId);
  const blocked = blockedIds(thread.blocked);
  // Whoever wrote the comment the emoji are open for, when they are still here to be blocked.
  const pickedWriter = picking ? (who(comments.find((c) => c.id === picking)?.user_id ?? '') ?? null) : null;
  const canBlockWriter = pickedWriter ? canBlock(pickedWriter.user_id, userId, thread.blocked) : false;
  // The sheets are only for a comment that is still here.
  const pickingFor = picking ? (comments.find((c) => c.id === picking) ?? null) : null;
  const lookingAt = looking && gathered[looking] && comments.some((c) => c.id === looking) ? looking : null;
  const editingOne = editing ? (comments.find((c) => c.id === editing && c.user_id === userId) ?? null) : null;
  const sayer = (comment: Comment) => (comment.user_id === userId ? 'your' : `${who(comment.user_id)?.name ?? 'this'}${who(comment.user_id) ? "'s" : ''}`);
  const shown = cardPicture(idea);
  const picture = shown && broken !== shown ? shown : null;
  // Who to credit, when the picture is a photo found by search.
  const credit = picture ? cardCredit(idea) : null;
  // A poll holds it: it shows in the poll, and has no votes, date or "Plan it" until it is on a list.
  const inPoll = isHeld(idea);
  const poll = thread.poll;
  const closed = Boolean(poll?.closed_at);
  // An option made for a poll is kept on the poll's list while it is held, but it is not on that list for anyone to see.
  const listName = inPoll && thread.made ? null : (lists.find((l) => l.id === idea.list_id)?.name ?? null);
  // Where "Put on a list" starts: the list the poll's winner went on, if it is still there.
  const putOn = toList && lists.some((l) => l.id === toList) ? toList : (lists.find((l) => l.id === poll?.list_id)?.id ?? lists[0]?.id ?? null);
  const adder = idea.added_by === userId ? 'you' : (who(idea.added_by ?? '')?.name ?? 'someone');
  // Marked as done on a checklist: said under the idea's name, with who marked it.
  const doneLine = idea.checked_at ? doneWords(idea.checked_at, idea.checked_by ? (idea.checked_by === userId ? 'you' : (who(idea.checked_by)?.name ?? 'someone')) : null, now) : null;
  // How long it has waited, until it has a date or is done. Then that is what matters.
  const clock = idea.planned_for || doneLine ? null : somedayLabel(idea.created_at, now);
  const about = [listName, `Added by ${adder}`, clock].filter(Boolean).join(' · ');
  const link = idea.link;
  // Where the idea is, when it has a place, with the other ideas that are a short walk from it.
  const place = placeOf(idea.place);
  const around = place ? ideasNearby({ id: idea.id, place }, mapIdeas(thread.ideas).placed) : [];
  const pinned = place ? toPins([{ idea, place }, ...around], lists, now) : [];
  // An idea with a date is shown in its day instead: that day's stops, numbered and joined in order of time.
  const itsDayKey = place && idea.planned_for ? (daysOf(idea)[0] ?? null) : null;
  const itsDay = itsDayKey ? planDay(thread.ideas, itsDayKey, now) : null;
  const dayStopPins = itsDay ? dayPins(itsDay, mapIdeas(thread.ideas).placed.filter((p) => itsDay.stops.some((stop) => stop.idea.id === p.idea.id)), lists, now) : [];
  const inDay = dayStopPins.find((pin) => pin.id === idea.id) ?? null;
  const dayName = itsDayKey ? chipLabel(itsDayKey, now) : '';
  // The idea's daily board, when it lasts several days and asks for something each day.
  const board = boardSummary(idea, thread.checkIns, members.map((m) => m.user_id), userId, now);
  const winnerName = idea.winner ? (idea.winner === userId ? 'you' : (who(idea.winner)?.name ?? null)) : null;

  return (
    <View style={{ flex: 1 }}>
    <Screen
      slideToEnd={newest}
      footer={
        <>
          <Field
            label="Your comment"
            value={text}
            onChangeText={setText}
            placeholder="Say something about this idea"
            focusSoon={Boolean(write)}
            maxLength={COMMENT_MAX}
            onSubmit={send}
          />
          <Button label="Send" onPress={send} disabled={!cleanComment(text)} busy={busy} />
        </>
      }>
      <TopBar title="Comments" backTo={`/group/${id}`} />
      {/* An option in a poll says so first, and that line goes to the poll. */}
      {inPoll ? (
        <Card style={{ gap: 10, borderWidth: 2, borderColor: colors.accent }}>
          <Pressable
            accessibilityRole="link"
            accessibilityLabel={poll ? `An option in the poll: ${poll.question}. Open the poll.` : 'An option in a poll'}
            disabled={!poll}
            onPress={() => (!poll ? undefined : from === 'poll' && router.canGoBack() ? router.back() : router.push(`/group/${id}/poll?poll=${poll.id}` as never))}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44, opacity: pressed ? 0.7 : 1 })}>
            <ActionIcon name="poll" size={22} color={colors.accentText} />
            <T size={15} weight="medium" style={{ flex: 1, minWidth: 0 }}>
              {poll ? (closed ? 'An option in the closed poll: ' : 'An option in the poll: ') : 'An option in a poll.'}
              {poll ? (
                <T size={15} weight="extra">
                  {poll.question}
                </T>
              ) : null}
            </T>
            {poll ? <ForwardIcon color={colors.textMuted} /> : null}
          </Pressable>
          {closed ? (
            <>
              <T size={14} weight="medium" color={colors.textMuted}>
                It did not win, so it stays with the poll, off your lists.
              </T>
              {putting && putOn ? (
                <>
                  <ListChooser all={lists} lists={lists} chosenId={putOn} onChoose={setToList} />
                  <View style={{ flexDirection: 'row', gap: 8 }}>
                    <Button label="Not now" kind="soft" small onPress={() => setPutting(false)} style={{ flex: 1 }} />
                    <Button label="Put it there" small busy={busy} onPress={() => void putOnList(putOn)} style={{ flex: 1 }} />
                  </View>
                </>
              ) : (
                <Button label="Put on a list" kind="outline" small disabled={lists.length === 0} onPress={() => setPutting(true)} />
              )}
            </>
          ) : null}
        </Card>
      ) : null}
      {/* A done idea has the same green edge here as on its list. */}
      <Card style={[{ padding: 0, gap: 0, borderRadius: RADIUS }, doneLine ? { borderWidth: 2, borderColor: colors.done } : null]}>
        {picture ? (
          <View style={{ aspectRatio: PICTURE_SHAPE, borderTopLeftRadius: RADIUS - (doneLine ? 2 : 0), borderTopRightRadius: RADIUS - (doneLine ? 2 : 0), overflow: 'hidden', backgroundColor: colors.background }}>
            <Image source={{ uri: picture }} style={{ width: '100%', height: '100%' }} contentFit="cover" accessibilityLabel={`The picture for ${idea.title}`} onError={() => setBroken(picture)} />
          </View>
        ) : null}
        <View style={{ padding: 14, gap: 6 }}>
          {credit ? <PhotoCredit photo={credit} size={11} lines={1} /> : null}
          {/* The way to change the idea is beside its name, which is the first thing it changes. */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8 }}>
            <T size={20} weight="black" style={{ flex: 1, minWidth: 0, lineHeight: 24, letterSpacing: -0.3, paddingTop: 4 }}>
              {idea.title}
            </T>
            <Chip soft small before={<ActionIcon name="edit" size={16} color={colors.link} />} label="Edit" accessibilityLabel={`Edit ${idea.title}`} onPress={openEdit} />
          </View>
          <T size={13} color={colors.textMuted}>
            {about}
          </T>
          {doneLine ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ActionIcon name="tick" size={16} color={colors.good} />
              <T size={14} weight="extra" color={colors.good}>
                {doneLine}
              </T>
            </View>
          ) : null}
          {idea.planned_for ? (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ActionIcon name="date" size={16} color={colors.link} />
              <T size={14} weight="extra" color={colors.link}>
                {formatSpan(idea.planned_for, idea.planned_until, now)}
              </T>
            </View>
          ) : null}
          {idea.note ? (
            <T size={15} weight="medium">
              {idea.note}
            </T>
          ) : null}
          {link ? (
            <Pressable accessibilityRole="link" accessibilityLabel={`Open the link for ${idea.title}`} onPress={() => openLink(link)} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32 }}>
              <ActionIcon name="link" size={16} />
              <T size={14} color={colors.link} lines={1} style={{ flexShrink: 1, textDecorationLine: 'underline' }}>
                {siteName(link)}
              </T>
            </Pressable>
          ) : null}
        </View>
      </Card>
      {/* Where it is, with the way to open it in a maps app. */}
      {place && pinned.length > 0 ? (
        <PlaceCard
          place={place}
          pin={inDay ?? pinned[0]}
          around={inDay ? dayStopPins.filter((pin) => pin.id !== idea.id) : pinned.slice(1)}
          nearby={nearbyWords(around.length)}
          day={
            inDay && itsDay && idea.planned_for
              ? {
                  line: [formatStart(idea.planned_for, idea.planned_until, now), placeInDay(idea, thread.ideas, now)].filter(Boolean).join(' · '),
                  // "Today" and "Tomorrow" come mid-sentence here, so they lose their capital.
                  button: `See ${dayName === 'Today' || dayName === 'Tomorrow' ? dayName.toLowerCase() : dayName} on map`,
                  lines: itsDay.lines,
                }
              : null
          }
          onMap={() => router.push((inDay && itsDayKey ? `/group/${id}/map?day=${itsDayKey}&idea=${idea.id}` : `/group/${id}/map?idea=${idea.id}`) as never)}
        />
      ) : null}
      {/* The board is a page of its own, one tap from here: this says where it stands. */}
      {board ? (
        <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
          <ListIcon name="trophy" size={24} color={colors.link} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={16} weight="extra" lines={1}>
              {winnerName ? `Winner: ${winnerName}` : 'Daily challenge'}
            </T>
            <T size={13} color={colors.textMuted}>
              {board.line}
            </T>
          </View>
          <Button label={board.todo ? "Add today's" : 'Open'} kind={board.todo ? 'primary' : 'outline'} small onPress={() => router.push(`/group/${id}/board?idea=${idea.id}${board.todo ? '&add=1' : ''}` as never)} />
        </Card>
      ) : null}
      <ErrorNote message={error} />

      {comments.length === 0 ? (
        <T weight="medium" color={colors.textMuted} center style={{ paddingVertical: 24 }}>
          No comments yet. Be the first to say something.
        </T>
      ) : null}

      {comments.map((comment) => {
        const author = who(comment.user_id);
        const mine = comment.user_id === userId;
        const summary = gathered[comment.id];
        // The comment, and under its bottom edge the pills that hang off it: on the left the small
        // face to react with and, on the person's own, the pencil to change it, and on the right
        // the reactions it has. The room they hang into is part of the comment, so that all of
        // each pill can be tapped on a phone.
        const whole = (
          <>
            <Card style={{ gap: 4, paddingBottom: 20, backgroundColor: mine ? colors.today : colors.card }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: 8 }}>
                <T size={14} weight="extra" lines={1} style={{ flexShrink: 1 }}>
                  {mine ? 'You' : (author?.name ?? 'Someone who left')}
                </T>
                <T size={12} color={colors.textMuted}>
                  {timeAgo(comment.created_at, now)}
                </T>
              </View>
              <T size={15} weight="medium">
                {comment.body}
              </T>
              {wasEdited(comment) ? (
                <T size={12} color={colors.textMuted}>
                  edited
                </T>
              ) : null}
            </Card>
            <View style={{ position: 'absolute', left: 12, bottom: 0, flexDirection: 'row', gap: 8 }}>
              <AddReaction label={`React to ${sayer(comment)} comment`} onPress={() => setPicking(comment.id)} beside={mine} />
              {mine ? <EditCommentPill label="Edit your comment" onPress={() => setEditing(comment.id)} /> : null}
            </View>
            {summary ? (
              <View style={{ position: 'absolute', right: 12, bottom: 0 }}>
                <ReactionCluster summary={summary} onPress={() => setLooking(comment.id)} />
              </View>
            ) : null}
          </>
        );
        // From someone this person has blocked: folded away, until "Show" opens this one.
        if (!mine && blocked.has(comment.user_id) && !opened.includes(comment.id)) {
          return (
            <View key={comment.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Avatar name={author?.name ?? '?'} color={author?.color ?? colors.line} photo={author?.photo} />
              <Card style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 8 }}>
                <T size={14} color={colors.textMuted} style={{ flex: 1 }}>
                  {foldedLine(author?.name)}
                </T>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Show the comment from ${author?.name ?? 'this person'}`}
                  onPress={() => setOpened((ids) => [...ids, comment.id])}
                  hitSlop={8}
                  style={({ pressed }) => ({ minHeight: 36, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
                  <T size={14} weight="extra" color={colors.link}>
                    Show
                  </T>
                </Pressable>
              </Card>
            </View>
          );
        }
        return (
          <View key={comment.id} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: -4 }}>
            <Avatar name={author?.name ?? '?'} color={author?.color ?? colors.line} photo={author?.photo} />
            {FINGER ? (
              // With a finger, pressing and holding anywhere on the comment brings up the emoji, and tapping it twice leaves a heart.
              <Pressable
                accessible={false}
                focusable={false}
                tabIndex={-1}
                delayLongPress={HOLD_WAIT}
                onLongPress={() => held(comment.id)}
                onPress={() => tapped(comment.id)}
                style={[{ flex: 1, paddingBottom: CLUSTER_HANGS }, TOUCH_WEB ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as object) : null]}>
                {whole}
              </Pressable>
            ) : (
              <View style={{ flex: 1, paddingBottom: CLUSTER_HANGS }}>{whole}</View>
            )}
          </View>
        );
      })}
    </Screen>
      {pickingFor ? (
        <Sheet title={`React to ${sayer(pickingFor)} comment`} onClose={() => setPicking(null)}>
          <ReactionPicker
            mine={gathered[pickingFor.id]?.mine ?? null}
            onPick={(emoji) => {
              const comment = pickingFor.id;
              setPicking(null);
              void react(comment, nextReaction(gathered[comment]?.mine ?? null, emoji));
            }}
          />
          {/* The two quiet rows under the emoji are kept together, closer than the sheet sets its other parts. */}
          {canReport(pickingFor.user_id, userId) || (pickedWriter && canBlockWriter) ? (
            <View>
            {/* The way to tell the people who run SomeDaisy about a comment that should not be here. */}
            {canReport(pickingFor.user_id, userId) ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Report ${sayer(pickingFor)} comment`}
                onPress={() => {
                  setReporting({ kind: 'comment', id: pickingFor.id, words: pickingFor.body, name: who(pickingFor.user_id)?.name ?? null, by: pickingFor.user_id });
                  setPicking(null);
                }}
                style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}>
                <ActionIcon name="flag" size={16} color={colors.textMuted} />
                <T size={14} weight="extra" color={colors.textMuted}>
                  Report this comment
                </T>
              </Pressable>
            ) : null}
            {/* Under that, and as quiet: stop hearing from whoever wrote it, or hear from them again. */}
            {pickedWriter && canBlockWriter ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={blockLabel(pickedWriter.name, blocked.has(pickedWriter.user_id))}
                onPress={() => {
                  const person = { id: pickedWriter.user_id, name: pickedWriter.name };
                  setPicking(null);
                  // Blocking asks first, and says what it does. Unblocking is done at once.
                  if (blocked.has(person.id)) void unblock(person);
                  else setBlocking(person);
                }}
                style={({ pressed }) => ({ minHeight: 44, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, opacity: pressed ? 0.7 : 1 })}>
                <ActionIcon name="block" size={16} color={colors.textMuted} />
                <T size={14} weight="extra" color={colors.textMuted}>
                  {blockLabel(pickedWriter.name, blocked.has(pickedWriter.user_id))}
                </T>
              </Pressable>
            ) : null}
            </View>
          ) : null}
        </Sheet>
      ) : null}
      {reporting && id ? (
        <ReportSheet key={reporting.id} groupId={id} what={reporting} block={blockAfterReport(reporting, userId, thread.blocked)} onBlocked={() => void blockChanged()} onClose={() => setReporting(null)} />
      ) : null}
      {blocking ? (
        <BlockSheet
          key={blocking.id}
          person={blocking}
          onClose={() => setBlocking(null)}
          onDone={() => {
            setBlocking(null);
            // Folded again, whichever of theirs had been opened.
            setOpened([]);
            void blockChanged();
          }}
        />
      ) : null}
      {editingOne ? (
        <CommentEditor key={editingOne.id} body={editingOne.body} onSave={(words) => saveWords(editingOne, words)} onDelete={() => remove(editingOne)} onClose={() => setEditing(null)} />
      ) : null}
      {lookingAt ? (
        <Sheet title="Reactions" onClose={() => setLooking(null)}>
          <ReactionPeople
            people={gathered[lookingAt].people.map((person) => {
              const member = who(person.userId);
              return { id: person.userId, name: member?.name ?? 'Someone who left', color: member?.color ?? colors.line, photo: member?.photo, emoji: person.emoji, me: person.userId === userId };
            })}
            onRemoveMine={() => {
              const comment = lookingAt;
              setLooking(null);
              void react(comment, null);
            }}
          />
        </Sheet>
      ) : null}
    </View>
  );
}
