import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, BackHandler, Platform, Pressable, View } from 'react-native';

import { ActionIcon } from '@/components/action-icons';
import { useReducedMotion } from '@/components/celebrate';
import { IdeaListSheet, ListFilterSheet, MapCredit, MapIdeaSheet, MapSheet, MapSummary, MapTop, useMapLook, type MapIdea, type MapSide } from '@/components/map-chrome';
import { DayRows, DayTimetable, NearbyIdeas, WhenRow, type DaySummary } from '@/components/map-days';
import { DoneSummary, MapDoneSheet } from '@/components/map-done';
import MapView from '@/components/map-view';
import { Button, ErrorNote, Loading, Screen, T } from '@/components/ui';
import { everyoneIn, fetchDone, fetchGroup, setReaction, takeChanged, type DoneIdea, type GroupData, type Idea } from '@/lib/data';
import { voteAfter, voteOf, withVote } from '@/lib/garden';
import { isToDo, optionsOf } from '@/lib/list-options';
import { mutedIds } from '@/lib/list-mutes';
import { gather, listenToGroup } from '@/lib/live';
import { lookFor } from '@/lib/looks';
import { dayPinIds, dayPins, dayStops, dayWords, isDay, nearbyLine, nearbySomeday, planDay, runPlaces, settledWhen, somedayNearWords, whenChips, type DayRow, type When } from '@/lib/map-days';
import { doneDayWords, doneOnMap, donePins, doneTowns, doneWhere, doneWords, noPlaceDoneWords, recentDone, townsOf } from '@/lib/map-done';
import { filterWords, mapIdeas, noPlaceWords, onMapWords, sheetLine, toPins, waitingWords } from '@/lib/map-pins';
import { cardPicture } from '@/lib/pictures';
import { deviceUsesMiles, distanceWords, NEARBY_KM, openInMaps, openRoute, placeLine, routeRoom, shortArea, type Place } from '@/lib/places';
import { formatSpan, minutesLabel } from '@/lib/plans';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

/** How far in the map opens when it is opened on one idea: near enough to see what is a short walk from it. */
const IDEA_ZOOM = 14.5;
/** How much of the screen's height the sheet may take before what is in it scrolls. */
const SHEET_MOST = 0.5;

type FreeRow = Extract<DayRow<Idea>, { kind: 'free' }>;

/**
 * The map: another way to look at a group's ideas. Every idea that has a place is a daisy where
 * that place is, in the colour of its list. Tapping one brings up its sheet, with the votes, a
 * way to open it in a maps app, and a way to plan it. It sits beside the list on the group's page
 * and replaces nothing: the way back is the arrow at the top.
 *
 * The map also knows when. A row of chips under the back arrow picks every idea, one day, or the
 * ideas with no date. A day shows its plans as numbered stops joined in order of time, with the
 * day as a timetable on the sheet, the free time between plans, and the someday ideas near a
 * stop that the free time could be filled with (src/lib/map-days.ts).
 *
 * The switch at the top turns it to "Things we did": where the group has been. Everything it
 * did that has a place is a green pin with a tick, with a glow behind them that is brighter
 * where more was done, and the sheet lists the most recent (src/lib/map-done.ts).
 *
 * The places are the ones the ideas already keep. Nothing is looked up to show them, the map
 * never asks where anyone is, and it draws no routes: getting there is the maps app's job, and
 * every distance said here is a straight line.
 *
 * `?idea=` opens it on one idea, with that idea chosen. `?day=` opens it on one day. `?did=1`
 * opens it on "Things we did", which is how the page of that name gets here.
 */
