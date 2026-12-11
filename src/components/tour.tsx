import { router, usePathname } from 'expo-router';
import { lazy, Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentRef } from 'react';
import { Animated, BackHandler, Easing, Keyboard, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LOOKS } from '@/lib/covers';
import { useSession } from '@/lib/session';
import { shortcutsFor } from '@/lib/shortcuts';
import { avatarColors, useTheme } from '@/lib/theme';
import {
  BACK_A_STEP,
  endingFor,
  ENDINGS,
  KEEP_GOING,
  PRACTICE_BUTTONS,
  PRACTICE_IDEAS,
  PRACTICE_ME,
  practiceCard,
  practiceCompletion,
  practiceDays,
  practiceFriends,
  practiceLook,
  tourIsDue,
  useTour,
  type Move,
  type Practice,
  type PracticeIdea,
} from '@/lib/tour';
import type { MapMove } from '@/lib/tour-map';
import type { PollMove } from '@/lib/tour-poll';
import { upNext } from '@/lib/up-next';
import { faceOf, MENU_BAR, MORE_TO_TRY, offered, ROUND_CARDS, roundSays, sittingAfter, sittingCanGoBack, sittingStart, stepsCount, type RoundName, type Sitting, type SittingMove } from '@/lib/tour-rounds';

import { ActionIcon } from './action-icons';
import { AvatarStack } from './avatar-stack';
import { PopIn, SlideIn, useReducedMotion } from './celebrate';
import { Cover } from './cover';
import { BackIcon, CheckIcon, Daisy, ForwardIcon } from './daisy';
import { IdeaCard, type CardButton } from './idea-card';
import { ListTile } from './list-tile';
import { Shortcuts } from './shortcuts';
import { YouDidIt } from './together';
import { Glow, NATIVE, nothing, RING, RING_GAP, RING_OFF, RING_ROOM, RING_SPREAD, SHORT, ShowContext, TapLine, type Person, type Spot } from './tour-bits';
import { MapScene } from './tour-map';
import { PollFoot, pollHasFoot, PollScene } from './tour-poll';
import { Button, Card, Chip, CircleButton, GUTTER, T } from './ui';
import { UpNext } from './up-next';

// The pretend group's garden is the real garden, whose drawing code is large. It is fetched when
// the round reaches it, and not with the first page of the website. The same goes for the
// pretend group's map, which is the real map.
const PracticeGarden = lazy(() => import('./tour-garden'));
const PracticeMap = lazy(() => import('./tour-map-view'));

/**
 * The tutorial, over whatever screen is open: by itself for someone who has just picked their
 * name for the first time, and when it is asked for from the account screen. Nothing at all
 * otherwise.
 *
 * It is drawn inside the app, not as a screen of its own, so it has to be placed last in the
 * app's outermost box, after the screens it covers. Being over the screens rather than one of
 * them is what lets a newcomer who came by an invite link land in their group underneath it.
 */
export function Tour() {
  const { mark, ready, asked, close } = useTour();
  const { ready: known, profile } = useSession();
  if (!asked && !(ready && known && tourIsDue(mark, Boolean(profile)))) return null;
  return <PracticeRound asked={asked} onClose={close} />;
}

/**
 * The tutorial itself: three practice rounds, one on show at a time (src/lib/tour-rounds.ts).
 * A newcomer is put straight into the first, the basics. Someone who asked for the tutorial gets
 * a page that offers all three. The last page of a round offers the others, under "More to try".
 *
 * In a round, the words at the top say what the step is and name the one button to tap. That
 * button glows, and tapping it is what moves the round on: there is no "Next". The buttons are
 * the app's own, with the words they have in a real group, so what is learned here is found
 * again there. What they are on is the app's own too: an idea is on the app's own card
 * (`IdeaCard`) and its plan under the app's own "Up next", a poll is drawn by the pieces of a
 * poll's page, and the map is the map. So a round looks like a group's page whatever that comes
 * to look like.
 *
 * "Skip" at the top leaves a round from any step: back to the page that offered it, and out of
 * the tutorial when there is none. The Escape key leaves the tutorial. The back arrow beside
 * "Skip", which is the app's own, goes to the step before, and from a round's first step to the
 * page that offered it. The phone's back button does the same, and leaves the tutorial where the
 * arrow has nowhere to go.
 *
 * The last step of the basics is the garden, and the last of the practice map is the map. Each
 * fills the round from the words down, with the button that leaves it pinned under it.
 */
