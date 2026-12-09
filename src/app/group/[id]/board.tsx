import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import { AppState, Pressable, ScrollView, View } from 'react-native';

import { CheckIcon } from '@/components/daisy';
import { ListIcon } from '@/components/list-tile';
import { Sheet } from '@/components/sheet';
import { Avatar, Button, Card, ErrorNote, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import {
  boardLine,
  boardOf,
  boardState,
  canLog,
  dailyName,
  dateOf,
  entryFor,
  entryWord,
  entryWords,
  formatScore,
  lateWords,
  nextRoundTitle,
  NOTE_MAX,
  parseScore,
  rankWords,
  standings,
  standingWords,
  todayOn,
  totalWords,
  type CheckIn,
} from '@/lib/board';
import { blockedIds, hiddenNoteLine } from '@/lib/blocks';
import { dayKey, longDayLabel, WEEKDAY_LETTERS } from '@/lib/calendar';
import { timeAgo } from '@/lib/comments';
import { addIdea, fetchCheckIns, fetchGroup, fetchIdea, lateChange, markChanged, nameWinner, removeCheckIn, saveCheckIn, type List, type Member, type SharedIdea } from '@/lib/data';
import { ideaPhoto } from '@/lib/idea-photos';
import { isToDo } from '@/lib/list-options';
import { gather, listenToGroup } from '@/lib/live';
import { dayLabel, formatSpan } from '@/lib/plans';
import { attachPreview } from '@/lib/preview';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

// A day's column is this wide once there are more days than fit across the page. Up to a week
// shares the width between its days, so a week-long board shows whole.
const DAY_WIDTH = 44;
const FITS = 7;
// The height of a square on the board, of the day's name over each column, and of the circle at the start of each person's row.
const SQUARE = 40;
const HEADING = 40;
const FACE = 30;

/**
 * An idea's daily board: for a plan that lasts several days, what each person added for each day.
 * A check-in, a score where the highest or the lowest wins, or how many tries it took, whichever
 * kind of board the plan keeps (see `src/lib/board.ts`).
 *
 * The board is a grid, a row for each person and a column for each day. Your own squares are the
 * ones you can tap: an empty one for a day that has come adds that day's entry, which is how a
 * missed day is filled in later, and a filled one changes it or takes it back. A late entry has a
 * dot on it. Tapping anyone's filled square says when it was added and shows its note.
 *
 * Under the grid: how everyone stands, and the way to name the winner. Anyone in the group can,
 * and anyone can name someone else instead.
 *
 * A board is also shown for a plan that is marked as done, which is how the final scores are
 * looked back at. It is closed then, and nothing on it changes.
 *
 * Once the last day has gone there is "Run it again": the next round, as a new idea on the same
 * list that lasts as long and asks for the same each day. This one keeps its board as it ended.
 */
export default function DailyBoard() {
  const { colors } = useTheme();
  // `add` is there when "Add today's" was tapped on the idea's card: the box for today's score is then open.
  const { id, idea: ideaId, add } = useLocalSearchParams<{ id: string; idea?: string; add?: string }>();
  const { userId } = useSession();
  const [idea, setIdea] = useState<SharedIdea | null | undefined>(undefined);
  const [members, setMembers] = useState<Member[]>([]);
  const [lists, setLists] = useState<List[]>([]);
  const [entries, setEntries] = useState<CheckIn[]>([]);
  // Who the person looking has blocked. The words those people add to an entry are not shown.
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [error, setError] = useState<string | null>(null);
  // The day whose entry is being typed, the square being looked at, and whether the winner is being named.
  const [logging, setLogging] = useState<string | null>(null);
  const [looking, setLooking] = useState<{ userId: string; day: string } | null>(null);
  const [naming, setNaming] = useState(false);
  const [busy, setBusy] = useState(false);
  const notifyRef = useRef<() => void>(() => {});
  // Whether "Add today's" has been answered yet, so its box is not opened a second time.
  const [answered, setAnswered] = useState(false);
  const days = useRef<ComponentRef<typeof ScrollView>>(null);

  const load = useCallback(async () => {
    if (!id || !ideaId) return;
    try {
      const [found, group, saved] = await Promise.all([fetchIdea(ideaId), fetchGroup(id), fetchCheckIns(ideaId)]);
      setIdea(found && found.group_id === id ? found : null);
      setMembers(group?.members ?? []);
      setLists(group?.lists ?? []);
      setBlocked(group?.blocked ?? null);
      setEntries(saved);
      setNow(new Date());
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the scoreboard.');
      setIdea((current) => current ?? null);
    }
  }, [id, ideaId]);

  // Live updates: when anything in the group changes, an entry included, the board is read again.
  useEffect(() => {
    if (!supabase || !id) return;
    const reload = gather(() => void load());
    const live = listenToGroup(supabase, id, reload.ask);
    notifyRef.current = live.tell;
    return () => {
      notifyRef.current = () => {};
      reload.cancel();
      live.stop();
    };
  }, [id, load]);

  // Reload when the screen comes into view, every 20 seconds as a safety net, and on coming back to the app.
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

  const board = idea ? boardOf(idea) : null;
  const done = Boolean(idea?.done_at);
  const today = board ? todayOn(board.days, now) : null;
  const scrolls = (board?.days.length ?? 0) > FITS;

  // A long board opens with today in view, not its first day.
  const todayAt = board && today ? board.days.indexOf(today) : -1;
  useEffect(() => {
    if (!scrolls || todayAt < 3) return;
    const timer = setTimeout(() => days.current?.scrollTo({ x: (todayAt - 2) * DAY_WIDTH, animated: false }), 60);
    return () => clearTimeout(timer);
  }, [scrolls, todayAt]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));

  if (idea === undefined) return <Loading />;
  if (!idea || !board || !userId || !id) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="Scoreboard" backTo={`/group/${id}`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          {idea && !board ? 'This idea has no scoreboard. A plan gets one when it lasts several days and is a daily challenge.' : 'That idea is no longer in the group.'}
        </T>
      </Screen>
    );
  }

  const { daily } = board;
  const state = boardState(board.days, now, done);
  // The person looking comes first, then everyone else in the order they joined.
  const people = [...members.filter((m) => m.user_id === userId), ...members.filter((m) => m.user_id !== userId)];
  const nameOf = (uid: string | null | undefined) => (uid === userId ? 'You' : (members.find((m) => m.user_id === uid)?.name ?? 'Someone who left'));
  const table = standings(
    daily,
    people.map((m) => m.user_id),
    board.days,
    entries,
    { tries: board.tries, today: dayKey(now) },
  );
  const mineToday = today ? entryFor(entries, userId, today) : null;
  // Today, when today's entry can be added or changed.
  const openToday = today !== null && canLog(today, board.days, now, done) ? today : null;
  const winner = idea.winner ? (members.find((m) => m.user_id === idea.winner) ?? null) : null;

  // Tell the others, here and on the group's page, which shows how many are in today.
  const changed = async () => {
    markChanged(id);
    await load();
    notifyRef.current();
  };

  // Save, or with `off` take back, this person's entry for a day. For a check-in this is all there
  // is to it. `missed` is for a "fewest tries" board, on a day it was not got.
  const put = async (day: string, score: number | null, note: string | null, off = false, missed = false) => {
    if (busy) return false;
    setBusy(true);
    setError(null);
    try {
      if (off) await removeCheckIn(idea.id, day);
      else await saveCheckIn(idea.id, day, dayKey(new Date()), score, note, missed);
      await changed();
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  // What a tap on a square does. Your own, on a day that can still be changed: a check-in flips,
  // and any other kind opens to be entered. Anything else that is filled in is looked at.
  const tapSquare = (uid: string, day: string) => {
    const entry = entryFor(entries, uid, day);
    if (uid === userId && canLog(day, board.days, now, done)) {
      if (daily === 'tick') void put(day, null, null, Boolean(entry));
      else setLogging(day);
    } else if (entry) {
      setLooking({ userId: uid, day });
    }
  };

  const choose = async (uid: string | null) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await nameWinner(idea.id, uid);
      setNaming(false);
      await changed();
    } catch (e) {
      setNaming(false);
      setError(e instanceof Error ? e.message : 'Could not save the winner.');
    } finally {
      setBusy(false);
    }
  };

  // "Add today's" on the idea's card comes here with the box for today's score already open,
  // until it is saved or put away.
  const asked = add && !answered && daily !== 'tick' && openToday && !mineToday ? openToday : null;
  const loggingDay = logging ?? asked;
  const stopLogging = () => {
    setLogging(null);
    setAnswered(true);
  };
  const loggingEntry = loggingDay ? entryFor(entries, userId, loggingDay) : null;

  // The next round: a new idea like this one, with the name counted on, opened on the page that
  // gives it its dates. Those start from how long this round lasted and what it asked for.
  const runAgain = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const next = await addIdea({
        groupId: id,
        listId: idea.list_id,
        title: nextRoundTitle(idea.title),
        link: idea.link ?? undefined,
        note: idea.note ?? undefined,
        userId,
        // Whoever starts the next round is in on it, where the list is one people are in or out on.
        thumbsUp: isToDo(lists.find((l) => l.id === idea.list_id)),
        tags: { takes: idea.takes ?? null, setting: idea.setting ?? null },
        // A photo found by search is only an address, so both rounds can show it. A picture of
        // the idea's own is a file that goes when its idea does, so it is not shared.
        photo: ideaPhoto(idea.photo),
      });
      if (idea.link) void attachPreview(next, idea.link, idea.image_url ?? null).then((saved) => saved && lateChange(id));
      markChanged(id);
      router.replace(`/group/${id}/plan?idea=${next}&days=${board.days.length}&daily=${daily}&tries=${board.tries}` as never);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not start the next round.');
      setBusy(false);
    }
  };
  const lookingEntry = looking ? entryFor(entries, looking.userId, looking.day) : null;

  const header = (day: string) => {
    const date = dateOf(day);
    const isToday = day === today;
    return (
      <View key={day} style={[{ height: HEADING, alignItems: 'center', justifyContent: 'center', borderRadius: 12, backgroundColor: isToday ? colors.today : 'transparent' }, scrolls ? { width: DAY_WIDTH - 4, marginHorizontal: 2 } : { flex: 1, marginHorizontal: 1 }]}>
        <T size={11} weight="extra" color={colors.textMuted}>
          {WEEKDAY_LETTERS[date.getDay()]}
        </T>
        <T size={14} weight={isToday ? 'black' : 'bold'}>
          {date.getDate()}
        </T>
      </View>
    );
  };

  const square = (member: Member, day: string) => {
    const mine = member.user_id === userId;
    const entry = entryFor(entries, member.user_id, day);
    const open = mine && canLog(day, board.days, now, done);
    const future = day > dayKey(now);
    const late = entry ? lateWords(entry) : null;
    const what = entry ? entryWords(daily, entry) : future ? 'not yet' : 'nothing added';
    const says = `${mine ? 'You' : member.name}, ${longDayLabel(dateOf(day))}: ${what}${late ? `, added ${late}` : ''}${open ? (entry ? (daily === 'tick' ? '. Tap to take it back' : '. Tap to change it') : '. Tap to add it') : ''}`;
    const inside = entry ? (
      daily === 'tick' ? (
        <CheckIcon color={colors.good} size={16} />
      ) : (
        <T size={12} weight="extra" lines={1} color={entry.missed ? colors.danger : undefined}>
          {entryWords(daily, entry, true)}
        </T>
      )
    ) : open ? (
      <T size={16} weight="extra" color={colors.link}>
        +
      </T>
    ) : (
      <T size={13} color={colors.textDisabled}>
        {future ? '·' : '–'}
      </T>
    );
    const box = (
      <View
        style={{
          height: SQUARE,
          borderRadius: 12,
          alignItems: 'center',
          justifyContent: 'center',
          borderWidth: 2,
          borderStyle: !entry && open ? 'dashed' : 'solid',
          borderColor: !entry && open ? colors.outline : entry && mine ? colors.button : 'transparent',
          backgroundColor: entry ? (mine ? colors.voteOn : colors.background) : 'transparent',
        }}>
        {inside}
        {/* A dot for an entry added after its day. */}
        {late ? <View style={{ position: 'absolute', top: 3, right: 3, width: 6, height: 6, borderRadius: 3, backgroundColor: colors.accent }} /> : null}
      </View>
    );
    const place = scrolls ? { width: DAY_WIDTH - 4, marginHorizontal: 2 } : { flex: 1, marginHorizontal: 1 };
    return open || entry ? (
      <Pressable key={day} accessibilityRole="button" accessibilityLabel={says} onPress={() => tapSquare(member.user_id, day)} style={({ pressed }) => [place, { opacity: pressed ? 0.6 : 1 }]}>
        {box}
      </Pressable>
    ) : (
      <View key={day} accessible accessibilityLabel={says} style={place}>
        {box}
      </View>
    );
  };

  const grid = (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row' }}>{board.days.map(header)}</View>
      {people.map((member) => (
        <View key={member.user_id} style={{ flexDirection: 'row' }}>
          {board.days.map((day) => square(member, day))}
        </View>
      ))}
    </View>
  );

  return (
    <View style={{ flex: 1 }}>
      <Screen
        footer={
          openToday ? (
            daily === 'tick' ? (
              <Button label={mineToday ? 'You checked in today. Take it back' : 'Check in for today'} kind={mineToday ? 'outline' : 'primary'} onPress={() => void put(openToday, null, null, Boolean(mineToday))} busy={busy && !loggingDay && !naming} />
            ) : (
              <Button label={`${mineToday ? 'Change' : 'Add'} today's ${entryWord(daily)}`} kind={mineToday ? 'outline' : 'primary'} onPress={() => setLogging(openToday)} />
            )
          ) : undefined
        }>
        <TopBar title="Scoreboard" backTo={`/group/${id}`} />
        <Card>
          <View style={{ gap: 2 }}>
            <T size={17} weight="extra">
              {idea.title}
            </T>
            <T size={14} color={colors.textMuted}>
              {idea.planned_for ? formatSpan(idea.planned_for, idea.planned_until, now) : ''}
            </T>
            <T size={14} color={colors.textMuted}>
              {dailyName(daily)}
              {daily === 'tries' ? `, out of ${board.tries}` : ''}
            </T>
          </View>
          <T size={14} weight="extra" color={state === 'running' ? colors.good : colors.textMuted}>
            {done ? 'Done. This is how it ended.' : boardLine(board.days, entries, people.map((m) => m.user_id), now, done)}
          </T>
        </Card>
        <ErrorNote message={error} />

        {idea.winner ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center', borderWidth: 2, borderColor: colors.gold }}>
            <ListIcon name="trophy" size={28} color={colors.text} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={17} weight="black" lines={2}>
                {idea.winner === userId ? 'You won!' : `${winner?.name ?? 'Someone who left'} won`}
              </T>
              <T size={13} color={colors.textMuted}>
                Named by {idea.winner_by ? nameOf(idea.winner_by).replace(/^You$/, 'you') : 'someone'}
                {idea.winner_at ? ` · ${timeAgo(idea.winner_at, now)}` : ''}
              </T>
            </View>
          </Card>
        ) : null}

        <Card style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row' }}>
            {/* Each person's circle, level with their row. The days scroll beside them on a long board. */}
            <View style={{ gap: 6, paddingRight: 8 }}>
              <View style={{ height: HEADING }} />
              {people.map((member) => (
                <View key={member.user_id} style={{ height: SQUARE, justifyContent: 'center' }}>
                  <Avatar name={member.name} color={member.color} photo={member.photo} size={FACE} />
                </View>
              ))}
            </View>
            {scrolls ? (
              <ScrollView ref={days} horizontal showsHorizontalScrollIndicator style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 6 }}>
                {grid}
              </ScrollView>
            ) : (
              <View style={{ flex: 1 }}>{grid}</View>
            )}
          </View>
          <T size={12} color={colors.textMuted}>
            {state === 'closed'
              ? 'The scoreboard is closed, so nothing on it changes now. A dot marks an entry that was added late.'
              : `Tap one of your own squares to ${daily === 'tick' ? 'check in for that day or take it back' : `add your ${entryWord(daily)} for that day or change ${daily === 'tries' ? 'them' : 'it'}`}. A day that went by can still be filled in, and gets a dot to say it was added late.`}
          </T>
        </Card>

        <View style={{ gap: 8 }}>
          <T size={16} weight="black">
            How it stands
          </T>
          <Card style={{ gap: 4, padding: 8 }}>
            {table.map((row) => {
              const member = members.find((m) => m.user_id === row.userId);
              const won = idea.winner === row.userId;
              return (
                <View key={row.userId} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 8, borderRadius: 16, backgroundColor: won ? colors.today : 'transparent' }}>
                  <T size={15} weight="black" color={colors.textMuted} style={{ width: 18 }}>
                    {row.place}
                  </T>
                  <Avatar name={member?.name ?? '?'} color={member?.color ?? colors.line} photo={member?.photo} size={FACE} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <T size={15} weight="extra" lines={1}>
                      {nameOf(row.userId)}
                      {won ? ' · Winner' : ''}
                    </T>
                    <T size={13} color={colors.textMuted} lines={1}>
                      {standingWords(daily, row, board.days.length)}
                    </T>
                  </View>
                  <T size={17} weight="black">
                    {totalWords(daily, row, board.days.length)}
                  </T>
                </View>
              );
            })}
          </Card>
          <T size={13} color={colors.textMuted}>
            {rankWords(daily, board.tries)}
          </T>
          <Button label={idea.winner ? 'Change the winner' : 'Name the winner'} kind="outline" small onPress={() => setNaming(true)} />
          <T size={13} color={colors.textMuted} center>
            Anyone in the group can name the winner, and anyone can change it.
          </T>
        </View>

        {/* Once its last day has gone: the next round, as an idea of its own. */}
        {state === 'late' || state === 'closed' ? (
          <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
            <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
              <T size={16} weight="extra">
                Go again?
              </T>
              <T size={13} color={colors.textMuted}>
                Start the next round as a new idea: {board.days.length} days, scored the same way. This scoreboard stays as it ended.
              </T>
            </View>
            <Button label="Run it again" small onPress={() => void runAgain()} busy={busy && !loggingDay && !naming} />
          </Card>
        ) : null}
      </Screen>

      {loggingDay && daily === 'tries' ? (
        <TriesSheet
          key={loggingDay}
          day={loggingDay}
          now={now}
          most={board.tries}
          entry={loggingEntry}
          busy={busy}
          error={error}
          onSave={async (tries) => {
            if (await put(loggingDay, tries, null, false, tries === null)) stopLogging();
          }}
          onRemove={async () => {
            if (await put(loggingDay, null, null, true)) stopLogging();
          }}
          onClose={stopLogging}
        />
      ) : loggingDay ? (
        <ScoreSheet
          key={loggingDay}
          day={loggingDay}
          now={now}
          entry={loggingEntry}
          busy={busy}
          error={error}
          onSave={async (score, note) => {
            if (await put(loggingDay, score, note)) stopLogging();
          }}
          onRemove={async () => {
            if (await put(loggingDay, null, null, true)) stopLogging();
          }}
          onClose={stopLogging}
        />
      ) : null}

      {looking && lookingEntry ? (
        <Sheet title={`${nameOf(looking.userId)}, ${longDayLabel(dateOf(looking.day))}`} onClose={() => setLooking(null)}>
          <View style={{ gap: 6, paddingHorizontal: 4, paddingBottom: 4 }}>
            <T size={28} weight="black">
              {daily === 'tick' ? 'Checked in' : lookingEntry.missed ? 'Did not get it' : daily === 'tries' ? `${formatScore(lookingEntry.score ?? 0)} ${lookingEntry.score === 1 ? 'try' : 'tries'}` : formatScore(lookingEntry.score ?? 0)}
            </T>
            <T size={14} color={colors.textMuted}>
              {lateWords(lookingEntry) ? `Added ${lateWords(lookingEntry)}, on ${longDayLabel(dateOf(lookingEntry.logged_on))}.` : 'Added on the day.'}
              {lookingEntry.edited_at ? ` It was changed ${timeAgo(lookingEntry.edited_at, now)}.` : ''}
            </T>
            {/* The score stays, since the table is the group's. The words are theirs, and are hidden from whoever blocked them. */}
            {lookingEntry.note ? (
              blockedIds(blocked).has(looking.userId) ? (
                <T size={14} color={colors.textMuted}>
                  {hiddenNoteLine(members.find((m) => m.user_id === looking.userId)?.name)}
                </T>
              ) : (
                <T size={15} weight="medium">
                  {lookingEntry.note}
                </T>
              )
            ) : null}
          </View>
        </Sheet>
      ) : null}

      {naming ? (
        <Sheet title="Who won?" onClose={() => setNaming(false)}>
          <View style={{ gap: 2 }}>
            {table.map((row) => {
              const member = members.find((m) => m.user_id === row.userId);
              const on = idea.winner === row.userId;
              return (
                <Pressable
                  key={row.userId}
                  accessibilityRole="button"
                  accessibilityLabel={`${nameOf(row.userId)}, ${totalWords(daily, row, board.days.length)}${on ? ', the winner now' : ''}`}
                  disabled={busy}
                  onPress={() => void choose(row.userId)}
                  style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 10, borderRadius: 16, borderWidth: 2, borderColor: on ? colors.button : 'transparent', backgroundColor: on ? colors.voteOn : pressed ? colors.background : 'transparent' })}>
                  <Avatar name={member?.name ?? '?'} color={member?.color ?? colors.line} photo={member?.photo} />
                  <T size={16} weight="extra" lines={1} style={{ flex: 1, minWidth: 0 }}>
                    {nameOf(row.userId)}
                  </T>
                  <T size={15} weight="extra" color={colors.textMuted}>
                    {totalWords(daily, row, board.days.length)}
                  </T>
                </Pressable>
              );
            })}
          </View>
          {idea.winner ? <Button label="Nobody yet" kind="ghost" small onPress={() => void choose(null)} disabled={busy} /> : null}
        </Sheet>
      ) : null}
    </View>
  );
}