export default function MapScreen() {
  const { colors, dark } = useTheme();
  const look = useMapLook();
  const { id, idea: openOn, day: openDay, did: openDone } = useLocalSearchParams<{ id: string; idea?: string; day?: string; did?: string }>();
  const { userId } = useSession();
  const reduced = useReducedMotion();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState<string | null>(openOn ?? null);
  // What the "when" row is set to: every idea, one day, or the ideas with no date.
  const [when, setWhen] = useState<When>(openDay ?? 'all');
  // The stretch of free time whose nearby ideas are on show, if one is.
  const [near, setNear] = useState<string | null>(null);
  // The lists left off the map. Null until the group has loaded: it starts as the lists this person has muted.
  const [hidden, setHidden] = useState<ReadonlySet<string> | null>(null);
  /** True while an answer is being saved. */
  const [busy, setBusy] = useState(false);
  /** The map could not be drawn on this device, or its tiles could not be reached. */
  const [failed, setFailed] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // How far the buttons at the top reach down, and how tall the sheet is: the map keeps its pins clear of both.
  const [topEdge, setTopEdge] = useState(0);
  const [sheetHeight, setSheetHeight] = useState(0);
  const [fit, setFit] = useState(0);
  // Which sheet is open over the map, if one is.
  const [over, setOver] = useState<'lists' | 'unplaced' | 'placed' | null>(null);
  // Whether this device says distances in miles.
  const [miles] = useState(() => deviceUsesMiles());
  // Which side of the switch is on show: the group's ideas, or the things it did.
  const [side, setSide] = useState<MapSide>(openDone ? 'done' : 'ideas');
  // The things the group did. They are only read once that side is looked at. Null until then.
  const [done, setDone] = useState<DoneIdea[] | null>(null);
  const [doneFailed, setDoneFailed] = useState(false);

  const tellRef = useRef<() => void>(() => {});
  // The side on show, for the reading below to go by.
  const sideRef = useRef<MapSide>(openDone ? 'done' : 'ideas');

  const loadDone = useCallback(async () => {
    if (!id) return;
    try {
      setDone(await fetchDone(id));
      setDoneFailed(false);
    } catch {
      setDoneFailed(true);
    }
  }, [id]);

  const load = useCallback(async () => {
    if (!id) return null;
    // What the group did is kept fresh too while that side is on show.
    if (sideRef.current === 'done') void loadDone();
    try {
      const g = await fetchGroup(id);
      setGroup(g);
      // Muted lists stay off the map until this person asks for them, as they stay out of everything else.
      if (g) setHidden((was) => was ?? mutedIds(g.mutedLists));
      setNow(new Date());
      setError(null);
      return g;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load the group.');
      return null;
    }
  }, [id, loadDone]);

  // Live updates, on the channel this screen shares with the group's page underneath it: a place
  // or a plan added by someone else appears without leaving the map.
  useEffect(() => {
    if (!supabase || !id) return;
    const reload = gather(() => void load());
    const live = listenToGroup(supabase, id, reload.ask);
    tellRef.current = live.tell;
    return () => {
      tellRef.current = () => {};
      reload.cancel();
      live.stop();
    };
  }, [id, load]);

  // Reload when the screen comes back into view, and every 20 seconds as a safety net.
  useFocusEffect(
    useCallback(() => {
      void load().then(() => {
        // A screen opened from here (a place added, a date) may have changed the group.
        if (id && takeChanged(id)) tellRef.current();
      });
      const timer = setInterval(() => void load(), 20000);
      const back = AppState.addEventListener('change', (state) => {
        if (state === 'active') void load();
      });
      return () => {
        clearInterval(timer);
        back.remove();
      };
    }, [id, load]),
  );

  // The phone's back button and the Escape key put away whatever is open before they leave the map.
  const somethingOpen = over !== null || selected !== null || near !== null;
  useEffect(() => {
    if (!somethingOpen) return;
    const putAway = () => {
      if (over) setOver(null);
      else if (selected) setSelected(null);
      else setNear(null);
    };
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      putAway();
      return true;
    });
    // A sheet over the map listens for Escape itself.
    if (Platform.OS !== 'web' || typeof document === 'undefined' || over) return () => back.remove();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') putAway();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      back.remove();
      document.removeEventListener('keydown', onKey);
    };
  }, [somethingOpen, over, selected]);

  const backToList = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));
  // "Things we did" is where the map was opened from when it was opened on that side: then it is a step back, not a new page.
  const toDone = () => (openDone && router.canGoBack() ? router.back() : router.push(`/group/${id}/done` as never));

  if (group === undefined && !error) return <Loading />;
  if (group === undefined) {
    return (
      <Screen
        footer={
          <>
            <Button label="Try again" onPress={() => void load()} />
            <Button label="Back to the list" kind="ghost" small onPress={backToList} />
          </>
        }>
        <T size={26} weight="black">
          Could not load the map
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

  const go = (page: string) => router.push(`/group/${group.id}/${page}` as never);
  const off = hidden ?? mutedIds(group.mutedLists);
  const muted = mutedIds(group.mutedLists);
  const shown = group.ideas.filter((idea) => !off.has(idea.list_id));
  const { placed, unplaced } = mapIdeas(shown);
  const listOf = (idea: Pick<Idea, 'list_id'>) => group.lists.find((l) => l.id === idea.list_id);
  const lookOf = (idea: Pick<Idea, 'list_id'>) => {
    const at = group.lists.findIndex((l) => l.id === idea.list_id);
    return lookFor(at === -1 ? null : group.lists[at], Math.max(0, at));
  };
  const nameOf = (uid: string | null) => (uid === userId ? 'you' : (group.members.find((m) => m.user_id === uid)?.name ?? 'someone'));

  // What the "when" row offers, and what it is set to. A day whose plans have all gone is let go of.
  const chips = whenChips(shown, now);
  const at = settledWhen(when, chips);
  const day = isDay(at) ? planDay(shown, at, now, miles) : null;
  // The stretch of free time whose nearby ideas are on show, and those ideas.
  const nearRow = day && near ? (day.rows.find((row): row is FreeRow => row.kind === 'free' && row.key === near) ?? null) : null;
  const nearTo = nearRow?.before.place ?? null;
  const nearby = (stop: Place | null) => (stop ? nearbySomeday(stop, shown, group.reactions, (idea) => optionsOf(listOf(idea)).dates) : []);
  const offered = nearby(nearTo);

  // What is on the map: everything, the ideas with no date, or a day's stops among dots.
  const undated = placed.filter((p) => !p.idea.planned_for);
  const onMap = at === 'someday' ? undated : placed;
  const pins = day ? dayPins(day, placed, group.lists, now, new Set(offered.map((found) => found.idea.id))) : toPins(onMap, group.lists, now);
  // What the map is fitted to: a day's stops, or the stop and the ideas round it, or everything.
  const fitIds = nearRow ? [nearRow.before.idea.id, ...offered.map((found) => found.idea.id)] : day ? dayPinIds(day) : null;

  // The other side of the switch: everything the group did that has a place, whatever list it was on.
  const onDone = side === 'done';
  const did = doneOnMap(done ?? []);
  const towns = townsOf(did.placed.map((p) => p.place));
  const donePinned = donePins(did.placed, group.lists);
  const chosenDone = onDone && selected ? (did.placed.find((p) => p.idea.id === selected) ?? null) : null;
  const shownPins = onDone ? donePinned : pins;

  const pickSide = (next: MapSide) => {
    if (next === side) return;
    sideRef.current = next;
    setSide(next);
    setSelected(null);
    setNear(null);
    setOver(null);
    // What is on the map has changed, so it is brought into view.
    setFit((n) => n + 1);
    if (next === 'done') void loadDone();
  };

  const pickWhen = (next: When) => {
    setWhen(next);
    setSelected(null);
    setNear(null);
    // What is on the map has changed, so it is brought into view.
    setFit((n) => n + 1);
  };

  // The sheet is for the chosen idea while it is on the map. One whose list has since been filtered out is let go.
  const chosen = !onDone && selected ? (placed.find((p) => p.idea.id === selected) ?? null) : null;
  const about = (idea: Idea, place: Place): MapIdea => {
    const list = listOf(idea);
    const votes = group.reactions.filter((r) => r.idea_id === idea.id);
    const mine = voteOf(idea.id, userId, group.reactions);
    const answered = new Set(votes.filter((r) => r.emoji === '👍' || r.emoji === '👎').map((r) => r.user_id));
    return {
      id: idea.id,
      title: idea.title,
      picture: cardPicture(idea),
      look: lookOf(idea),
      listName: list?.name ?? null,
      line: sheetLine(placeLine(place, idea.title), nameOf(idea.added_by)),
      toDo: isToDo(list, idea.planned_for),
      ups: new Set(votes.filter((r) => r.emoji === '👍').map((r) => r.user_id)).size,
      mine: mine === 1 ? 'in' : mine === 2 ? 'eh' : null,
      waiting: waitingWords(group.members.filter((m) => !answered.has(m.user_id)).length, everyoneIn(idea.id, group.members, group.reactions), group.members.length),
      planned: idea.planned_for ? formatSpan(idea.planned_for, idea.planned_until, now) : null,
      canDate: optionsOf(list).dates,
    };
  };

  // "I'm in" or "Eh". The sheet answers at once, and the answer is saved behind it. Tapping the
  // answer already given takes it back.
  const vote = async (tapped: 'in' | 'eh') => {
    if (!chosen || busy) return;
    setBusy(true);
    const number = tapped === 'in' ? 1 : 2;
    const answer = voteAfter(voteOf(chosen.idea.id, userId, group.reactions), number);
    setGroup({ ...group, reactions: withVote(group.reactions, chosen.idea.id, userId, answer) });
    try {
      await setReaction(group.id, chosen.idea.id, userId, tapped === 'in' ? '👍' : '👎', answer !== 0);
      await load();
      tellRef.current();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save your answer.');
      // Back to what is really saved.
      void load();
    } finally {
      setBusy(false);
    }
  };

  // A plan's row in the timetable: one with a place is chosen on the map, and one without opens its own page.
  const openStop = (ideaId: string) => (placed.some((p) => p.idea.id === ideaId) ? setSelected(ideaId) : go(`comments?idea=${ideaId}`));

  const counts: Record<string, number> = {};
  for (const idea of group.ideas) if (mapIdeas([idea]).placed.length > 0) counts[idea.list_id] = (counts[idea.list_id] ?? 0) + 1;
  // Opened on one idea, the map starts there. Opened on a day, it starts wherever shows that day's stops.
  const start = openOn && !openDay ? (mapIdeas(group.ideas).placed.find((p) => p.idea.id === openOn)?.place ?? null) : null;
  const drawn = size !== null && reduced !== null && hidden !== null && !failed;
  const listed = (ideas: Idea[], line: (idea: Idea) => string | null) => ideas.map((idea) => ({ id: idea.id, title: idea.title, line: line(idea), look: lookOf(idea) }));
  // The ideas "Add places" lists: on "Someday" only the ones with no date, since those are what that view is about.
  const toPlace = at === 'someday' ? unplaced.filter((idea) => !idea.planned_for) : unplaced;
  // The days with plans, and "Someday", as rows on the sheet for "All".
  const dayRows: DaySummary[] = chips
    .filter((chip) => chip.count !== null)
    .map((chip) => ({ when: chip.when, label: chip.label, count: chip.count ?? 0, today: chip.label === 'Today', words: chip.when === 'someday' ? 'No date yet' : dayWords(dayStops(shown, chip.when, now)) }));
  const most = size ? size.height * SHEET_MOST : undefined;

  const closeX = (label: string, onPress: () => void) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={6}
      style={({ pressed }) => ({ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, opacity: pressed ? 0.7 : 1 })}>
      <ActionIcon name="close" size={18} color={colors.textMuted} />
    </Pressable>
  );
  const heading = (title: string, line: string | null, end?: ReactNode) => (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={18} weight="black" lines={2}>
          {title}
        </T>
        {line ? (
          <T size={13} color={colors.textMuted}>
            {line}
          </T>
        ) : null}
      </View>
      {end}
    </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center' }}>
      {/* A phone-width column, like every other page. The map fills it, edge to edge and under the clock and battery. */}
      <View style={{ flex: 1, width: '100%', maxWidth: 480, overflow: 'hidden' }} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {drawn ? (
          <MapView
            pins={shownPins}
            selected={(onDone ? chosenDone?.idea.id : chosen?.idea.id) ?? null}
            dark={dark}
            look={look}
            still={reduced}
            padding={{ top: topEdge, bottom: sheetHeight, left: 0, right: 0 }}
            start={start ? { lat: start.lat, lng: start.lng, zoom: IDEA_ZOOM } : null}
            fit={fit}
            fitIds={onDone ? null : fitIds}
            // With one day on show nothing is gathered into a count: each stop is wanted by its number.
            apart={!onDone && day !== null}
            lines={onDone ? undefined : day?.lines}
            circle={!onDone && nearTo ? { lat: nearTo.lat, lng: nearTo.lng, km: NEARBY_KM } : null}
            // The glow behind the things done: one spot for each, all counted the same.
            glow={onDone ? donePinned.map((pin) => ({ lat: pin.lat, lng: pin.lng })) : undefined}
            label={onDone ? `A map of the things ${group.name} did` : `A map of the ideas in ${group.name}`}
            listLabel={onDone ? 'Things you did, on the map' : undefined}
            onSelect={async (pin) => setSelected(pin)}
            onFailed={async () => setFailed(true)}
            // In the phone app the map is a web view, which is given the column's exact size and does not scroll.
            dom={{ style: { width: size.width, height: size.height }, scrollEnabled: false }}
          />
        ) : null}
        {failed ? (
          <View style={{ position: 'absolute', left: 24, right: 24, top: topEdge + 40, gap: 6 }}>
            <T size={22} weight="black">
              The map couldn&apos;t load
            </T>
            <T weight="medium" color={colors.textMuted}>
              It needs the internet, and a kind of drawing this device or browser may not have started. {onDone ? 'The things you did are still here, in the list below.' : 'Your ideas and their places are still here, in the list below.'}
            </T>
          </View>
        ) : null}

        <MapTop onBack={backToList} onFit={shownPins.length > 0 && !failed ? () => setFit((n) => n + 1) : undefined} onHeight={setTopEdge} side={side} onSide={pickSide}>
          {/* "Things we did" has no "when" row: it is everything, whenever it was done. */}
          {onDone ? null : (
            <WhenRow chips={chips} when={at} onPick={pickWhen} filter={filterWords(group.lists, off)} filtered={group.lists.some((l) => off.has(l.id))} onFilter={group.lists.length > 1 ? () => setOver('lists') : undefined} />
          )}
        </MapTop>
        {error ? (
          <View style={{ position: 'absolute', left: 16, right: 16, top: topEdge + 10 }}>
            <ErrorNote message={error} />
          </View>
        ) : null}

        {/* The credit sits just above the sheet, wherever the sheet's top is. */}
        {failed ? null : <MapCredit style={{ position: 'absolute', left: 8, bottom: sheetHeight + 8, maxWidth: '80%' }} />}

        {onDone && chosenDone ? (
          <MapSheet most={most} onHeight={setSheetHeight}>
            <MapDoneSheet
              thing={{
                id: chosenDone.idea.id,
                title: chosenDone.idea.title,
                picture: cardPicture(chosenDone.idea),
                look: lookOf(chosenDone.idea),
                listName: listOf(chosenDone.idea)?.name ?? null,
                when: doneDayWords(chosenDone.idea.done_at, now),
                where: doneWhere(chosenDone.place, chosenDone.idea.title),
                note: chosenDone.idea.note ?? null,
              }}
              onMaps={() => openInMaps(chosenDone.place)}
              onShare={() => go(`share?idea=${chosenDone.idea.id}`)}
              onAll={toDone}
              onClose={() => setSelected(null)}
            />
          </MapSheet>
        ) : onDone ? (
          <MapSheet most={most} onHeight={setSheetHeight}>
            {done === null ? (
              <DoneSummary
                title={doneFailed ? 'Could not load the things you did' : 'Looking for the things you did'}
                line={doneFailed ? 'Check your connection, then try again.' : null}
                rows={[]}
                note={null}
                onPick={setSelected}
                onRetry={doneFailed ? () => void loadDone() : undefined}
              />
            ) : (
              <DoneSummary
                title={doneWords(did.placed.length, doneTowns(towns))}
                line={
                  did.placed.length > 0
                    ? failed
                      ? null
                      : 'The brighter the glow, the more you did there'
                    : done.length > 0
                      ? 'The things you did have no place, so there is nothing to show here.'
                      : 'When a plan happens, tap "We did it". If it has a place, it shows up here.'
                }
                rows={recentDone(did.placed, towns, group.lists, now)}
                note={did.placed.length > 0 ? noPlaceDoneWords(did.unplaced) : null}
                onPick={setSelected}
                onAll={done.length > 0 ? toDone : undefined}
              />
            )}
          </MapSheet>
        ) : chosen ? (
          <MapSheet most={most} onHeight={setSheetHeight}>
            <MapIdeaSheet
              idea={about(chosen.idea, chosen.place)}
              busy={busy}
              onVote={(answer) => void vote(answer)}
              onMaps={() => openInMaps(chosen.place)}
              onPlan={() => go(`plan?idea=${chosen.idea.id}`)}
              onOpen={() => go(`comments?idea=${chosen.idea.id}`)}
              onClose={() => setSelected(null)}
            />
          </MapSheet>
        ) : day && nearRow && nearTo ? (
          // The someday ideas near the stop before a stretch of free time.
          <MapSheet
            most={most}
            onHeight={setSheetHeight}
            head={heading(
              nearRow.label,
              `Someday ideas within ${distanceWords(NEARBY_KM, miles)} of ${nearTo.name}`,
              closeX(`Back to ${day.today ? 'today' : 'the day'}`, () => {
                setNear(null);
                setFit((n) => n + 1);
              }),
            )}>
            <NearbyIdeas
              ideas={offered}
              line={(found) => nearbyLine(found, group.members, group.reactions, miles)}
              color={(found) => lookOf(found.idea).color}
              foot={`Plan it opens the date page set to ${day.today ? 'today' : 'that day'}, after ${minutesLabel(nearRow.from)}.`}
              onPlan={(ideaId) => go(`plan?idea=${ideaId}&day=${day.key}&time=${nearRow.from}`)}
              onOpen={(ideaId) => setSelected(ideaId)}
            />
          </MapSheet>
        ) : day ? (
          <MapSheet most={most} onHeight={setSheetHeight} head={heading(day.title, day.line)}>
            <DayTimetable
              plan={day}
              most={routeRoom()}
              near={(row) => somedayNearWords(nearby(row.before.place).length, row.part)}
              onStop={openStop}
              onAddPlace={(ideaId) => go(`edit?idea=${ideaId}&place=1`)}
              onShowNear={(row) => {
                setNear(row.key);
                setFit((n) => n + 1);
              }}
              onOpenRun={(run) => openRoute(runPlaces(day.runs[run]))}
            />
          </MapSheet>
        ) : (
          <MapSheet most={most} onHeight={setSheetHeight}>
            <MapSummary
              title={at === 'someday' ? (undated.length === 1 ? '1 someday idea on the map' : `${undated.length} someday ideas on the map`) : onMapWords(placed.length)}
              line={noPlaceWords(toPlace.length)}
              hint={failed || onMap.length === 0 || (at === 'all' && dayRows.length > 0) ? null : 'Tap a daisy with a number to move in. Tap a daisy to see the idea.'}
              onAdd={toPlace.length > 0 ? () => setOver('unplaced') : undefined}
              onList={onMap.length > 0 ? () => setOver('placed') : undefined}>
              {at === 'all' && dayRows.length > 0 ? <DayRows rows={dayRows} onPick={pickWhen} /> : null}
            </MapSummary>
          </MapSheet>
        )}

        {over === 'lists' ? (
          <ListFilterSheet
            rows={group.lists.map((l, i) => ({ id: l.id, name: l.name, look: lookFor(l, i), count: counts[l.id] ?? 0, muted: muted.has(l.id) }))}
            hidden={off}
            onChange={(next) => {
              setHidden(next);
              // What is on the map has changed, so it is all brought back into view.
              setFit((n) => n + 1);
            }}
            onClose={() => setOver(null)}
          />
        ) : null}
        {over === 'unplaced' ? (
          <IdeaListSheet
            title="Ideas with no place yet"
            about="Tap one to say where it is."
            rows={listed(toPlace, (idea) => listOf(idea)?.name ?? null)}
            onPick={(ideaId) => {
              setOver(null);
              go(`edit?idea=${ideaId}&place=1`);
            }}
            onClose={() => setOver(null)}
          />
        ) : null}
        {over === 'placed' ? (
          <IdeaListSheet
            title={onMapWords(onMap.length)}
            about={null}
            rows={onMap.map(({ idea, place }) => ({ id: idea.id, title: idea.title, line: place.name === idea.title ? shortArea(place.area) || null : [place.name, shortArea(place.area)].filter(Boolean).join(' · '), look: lookOf(idea) }))}
            onPick={(ideaId) => {
              setOver(null);
              setSelected(ideaId);
            }}
            onClose={() => setOver(null)}
          />
        ) : null}
      </View>
    </View>
  );
}