function PracticeRound({ asked, onClose }: { asked: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const compact = height < SHORT;
  const reduced = useReducedMotion();
  const path = usePathname();
  const page = useRef<ComponentRef<typeof ScrollView>>(null);
  const { profile } = useSession();
  // Where the tutorial is: the page on show, and each round's own place.
  const [sitting, setSitting] = useState<Sitting>(() => sittingStart(asked));
  // One moment for the whole tutorial, so the days on offer do not change under a finger.
  const [now] = useState(() => new Date());
  const [shown] = useState(() => new Animated.Value(0));
  // "Eh" was tapped where "I'm in" was asked for. It is a fair answer, so the round says so.
  const [nudged, setNudged] = useState(false);

  // A newcomer has just typed their name, and the keyboard would otherwise stay up over the round.
  useEffect(() => {
    Keyboard.dismiss();
  }, []);

  useEffect(() => {
    // Wait to hear whether the person wants less motion. Those who do get the round in place at once.
    if (reduced === null) return;
    if (reduced) {
      shown.setValue(1);
      return;
    }
    const run = Animated.timing(shown, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    run.start();
    return () => run.stop();
  }, [reduced, shown]);

  const go = useCallback((step: SittingMove) => {
    setNudged(false);
    setSitting((was) => sittingAfter(was, step));
  }, []);
  // A tap inside the round of that name.
  const move = useCallback((tap: Move) => go({ do: 'basics', tap }), [go]);
  const pollMove = useCallback((tap: PollMove) => go({ do: 'poll', tap }), [go]);
  const mapMove = useCallback((tap: MapMove) => go({ do: 'map', tap }), [go]);

  const backable = sittingCanGoBack(sitting);
  // "Skip" goes back to the page that offered this round. With no such page it leaves the tutorial.
  const leaves = sittingAfter(sitting, { do: 'leave' }) !== sitting;
  const leave = () => (leaves ? go({ do: 'leave' }) : onClose());

  useEffect(() => {
    // The phone's back button undoes a step, and leaves the tutorial where there is nothing to undo.
    const press = BackHandler.addEventListener('hardwareBackPress', () => {
      if (backable) go({ do: 'back' });
      else onClose();
      return true;
    });
    if (Platform.OS !== 'web' || typeof document === 'undefined') return () => press.remove();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      press.remove();
      document.removeEventListener('keydown', onKey);
    };
  }, [backable, go, onClose]);

  const { on } = sitting;
  const practice = sitting.basics;
  // Where the round on show is. Null for the two that are not.
  const at = on === 'basics' ? practice.at : null;
  const pollAt = on === 'poll' ? sitting.poll.at : null;
  const mapAt = on === 'map' ? sitting.map.at : null;

  // The pretend group: the newcomer as they just made themselves, and two friends in other colours.
  const me: Person = { user_id: PRACTICE_ME, name: profile?.name ?? 'You', color: profile?.color ?? avatarColors[0], photo: profile?.photo_url ?? null };
  const spare = avatarColors.filter((color) => color !== me.color);
  const names = practiceFriends(profile?.name);
  const friends: Person[] = names.map((name, i) => ({ user_id: name, name, color: spare[i % spare.length], photo: null }));
  const people = [me, ...friends];
  const face = faceOf(sitting, names);

  // Each step starts at its top. Where a step is taller than the screen (a small phone, or very
  // large text), the button to tap can be below the bottom edge: the idea's card is the app's own,
  // and as tall as it is in a group. The button that glows asks to be shown (`Glow`), and the step
  // is moved up by just enough for it, so as much as possible of the words above stays in view.
  const frame = useRef<Spot>(null);
  const scrolledTo = useRef(0);
  const movedTo = useRef(0);
  // The buttons that have asked on this step, and which step that is, so an answer that comes
  // back after the round has moved on is not acted on.
  const asking = useRef(new Set<Spot>());
  const turn = useRef(0);
  // Marking an option in the practice poll is the one tap that leaves the page where it is: on a
  // small phone the options are below the words, and the mark that was just made has to stay in view.
  const stepKey = on === 'poll' && sitting.poll.at === 'save' ? 'poll-vote' : face.key;
  useLayoutEffect(() => {
    turn.current += 1;
    asking.current = new Set();
    scrolledTo.current = 0;
    movedTo.current = 0;
    page.current?.scrollTo({ y: 0, animated: false });
  }, [stepKey]);
  const bringUp = useCallback((button: Spot) => {
    const within = frame.current;
    const asked = turn.current;
    if (!within) return;
    try {
      within.measureInWindow((_x, top, _wide, tall) => {
        button.measureInWindow((_bx, buttonTop, _bw, buttonTall) => {
          if (asked !== turn.current || !tall || !buttonTall) return;
          // The ring and its echo reach past the button, and are to be seen whole.
          const under = buttonTop + buttonTall + RING_OFF + RING + RING_SPREAD - (top + tall);
          const to = scrolledTo.current + under;
          // Several buttons can glow at once, and each asks. The lowest of them decides.
          if (under <= 0 || to <= movedTo.current) return;
          movedTo.current = to;
          scrolledTo.current = to;
          page.current?.scrollTo({ y: to, animated: false });
        });
      });
    } catch {
      // Not being able to measure leaves the step where it is, and it can still be scrolled by hand.
    }
  }, []);
  const show = useCallback(
    (button: Spot | null) => {
      if (!button) return;
      asking.current.add(button);
      bringUp(button);
    },
    [bringUp],
  );
  // What is on the step can change height after it is first drawn (the words' font arriving, a
  // button moving to a line of its own), which moves a button without it being placed afresh.
  const settled = useCallback(() => asking.current.forEach(bringUp), [bringUp]);

  const menu = on === 'menu';
  const { end } = face;
  // The rounds this page offers: all of them on the page that offers the rounds, and on a last page the ones not yet finished.
  const rounds = offered(sitting);
  const ending = ENDINGS[endingFor(asked, path)];
  const finish = () => {
    onClose();
    // A newcomer with no group yet goes straight on to making one, while it is fresh.
    if (endingFor(asked, path) === 'start') router.push('/new-group');
  };

  // The idea's card stays put while it is voted on, so that is one scene. The words over it change.
  // Picking the day is another, as it is another page in a real group, and the plan a third.
  const scene = at === null ? null : at === 'add' ? 'add' : at === 'day' ? 'day' : at === 'done' || at === 'cheer' ? 'plan' : at === 'garden' ? 'door' : 'idea';
  // In the same way a poll's options stay put while one is marked and the vote is saved.
  const sceneKey = on === 'poll' ? `poll-${pollAt === 'save' ? 'vote' : pollAt}` : on === 'map' ? `map-${mapAt}` : `basics-${scene}`;
  // The garden and the map each fill the round from the words down.
  const yard = at === 'yard';
  const mapped = mapAt === 'look';

  // The words arrive afresh at every step, and are read out as they do.
  const words = (
    <SlideIn key={face.key}>
      <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
        {end ? (
          <PopIn style={{ alignSelf: 'flex-start', marginBottom: 4 }}>
            <Daisy size={compact ? 40 : 56} />
          </PopIn>
        ) : null}
        <T size={compact ? 26 : 30} weight="black" style={{ lineHeight: compact ? 30 : 34, letterSpacing: -0.5 }}>
          {face.title}
        </T>
        <T size={compact ? 15 : 17} weight="medium" color={colors.textMuted} style={{ lineHeight: compact ? 21 : 24 }}>
          {face.words}
        </T>
        {face.tap ? <TapLine words={face.tap} /> : null}
      </View>
    </SlideIn>
  );

  const roundCards = rounds.map((round) => <RoundCard key={round} round={round} compact={compact} onOpen={() => go({ do: 'open', round })} />);

  return (
    <Animated.View testID="practice-round" accessibilityViewIsModal style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background, opacity: shown }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingTop: insets.top + 12, paddingBottom: insets.bottom > 0 ? insets.bottom + 4 : 12 }}>
        <View style={{ paddingHorizontal: GUTTER, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            {/* The app's own back arrow, where every screen has it. Not where there is nothing before this page. */}
            {backable ? (
              <CircleButton label={BACK_A_STEP} onPress={() => go({ do: 'back' })}>
                <BackIcon />
              </CircleButton>
            ) : null}
            {/* Always on show, so nobody takes the pretend group for something they have made. */}
            <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: colors.today }}>
              <T size={13} weight="extra" lines={1}>
                {menu ? MENU_BAR.pill : 'Practice round'}
              </T>
            </View>
            <View style={{ flex: 1 }} />
            {end ? null : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={menu ? MENU_BAR.closeSays : 'Skip the practice round'}
                onPress={leave}
                hitSlop={8}
                style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingLeft: 12, opacity: pressed ? 0.6 : 1 })}>
                <T size={15} weight="extra" color={colors.link}>
                  {menu ? MENU_BAR.close : 'Skip'}
                </T>
              </Pressable>
            )}
          </View>
          {/* One piece of the bar for each step of the round: filled once done, pink for the one on show. */}
          {face.steps ? (
            <View accessible accessibilityLabel={face.steps.line} style={{ gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 6 }}>
                {Array.from({ length: face.steps.of }, (_, i) => (
                  <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < (face.steps?.done ?? 0) ? colors.button : i === face.steps?.done ? colors.accent : colors.line }} />
                ))}
              </View>
              <T size={13} weight="extra" color={colors.textMuted}>
                {face.steps.line}
              </T>
            </View>
          ) : null}
        </View>

        {yard || mapped ? (
          // The garden and the map do not scroll: each takes all the room the words leave, from edge to edge.
          <View style={{ flex: 1, paddingTop: compact ? 10 : 14, gap: compact ? 10 : 14 }}>
            <View style={{ paddingHorizontal: GUTTER }}>{words}</View>
            <View style={{ flex: 1, minHeight: 0 }}>
              <Suspense fallback={null}>
                {/* A device that cannot draw one goes on to the last page, which still says a group has it. */}
                {yard ? (
                  <PracticeGarden practice={practice} leaves={people.map((person) => person.color)} now={now} onFailed={() => move({ do: 'seen', failed: true })} />
                ) : (
                  <PracticeMap practice={sitting.map} now={now} onFailed={() => mapMove({ do: 'seen', failed: true })} />
                )}
              </Suspense>
            </View>
          </View>
        ) : (
        // On a short screen the step scrolls, so its button can always be reached.
        <View ref={frame} style={{ flex: 1 }}>
        <ShowContext.Provider value={show}>
        <ScrollView
          ref={page}
          style={{ flex: 1 }}
          scrollEventThrottle={32}
          onContentSizeChange={settled}
          onScroll={(event) => {
            scrolledTo.current = event.nativeEvent.contentOffset.y;
          }}
          contentContainerStyle={{ flexGrow: 1, paddingHorizontal: GUTTER, paddingTop: compact ? 10 : 14, paddingBottom: 16, gap: compact ? 14 : 18 }}>
          {words}

          {menu ? (
            <View style={{ gap: 10 }}>{roundCards}</View>
          ) : end ? (
            <>
              <Card style={{ padding: compact ? 14 : 18, gap: compact ? 10 : 14 }}>
                {face.recap.map((line) => (
                  <View key={line.title} style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12 }}>
                    <View style={{ width: 28, height: 28, borderRadius: 14, backgroundColor: colors.button, alignItems: 'center', justifyContent: 'center' }}>
                      <CheckIcon size={14} />
                    </View>
                    <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
                      <T size={16} weight="extra">
                        {line.title}
                      </T>
                      <T size={14} weight="medium" color={colors.textMuted}>
                        {line.words}
                      </T>
                    </View>
                  </View>
                ))}
              </Card>
              {/* The other rounds, for anyone who wants them. Nobody has to: the button that goes on is at the foot. */}
              {rounds.length > 0 ? (
                <View style={{ gap: 10 }}>
                  <T size={15} weight="black">
                    {MORE_TO_TRY}
                  </T>
                  {roundCards}
                </View>
              ) : null}
            </>
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AvatarStack members={people} size={compact ? 26 : 30} ring={colors.background} />
                <T size={compact ? 13 : 14} weight="extra" lines={2} style={{ flex: 1, minWidth: 0 }}>
                  Your pretend group: you, {friends[0].name} and {friends[1].name}
                </T>
              </View>
              <SlideIn key={sceneKey} style={{ gap: compact ? 10 : 14 }}>
                {scene === 'add' ? <AddScene compact={compact} onAdd={(idea) => move({ do: 'add', idea })} /> : null}
                {scene === 'idea' || scene === 'plan' ? (
                  <CardScene
                    practice={practice}
                    people={people}
                    nudged={nudged}
                    now={now}
                    onIn={() => move({ do: 'in' })}
                    onEh={() => setNudged(at === 'in')}
                    onPlan={() => move({ do: 'plan' })}
                    onDone={() => move({ do: 'done' })}
                  />
                ) : null}
                {scene === 'day' && practice.idea ? <DayScene title={practice.idea.title} now={now} onDay={(when) => move({ do: 'day', when })} /> : null}
                {scene === 'door' ? <DoorScene people={people} onGarden={() => move({ do: 'garden' })} /> : null}
                {on === 'poll' ? <PollScene practice={sitting.poll} people={people} now={now} compact={compact} onMove={pollMove} /> : null}
                {on === 'map' ? <MapScene practice={sitting.map} people={people} now={now} compact={compact} onMove={mapMove} /> : null}
              </SlideIn>
            </>
          )}
        </ScrollView>
        </ShowContext.Provider>
        </View>
        )}

        <View style={{ paddingHorizontal: GUTTER, paddingTop: 8, gap: 8 }}>
          {menu ? null : end ? (
            <>
              <Button label={ending.button} onPress={finish} />
              {ending.next ? (
                <T size={14} color={colors.textMuted} center>
                  {ending.next}
                </T>
              ) : null}
            </>
          ) : yard || mapped ? (
            <View style={{ padding: RING_OFF }}>
              <Glow>
                <Button label={KEEP_GOING} onPress={() => (yard ? move({ do: 'seen' }) : mapMove({ do: 'seen' }))} />
              </Glow>
            </View>
          ) : pollAt && pollHasFoot(pollAt) ? (
            // A poll's buttons are pinned to the foot of its page, so that is where they are here.
            <PollFoot practice={sitting.poll} onMove={pollMove} />
          ) : (
            <T size={13} color={colors.textMuted} center>
              {compact ? 'Practice only. Nothing here is saved.' : 'The glowing button is the one to tap. Nothing here is saved or sent to anyone.'}
            </T>
          )}
        </View>
      </View>

      {/* The real "You did it" screen, as a group sees it the first time it does something. */}
      {at === 'cheer' ? (
        <YouDidIt
          completion={practiceCompletion(practice, now)}
          total={practiceCompletion(practice, now).points}
          reached={null}
          // The do-again question is for a real group, so it is not asked here.
          answer={undefined}
          onAnswer={() => {}}
          onClose={() => move({ do: 'nice' })}
          closeLabel={KEEP_GOING}
        />
      ) : null}
    </Animated.View>
  );
}

