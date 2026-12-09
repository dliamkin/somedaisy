import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, BackHandler, Platform, View } from 'react-native';

import { useReducedMotion } from '@/components/celebrate';
import { IdeaListSheet, ListFilterSheet, MapCredit, MapIdeaSheet, MapSheet, MapSummary, MapTop, type MapIdea } from '@/components/map-chrome';
import MapView from '@/components/map-view';
import { Button, ErrorNote, Loading, Screen, T } from '@/components/ui';
import { everyoneIn, fetchGroup, setReaction, takeChanged, type GroupData, type Idea } from '@/lib/data';
import { voteAfter, voteOf, withVote } from '@/lib/garden';
import { isToDo, optionsOf } from '@/lib/list-options';
import { mutedIds } from '@/lib/list-mutes';
import { gather, listenToGroup } from '@/lib/live';
import { lookFor } from '@/lib/looks';
import { filterWords, mapIdeas, noPlaceWords, onMapWords, sheetLine, toPins, waitingWords } from '@/lib/map-pins';
import { cardPicture } from '@/lib/pictures';
import { openInMaps, placeLine, shortArea, type Place } from '@/lib/places';
import { formatSpan } from '@/lib/plans';
import { useSession } from '@/lib/session';
import { supabase } from '@/lib/supabase';
import { useTheme } from '@/lib/theme';

/** How far in the map opens when it is opened on one idea: near enough to see what is a short walk from it. */
const IDEA_ZOOM = 14.5;

/**
 * The map: another way to look at a group's ideas. Every idea that has a place is a daisy where
 * that place is, in the colour of its list. Tapping one brings up its sheet, with the votes, a
 * way to open it in a maps app, and a way to plan it. It sits beside the list on the group's page
 * and replaces nothing: the way back is the arrow at the top.
 *
 * The places are the ones the ideas already keep. Nothing is looked up to show them, the map
 * never asks where anyone is, and it draws no routes: getting there is the maps app's job.
 *
 * `?idea=` opens it on one idea, with that idea chosen.
 */
export default function MapScreen() {
  const { colors, dark } = useTheme();
  const { id, idea: openOn } = useLocalSearchParams<{ id: string; idea?: string }>();
  const { userId } = useSession();
  const reduced = useReducedMotion();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  const [selected, setSelected] = useState<string | null>(openOn ?? null);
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

  const tellRef = useRef<() => void>(() => {});

  const load = useCallback(async () => {
    if (!id) return null;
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
  }, [id]);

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
  const somethingOpen = over !== null || selected !== null;
  useEffect(() => {
    if (!somethingOpen) return;
    const putAway = () => {
      if (over) setOver(null);
      else setSelected(null);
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
  }, [somethingOpen, over]);

  const backToList = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));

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
  const { placed, unplaced } = mapIdeas(group.ideas, off);
  const pins = toPins(placed, group.lists, now);
  const lookOf = (idea: Idea) => {
    const at = group.lists.findIndex((l) => l.id === idea.list_id);
    return lookFor(at === -1 ? null : group.lists[at], Math.max(0, at));
  };
  const nameOf = (uid: string | null) => (uid === userId ? 'you' : (group.members.find((m) => m.user_id === uid)?.name ?? 'someone'));

  // The sheet is for the chosen idea while it is on the map. One whose list has since been filtered out is let go.
  const chosen = selected ? (placed.find((p) => p.idea.id === selected) ?? null) : null;
  const about = (idea: Idea, place: Place): MapIdea => {
    const list = group.lists.find((l) => l.id === idea.list_id);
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

  const counts: Record<string, number> = {};
  for (const idea of group.ideas) if (mapIdeas([idea]).placed.length > 0) counts[idea.list_id] = (counts[idea.list_id] ?? 0) + 1;
  const start = openOn ? (mapIdeas(group.ideas).placed.find((p) => p.idea.id === openOn)?.place ?? null) : null;
  const drawn = size !== null && reduced !== null && hidden !== null && !failed;
  const listed = (ideas: Idea[], line: (idea: Idea) => string | null) => ideas.map((idea) => ({ id: idea.id, title: idea.title, line: line(idea), look: lookOf(idea) }));

  return (
    <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center' }}>
      {/* A phone-width column, like every other page. The map fills it, edge to edge and under the clock and battery. */}
      <View style={{ flex: 1, width: '100%', maxWidth: 480, overflow: 'hidden' }} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
        {drawn ? (
          <MapView
            pins={pins}
            selected={chosen?.idea.id ?? null}
            dark={dark}
            look={{ disc: colors.white, centre: colors.daisyCenter, ring: colors.button, onRing: colors.onButton, badge: colors.text, onBadge: colors.background, badgeEdge: colors.background, shadow: colors.shadowStrong }}
            still={reduced}
            padding={{ top: topEdge, bottom: sheetHeight, left: 0, right: 0 }}
            start={start ? { lat: start.lat, lng: start.lng, zoom: IDEA_ZOOM } : null}
            fit={fit}
            label={`A map of the ideas in ${group.name}`}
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
              It needs the internet, and a kind of drawing this device or browser may not have started. Your ideas and their places are still here, in the list below.
            </T>
          </View>
        ) : null}

        <MapTop
          onBack={backToList}
          onFit={pins.length > 0 && !failed ? () => setFit((n) => n + 1) : undefined}
          filter={filterWords(group.lists, off)}
          filtered={group.lists.some((l) => off.has(l.id))}
          onFilter={group.lists.length > 1 ? () => setOver('lists') : undefined}
          onHeight={setTopEdge}
        />
        {error ? (
          <View style={{ position: 'absolute', left: 16, right: 16, top: topEdge + 10 }}>
            <ErrorNote message={error} />
          </View>
        ) : null}

        {/* The credit sits just above the sheet, wherever the sheet's top is. */}
        {failed ? null : <MapCredit style={{ position: 'absolute', left: 8, bottom: sheetHeight + 8, maxWidth: '80%' }} />}

        <MapSheet onHeight={setSheetHeight}>
          {chosen ? (
            <MapIdeaSheet
              idea={about(chosen.idea, chosen.place)}
              busy={busy}
              onVote={(answer) => void vote(answer)}
              onMaps={() => openInMaps(chosen.place)}
              onPlan={() => go(`plan?idea=${chosen.idea.id}`)}
              onOpen={() => go(`comments?idea=${chosen.idea.id}`)}
              onClose={() => setSelected(null)}
            />
          ) : (
            <MapSummary
              title={onMapWords(placed.length)}
              line={noPlaceWords(unplaced.length)}
              hint={failed || placed.length === 0 ? null : 'Tap a daisy with a number to move in. Tap a daisy to see the idea.'}
              onAdd={unplaced.length > 0 ? () => setOver('unplaced') : undefined}
              onList={placed.length > 0 ? () => setOver('placed') : undefined}
            />
          )}
        </MapSheet>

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
            rows={listed(unplaced, (idea) => group.lists.find((l) => l.id === idea.list_id)?.name ?? null)}
            onPick={(ideaId) => {
              setOver(null);
              go(`edit?idea=${ideaId}&place=1`);
            }}
            onClose={() => setOver(null)}
          />
        ) : null}
        {over === 'placed' ? (
          <IdeaListSheet
            title={onMapWords(placed.length)}
            about={null}
            rows={placed.map(({ idea, place }) => ({ id: idea.id, title: idea.title, line: place.name === idea.title ? shortArea(place.area) || null : [place.name, shortArea(place.area)].filter(Boolean).join(' · '), look: lookOf(idea) }))}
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