/**
 * One day on a "fewest tries" board, on a sheet: a button for each number of tries, and one for
 * a day it was not got. One tap saves it. The one that is saved now is marked, and can be taken back.
 */
function TriesSheet({
  day,
  now,
  most,
  entry,
  busy,
  error,
  onSave,
  onRemove,
  onClose,
}: {
  day: string;
  now: Date;
  /** The most tries the board allows. */
  most: number;
  entry: CheckIn | null;
  busy: boolean;
  error: string | null;
  /** The number of tries, or null for a day it was not got. */
  onSave: (tries: number | null) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const date = dateOf(day);
  const label = dayLabel(date, now);
  const words = label === 'Today' || label === 'Yesterday' ? label.toLowerCase() : label;
  const choice = (on: boolean) => ({ borderWidth: 2, borderColor: on ? colors.button : colors.line, backgroundColor: on ? colors.voteOn : colors.card });
  return (
    <Sheet title={`How many tries ${words === 'today' ? 'today' : `on ${words}`}?`} onClose={onClose}>
      <View accessibilityRole="radiogroup" accessibilityLabel="How many tries it took" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {Array.from({ length: most }, (_, i) => i + 1).map((n) => {
          const on = entry !== null && !entry.missed && entry.score === n;
          return (
            <Pressable
              key={n}
              accessibilityRole="radio"
              accessibilityLabel={n === 1 ? '1 try' : `${n} tries`}
              accessibilityState={{ checked: on, disabled: busy }}
              aria-checked={on}
              disabled={busy}
              onPress={() => onSave(n)}
              style={({ pressed }) => [{ width: 52, height: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 }, choice(on)]}>
              <T size={18} weight="black">
                {n}
              </T>
            </Pressable>
          );
        })}
      </View>
      <Pressable
        accessibilityRole="radio"
        accessibilityLabel="Didn't get it"
        accessibilityState={{ checked: Boolean(entry?.missed), disabled: busy }}
        aria-checked={Boolean(entry?.missed)}
        disabled={busy}
        onPress={() => onSave(null)}
        style={({ pressed }) => [{ minHeight: 52, borderRadius: 16, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12, opacity: pressed ? 0.6 : 1 }, choice(Boolean(entry?.missed))]}>
        <T size={16} weight="extra">
          Didn&apos;t get it
        </T>
        <T size={13} color={colors.textMuted}>
          Counts as {most + 1}
        </T>
      </Pressable>
      {day !== dayKey(now) && !entry ? (
        <T size={13} color={colors.textMuted}>
          {longDayLabel(date)} has gone, so this will be marked as added late.
        </T>
      ) : null}
      <ErrorNote message={error} />
      {entry ? <Button label="Take this entry back" kind="ghost" small onPress={onRemove} disabled={busy} /> : null}
    </Sheet>
  );
}

/**
 * The box for one day's score, on a sheet: the number, and a few words to go with it if wanted.
 * A day that has already gone says the entry will be marked as late. An entry that is there can
 * be taken back from here.
 */
function ScoreSheet({
  day,
  now,
  entry,
  busy,
  error,
  onSave,
  onRemove,
  onClose,
}: {
  day: string;
  now: Date;
  entry: CheckIn | null;
  busy: boolean;
  error: string | null;
  onSave: (score: number, note: string | null) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const [typed, setTyped] = useState(entry?.score !== null && entry?.score !== undefined ? String(entry.score) : '');
  const [note, setNote] = useState(entry?.note ?? '');
  const score = parseScore(typed);
  const date = dateOf(day);
  const isToday = day === dayKey(now);
  const label = dayLabel(date, now);
  return (
    <Sheet title={`Your score for ${label === 'Today' || label === 'Yesterday' ? label.toLowerCase() : label}`} onClose={onClose}>
      <Field label="Score" value={typed} onChangeText={setTyped} placeholder="305" kind="number" maxLength={14} autoFocus onSubmit={() => score !== null && onSave(score, note)} />
      {typed.trim() && score === null ? (
        <T size={13} weight="extra" color={colors.danger}>
          That does not look like a number.
        </T>
      ) : null}
      <Field label="A few words (optional)" value={note} onChangeText={setNote} placeholder="New record!" maxLength={NOTE_MAX} />
      {!isToday && !entry ? (
        <T size={13} color={colors.textMuted}>
          {longDayLabel(date)} has gone, so this will be marked as added late.
        </T>
      ) : null}
      <ErrorNote message={error} />
      <Button label={entry ? 'Save the change' : 'Save'} onPress={() => score !== null && onSave(score, note)} disabled={score === null} busy={busy} />
      {entry ? <Button label="Take this entry back" kind="ghost" small onPress={onRemove} disabled={busy} /> : null}
    </Sheet>
  );
}