/**
 * One round, where it is offered: a picture for it, what it is called, a line about it and how
 * many steps it has. Tapping anywhere on it opens the round at its first step.
 */
function RoundCard({ round, compact, onOpen }: { round: RoundName; /** Tighter, for a short screen. */ compact: boolean; onOpen: () => void }) {
  const { colors } = useTheme();
  const card = ROUND_CARDS[round];
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={roundSays(round)} onPress={onOpen} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
      <Card style={{ flexDirection: 'row', alignItems: 'center', padding: compact ? 10 : 14 }}>
        <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.selected, alignItems: 'center', justifyContent: 'center' }}>
          {round === 'basics' ? <Daisy size={26} /> : <ActionIcon name={round === 'poll' ? 'poll' : 'map'} size={22} color={colors.accentText} />}
        </View>
        <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
          <T size={16} weight="extra">
            {card.title}
          </T>
          <T size={13} weight="medium" color={colors.textMuted}>
            {card.words}
          </T>
          <T size={12} weight="extra" color={colors.textMuted}>
            {stepsCount(card.steps)}
          </T>
        </View>
        <ForwardIcon size={12} color={colors.link} />
      </Card>
    </Pressable>
  );
}

/** The first step: a few ideas to choose between. Tapping anywhere on one adds it. */
function AddScene({ compact, onAdd }: { /** Tighter cards, for a short screen. */ compact: boolean; onAdd: (idea: PracticeIdea) => void }) {
  const { colors } = useTheme();
  return (
    <>
      {PRACTICE_IDEAS.map((idea) => {
        const look = practiceLook(idea);
        return (
          // The whole row is the button. "Add" is drawn on it, since a button must not hold another.
          <Pressable key={idea.key} accessibilityRole="button" accessibilityLabel={`${PRACTICE_BUTTONS.add} ${idea.title}`} onPress={() => onAdd(idea)} style={({ pressed }) => ({ opacity: pressed ? 0.85 : 1 })}>
            <Card style={{ flexDirection: 'row', alignItems: 'center', padding: compact ? 10 : 14, paddingRight: 14 + RING_OFF + RING }}>
              <ListTile icon={look.icon} color={look.color} size={compact ? 40 : 48} />
              <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
                <T size={17} weight="extra" lines={1}>
                  {idea.title}
                </T>
                <T size={13} color={colors.textMuted} lines={1}>
                  {idea.list}
                </T>
              </View>
              <Glow>
                <View style={{ height: compact ? 36 : 40, paddingHorizontal: 18, borderRadius: 20, backgroundColor: colors.button, alignItems: 'center', justifyContent: 'center' }}>
                  <T size={15} weight="extra" color={colors.onButton}>
                    {PRACTICE_BUTTONS.add}
                  </T>
                </View>
              </Glow>
            </Card>
          </Pressable>
        );
      })}
    </>
  );
}

// The card's own buttons are closer together than the ring is wide, so a marked one keeps some room from the one beside it.
const ROOM: Record<CardButton, { marginLeft?: number; marginRight?: number }> = { in: { marginRight: RING_GAP }, plan: { marginLeft: RING_GAP } };

/**
 * The idea on the app's own card (`IdeaCard`), drawn from pretend people and pretend votes, so it
 * is the card a real group has and changes whenever that one does. It stays put from "I'm in" to
 * "Plan it", and only the button that glows changes. Once a day has been picked it is a plan, and
 * a plan is a small card under "Up next" at the top of a group's page: the app's own (`UpNext`),
 * under that heading, with the button a plan has once its time has come.
 *
 * The buttons the round does not ask for are there, as they are in a group, and do nothing here.
 * "Eh" is answered with a line under the card. Finishing the plan takes one tap, where a real
 * group is asked to be sure first: the round is one tap a step.
 */
function CardScene({
  practice,
  people,
  nudged,
  now,
  onIn,
  onEh,
  onPlan,
  onDone,
}: {
  practice: Practice;
  /** The pretend group: the newcomer first, then the two friends. */
  people: Person[];
  nudged: boolean;
  now: Date;
  onIn: () => void;
  onEh: () => void;
  onPlan: () => void;
  onDone: () => void;
}) {
  const { colors } = useTheme();
  const chosen = practice.idea;
  const card = practiceCard(practice, [people[1].name, people[2].name], now);
  if (!chosen || !card) return null;
  if (card.idea.planned_for !== null) {
    // The pretend day has come (see `practiceCard`), so the plan's small card has "We did it!" on it.
    const cards = upNext({ plans: [{ id: card.idea.id, title: card.idea.title, planned_for: card.idea.planned_for }] }, card.now);
    return <UpNext cards={cards} onOpen={nothing} onAct={onDone} ring={{ key: cards[0].key, mark: (button) => <Glow>{button}</Glow> }} />;
  }
  // The one button this step asks for.
  const asked: CardButton = practice.at === 'in' ? 'in' : 'plan';
  return (
    <>
      <IdeaCard
        idea={card.idea}
        listName={chosen.list}
        look={practiceLook(chosen)}
        members={people}
        reactions={card.reactions}
        userId={PRACTICE_ME}
        now={card.now}
        toDo
        // "Plan it" comes once everyone is in, which is when the round asks for it.
        canDate={card.allIn}
        allIn={card.allIn}
        comments={1}
        latest={card.latest}
        pickerOpen={false}
        confirming={false}
        onReact={(emoji) => (emoji === '👍' ? onIn() : emoji === '👎' ? onEh() : undefined)}
        onPickEmoji={nothing}
        onPlan={onPlan}
        onComments={nothing}
        onAddComment={nothing}
        onMore={nothing}
        onOpenLink={nothing}
        onAskDone={nothing}
        onDone={nothing}
        onNotYet={nothing}
        ring={(button, shown) =>
          button === asked ? (
            <View style={ROOM[button]}>
              <Glow>{shown}</Glow>
            </View>
          ) : (
            shown
          )
        }
      />
      {nudged ? (
        <T size={14} weight="medium" color={colors.textMuted}>
          In a real group, {PRACTICE_BUTTONS.eh} is a fine answer too. For this practice, tap {PRACTICE_BUTTONS.in}.
        </T>
      ) : null}
    </>
  );
}

/**
 * Picking the day: the top of the page "Plan it" opens in a real group, with the idea's name and
 * the days that are one tap there. The words at the top already ask which day, so the days need
 * no heading of their own. They are the only buttons on the screen, and any of them will do.
 */
function DayScene({ title, now, onDay }: { title: string; now: Date; onDay: (when: Date) => void }) {
  return (
    <Card style={{ gap: 12 }}>
      <T size={17} weight="extra">
        {title}
      </T>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: RING_ROOM, padding: RING_OFF }}>
        {practiceDays(now).map((day) => (
          <Glow key={day.label}>
            <Chip outlined label={day.label} onPress={() => onDay(day.when)} />
          </Glow>
        ))}
      </View>
    </Card>
  );
}

/**
 * The way into the garden: the top of a group's page as the pretend group would have it. Its
 * cover with the daisy on it and, under the name, who is in the group, as a real group's cover
 * has. Under the cover, the shortcuts a real group's page has there, with Garden the one to tap.
 * The others do nothing here. The words say the daisy opens the garden too, so a tap on the
 * cover does here, though only the shortcut glows and the cover is not read out.
 */
function DoorScene({ people, onGarden }: { people: Person[]; onGarden: () => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 16 }}>
      <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={onGarden}>
        <Cover cover={{ kind: 'look', ...DOOR_LOOK, pattern: true }} place="picker" name="Pretend group" earned={1} style={{ borderRadius: 26 }}>
          {(ink, shade) => (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <AvatarStack members={people} size={28} ring={colors.white} ink={ink} />
              <T size={14} weight="extra" color={ink} style={shade}>
                {people.length} people
              </T>
            </View>
          )}
        </Cover>
      </Pressable>
      <Shortcuts items={DOOR_SHORTCUTS} onOpen={(key) => (key === 'garden' ? onGarden() : undefined)} ring={{ key: 'garden', mark: (drawn) => <Glow>{drawn}</Glow> }} />
    </View>
  );
}

// What the pretend group's page has for shortcuts: it has ideas, and none of them has a place yet.
const DOOR_SHORTCUTS = shortcutsFor({ ideas: true, places: false, polls: true });

// The pretend group's cover: the first of the ready-made looks.
const DOOR_LOOK = { background: LOOKS[0].background, shape1: LOOKS[0].shape1, shape2: LOOKS[0].shape2 };
