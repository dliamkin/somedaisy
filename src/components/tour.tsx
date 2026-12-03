import { router, usePathname } from 'expo-router';
import { lazy, Suspense, useCallback, useEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, Keyboard, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { LOOKS } from '@/lib/covers';
import { formatPlan, WEEKDAYS } from '@/lib/plans';
import { useSession } from '@/lib/session';
import { avatarColors, useTheme } from '@/lib/theme';
import {
  BACK_A_STEP,
  canGoBack,
  endingFor,
  ENDINGS,
  KEEP_GOING,
  PRACTICE_BUTTONS,
  PRACTICE_COMMENT,
  PRACTICE_IDEAS,
  PRACTICE_RECAP,
  PRACTICE_START,
  practiceAfter,
  practiceCompletion,
  practiceDays,
  practiceFriends,
  practiceLook,
  practiceSays,
  STEP_COUNT,
  stepLine,
  stepsDone,
  tourIsDue,
  useTour,
  type Move,
  type Practice,
  type PracticeIdea,
} from '@/lib/tour';

import { AvatarStack } from './avatar-stack';
import { PopIn, SlideIn, useReducedMotion } from './celebrate';
import { Cover } from './cover';
import { SeamPill } from './cover-page';
import { BackIcon, CheckIcon, Daisy } from './daisy';
import { ListTile } from './list-tile';
import { YouDidIt } from './together';
import { Avatar, Button, Card, Chip, CircleButton, FlowerCard, GUTTER, T } from './ui';

// The pretend group's garden is the real garden, whose drawing code is large. It is fetched when
// the round reaches it, and not with the first page of the website.
const PracticeGarden = lazy(() => import('./tour-garden'));

// Fading can run off the main thread on phones. The web has no such thing.
const NATIVE = Platform.OS !== 'web';

// The ring round the button to tap: how thick it is, how far it stands off the button, and how
// far its echo spreads before it has faded.
const RING = 3;
const RING_OFF = 4;
const RING_SPREAD = 10;
// The space between two buttons that can both wear the ring, so one's ring never touches the other.
const RING_ROOM = (RING_OFF + RING) * 2;
// A screen shorter than this gets smaller words and tighter cards, so the button to tap is on it
// without scrolling. That is a small phone, and most phones' browsers with their bars showing.
const SHORT = 700;

/** Someone in the pretend group: the newcomer, or one of the two pretend friends. */
type Person = { user_id: string; name: string; color: string; photo: string | null };

/**
 * The practice round, over whatever screen is open: by itself for someone who has just picked
 * their name for the first time, and when it is asked for from the account screen. Nothing at all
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
 * The round itself. The words at the top say what the step is and name the one button to tap.
 * That button glows, and tapping it is what moves the round on: there is no "Next". The buttons
 * are the app's own, with the words they have in a real group, so what is learned here is found
 * again there. "Skip" at the top leaves from any step, as does the Escape key. The back arrow
 * beside it, which is the app's own, goes to the step before, from every step but the first, and
 * from the last page too. The phone's back button does the same, and leaves from the first step.
 *
 * The last step is the garden. The button that opens one on a group's page is tapped, and the
 * pretend group's garden fills the round from the words down, with the button that leaves it
 * pinned under it.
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
  const [practice, setPractice] = useState<Practice>(PRACTICE_START);
  // One moment for the whole round, so the days on offer do not change under a finger.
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

  const move = useCallback((tap: Move) => {
    setNudged(false);
    setPractice((round) => practiceAfter(round, tap));
  }, []);

  const backable = canGoBack(practice);

  useEffect(() => {
    // The phone's back button undoes a step, and leaves the round where there is nothing to undo.
    const press = BackHandler.addEventListener('hardwareBackPress', () => {
      if (backable) move({ do: 'back' });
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
  }, [backable, move, onClose]);

  const { at } = practice;

  // Each step starts at its top. Where even a tightened step is taller than the screen (very
  // large text), the days, which come last on theirs, are brought into view.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      if (at === 'day') page.current?.scrollToEnd({ animated: false });
      else page.current?.scrollTo({ y: 0, animated: false });
    });
    return () => cancelAnimationFrame(frame);
  }, [at]);
  const finished = stepsDone(at);
  const end = at === 'end';
  const ending = ENDINGS[endingFor(asked, path)];
  const finish = () => {
    onClose();
    // A newcomer with no group yet goes straight on to making one, while it is fresh.
    if (endingFor(asked, path) === 'start') router.push('/new-group');
  };

  // The pretend group: the newcomer as they just made themselves, and two friends in other colours.
  const me: Person = { user_id: 'me', name: profile?.name ?? 'You', color: profile?.color ?? avatarColors[0], photo: profile?.photo_url ?? null };
  const spare = avatarColors.filter((color) => color !== me.color);
  const names = practiceFriends(profile?.name);
  const friends: Person[] = names.map((name, i) => ({ user_id: name, name, color: spare[i % spare.length], photo: null }));
  const says = practiceSays(practice, names);
  // The idea's card stays put while it is voted on and planned, so it is one scene. The words over it change.
  const scene = at === 'add' ? 'add' : at === 'done' || at === 'cheer' ? 'plan' : at === 'garden' ? 'door' : 'idea';
  const yard = at === 'yard';

  // The words arrive afresh at every step, and are read out as they do.
  const words = (
    <SlideIn key={at === 'cheer' ? 'done' : at}>
      <View accessibilityLiveRegion="polite" style={{ gap: 6 }}>
        {end ? (
          <PopIn style={{ alignSelf: 'flex-start', marginBottom: 4 }}>
            <Daisy size={compact ? 40 : 56} />
          </PopIn>
        ) : null}
        <T size={compact ? 26 : 30} weight="black" style={{ lineHeight: compact ? 30 : 34, letterSpacing: -0.5 }}>
          {says.title}
        </T>
        <T size={compact ? 15 : 17} weight="medium" color={colors.textMuted} style={{ lineHeight: compact ? 21 : 24 }}>
          {says.words}
        </T>
        {says.tap ? <TapLine words={says.tap} /> : null}
      </View>
    </SlideIn>
  );

  return (
    <Animated.View testID="practice-round" accessibilityViewIsModal style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: colors.background, opacity: shown }}>
      <View style={{ flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center', paddingTop: insets.top + 12, paddingBottom: insets.bottom > 0 ? insets.bottom + 4 : 12 }}>
        <View style={{ paddingHorizontal: GUTTER, gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }}>
            {/* The app's own back arrow, where every screen has it. Not at the first step, which has nothing before it. */}
            {backable ? (
              <CircleButton label={BACK_A_STEP} onPress={() => move({ do: 'back' })}>
                <BackIcon />
              </CircleButton>
            ) : null}
            {/* Always on show, so nobody takes the pretend group for something they have made. */}
            <View style={{ paddingHorizontal: 12, paddingVertical: 6, borderRadius: 14, backgroundColor: colors.today }}>
              <T size={13} weight="extra" lines={1}>
                Practice round
              </T>
            </View>
            <View style={{ flex: 1 }} />
            {end ? null : (
              <Pressable accessibilityRole="button" accessibilityLabel="Skip the practice round" onPress={onClose} hitSlop={8} style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingLeft: 12, opacity: pressed ? 0.6 : 1 })}>
                <T size={15} weight="extra" color={colors.link}>
                  Skip
                </T>
              </Pressable>
            )}
          </View>
          {/* One piece of the bar for each step: filled once done, pink for the one on show. */}
          <View accessible accessibilityLabel={stepLine(at)} style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 6 }}>
              {Array.from({ length: STEP_COUNT }, (_, i) => (
                <View key={i} style={{ flex: 1, height: 6, borderRadius: 3, backgroundColor: i < finished ? colors.button : i === finished ? colors.accent : colors.line }} />
              ))}
            </View>
            <T size={13} weight="extra" color={colors.textMuted}>
              {stepLine(at)}
            </T>
          </View>
        </View>

        {yard ? (
          // The garden does not scroll: it takes all the room the words leave, from edge to edge.
          <View style={{ flex: 1, paddingTop: compact ? 10 : 14, gap: compact ? 10 : 14 }}>
            <View style={{ paddingHorizontal: GUTTER }}>{words}</View>
            <View style={{ flex: 1, minHeight: 0 }}>
              <Suspense fallback={null}>
                {/* A device that cannot draw the garden goes on to the last page, which still says a group has one. */}
                <PracticeGarden practice={practice} leaves={[me.color, ...friends.map((friend) => friend.color)]} now={now} onFailed={() => move({ do: 'seen', failed: true })} />
              </Suspense>
            </View>
          </View>
        ) : (
        // On a short screen the step scrolls, so its button can always be reached.
        <ScrollView ref={page} style={{ flex: 1 }} contentContainerStyle={{ flexGrow: 1, paddingHorizontal: GUTTER, paddingTop: compact ? 10 : 14, paddingBottom: 16, gap: compact ? 14 : 18 }}>
          {words}

          {end ? (
            <Card style={{ padding: compact ? 14 : 18, gap: compact ? 10 : 14 }}>
              {PRACTICE_RECAP.map((line) => (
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
          ) : (
            <>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <AvatarStack members={[me, ...friends]} size={compact ? 26 : 30} ring={colors.background} />
                <T size={compact ? 13 : 14} weight="extra" lines={2} style={{ flex: 1, minWidth: 0 }}>
                  Your pretend group: you, {friends[0].name} and {friends[1].name}
                </T>
              </View>
              <SlideIn key={scene} style={{ gap: compact ? 10 : 14 }}>
                {scene === 'add' ? <AddScene compact={compact} onAdd={(idea) => move({ do: 'add', idea })} /> : null}
                {scene === 'idea' && practice.idea ? (
                  <IdeaScene
                    idea={practice.idea}
                    at={at}
                    commenter={friends[0]}
                    nudged={nudged}
                    now={now}
                    onIn={() => move({ do: 'in' })}
                    onEh={() => setNudged(at === 'in')}
                    onPlan={() => move({ do: 'plan' })}
                    onDay={(when) => move({ do: 'day', when })}
                  />
                ) : null}
                {scene === 'plan' && practice.idea && practice.when ? <PlanScene title={practice.idea.title} when={practice.when} now={now} onDone={() => move({ do: 'done' })} /> : null}
                {scene === 'door' ? <DoorScene onGarden={() => move({ do: 'garden' })} /> : null}
              </SlideIn>
            </>
          )}
        </ScrollView>
        )}

        <View style={{ paddingHorizontal: GUTTER, paddingTop: 8, gap: 8 }}>
          {end ? (
            <>
              <Button label={ending.button} onPress={finish} />
              {ending.next ? (
                <T size={14} color={colors.textMuted} center>
                  {ending.next}
                </T>
              ) : null}
            </>
          ) : yard ? (
            <View style={{ padding: RING_OFF }}>
              <Glow>
                <Button label={KEEP_GOING} onPress={() => move({ do: 'seen' })} />
              </Glow>
            </View>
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

/** The one thing to do at this step, on a line of its own, behind a small ring like the one the button wears. */
function TapLine({ words }: { words: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 4 }}>
      <View style={{ width: 16, height: 16, borderRadius: 8, borderWidth: RING, borderColor: colors.accent }} />
      <T size={17} weight="black" style={{ flex: 1, minWidth: 0 }}>
        {words}
      </T>
    </View>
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

/**
 * The idea on its card, the way a real group shows one: its list's icon, the votes, "Plan it",
 * and the newest comment at its foot. It stays put from "I'm in" to "Plan it", and only the
 * button that glows changes. Once "Plan it" has been tapped the card keeps only what the idea is,
 * and the days to choose between come up under it, so they are the only buttons on the screen.
 */
function IdeaScene({
  idea,
  at,
  commenter,
  nudged,
  now,
  onIn,
  onEh,
  onPlan,
  onDay,
}: {
  idea: PracticeIdea;
  at: Practice['at'];
  commenter: Person;
  nudged: boolean;
  now: Date;
  onIn: () => void;
  onEh: () => void;
  onPlan: () => void;
  onDay: (when: Date) => void;
}) {
  const { colors } = useTheme();
  const look = practiceLook(idea);
  const waiting = at === 'in';
  const picking = at === 'day';
  // The two friends said yes before the newcomer did. Their own yes makes three.
  const ins = waiting ? 2 : 3;
  return (
    <>
      <Card style={{ padding: 0, gap: 0, borderRadius: 26 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 14, paddingHorizontal: 14, paddingBottom: picking ? 14 : 2 }}>
          <ListTile icon={look.icon} color={look.color} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T size={17} weight="extra" style={{ lineHeight: 21 }}>
              {idea.title}
            </T>
            <T size={13} color={colors.textMuted}>
              {idea.list} · Added by you
            </T>
            {waiting ? null : (
              <View style={{ flexDirection: 'row', paddingTop: 4 }}>
                <View style={{ paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: colors.mint }}>
                  <T size={12} weight="extra" color={colors.mintText} lines={1}>
                    Everyone&apos;s in
                  </T>
                </View>
              </View>
            )}
          </View>
        </View>
        {picking ? null : (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: RING_ROOM, paddingHorizontal: 14, paddingVertical: 12 }}>
          <Glow on={waiting}>
            <Chip soft small label={`${PRACTICE_BUTTONS.in} · ${ins}`} accessibilityLabel={`${PRACTICE_BUTTONS.in}, ${ins}`} selected={!waiting} onPress={onIn} />
          </Glow>
          <Chip soft small label={PRACTICE_BUTTONS.eh} onPress={onEh} />
          {/* "Plan it" comes once everyone is in, which is when the round asks for it. */}
          {waiting ? null : (
            <View style={{ marginLeft: 'auto' }}>
              <Glow on={at === 'plan'}>
                <Button label={PRACTICE_BUTTONS.plan} small onPress={onPlan} style={{ height: 40, paddingHorizontal: 16 }} />
              </Glow>
            </View>
          )}
        </View>
        )}
        {waiting ? (
          <T size={13} color={colors.textMuted} style={{ paddingHorizontal: 14, paddingBottom: 10 }}>
            Waiting on you
          </T>
        ) : null}
        {picking ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44, paddingHorizontal: 14, paddingVertical: 10, borderTopWidth: 2, borderColor: colors.background }}>
          <Avatar name={commenter.name} color={commenter.color} size={26} />
          <T size={14} lines={1} style={{ flex: 1, minWidth: 0 }}>
            <T size={14} weight="extra">
              {commenter.name}:{' '}
            </T>
            {PRACTICE_COMMENT}
          </T>
        </View>
        )}
      </Card>
      {nudged ? (
        <T size={14} weight="medium" color={colors.textMuted}>
          In a real group, {PRACTICE_BUTTONS.eh} is a fine answer too. For this practice, tap {PRACTICE_BUTTONS.in}.
        </T>
      ) : null}
      {picking ? (
        // The words at the top already ask which day, so the days need no heading of their own.
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: RING_ROOM, paddingLeft: RING_OFF, paddingTop: RING_OFF }}>
          {practiceDays(now).map((day) => (
            <Glow key={day.label}>
              <Chip label={day.label} onPress={() => onDay(day.when)} />
            </Glow>
          ))}
        </View>
      ) : null}
    </>
  );
}

/** The idea once it has a day: the card a plan gets at the top of a real group, with the button that finishes it. */
function PlanScene({ title, when, now, onDone }: { title: string; when: string; now: Date; onDone: () => void }) {
  const { colors } = useTheme();
  const day = new Date(when);
  return (
    <>
      <T size={15} weight="black">
        Coming up
      </T>
      <FlowerCard>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 56, height: 56, borderRadius: 18, backgroundColor: colors.selected, alignItems: 'center', justifyContent: 'center' }}>
            <T size={12} weight="extra" color={colors.accentText} style={{ lineHeight: 14 }}>
              {WEEKDAYS[day.getDay()].toUpperCase()}
            </T>
            <T size={22} weight="black" style={{ lineHeight: 25 }}>
              {day.getDate()}
            </T>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={17} weight="extra">
              {title}
            </T>
            <T size={13} color={colors.textMuted}>
              {formatPlan(when, now)}
            </T>
          </View>
          {/* The round pretends the day has come, which is when a real plan reads "Now". */}
          <View style={{ paddingHorizontal: 10, paddingVertical: 6, borderRadius: 12, backgroundColor: colors.mint }}>
            <T size={13} weight="extra" color={colors.mintText} lines={1}>
              Now
            </T>
          </View>
        </View>
        <View style={{ flexDirection: 'row', justifyContent: 'flex-end', paddingRight: RING_OFF, paddingBottom: RING_OFF }}>
          <Glow>
            <Button label={PRACTICE_BUTTONS.done} small onPress={onDone} />
          </Glow>
        </View>
      </FlowerCard>
    </>
  );
}

/**
 * The way into the garden: the top of a group's page as the pretend group would have it, its
 * cover with the daisy on it, and the Garden button hanging on the cover's bottom edge, which is
 * where a real group's is. The words say the daisy opens the garden too, so a tap on the cover
 * does here, though only the button glows and only the button is read out.
 */
function DoorScene({ onGarden }: { onGarden: () => void }) {
  return (
    // The button hangs half off the cover, so the room under the cover is part of the scene.
    <View style={{ paddingBottom: 22 }}>
      <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={onGarden}>
        {/* A short name, so it ends before the button that hangs over the cover's corner. */}
        <Cover cover={{ kind: 'look', ...DOOR_LOOK, pattern: true }} place="picker" name="Pretend group" earned={1} style={{ borderRadius: 26 }} />
      </Pressable>
      <View style={{ position: 'absolute', right: 14 + RING_OFF, bottom: RING_OFF }}>
        <Glow>
          <SeamPill label={PRACTICE_BUTTONS.garden} says="Garden view" icon="tulip" onPress={onGarden} />
        </Glow>
      </View>
    </View>
  );
}

// The pretend group's cover: the first of the ready-made looks.
const DOOR_LOOK = { background: LOOKS[0].background, shape1: LOOKS[0].shape1, shape2: LOOKS[0].shape2 };

/**
 * Marks the button to tap: a pink ring round it, and an echo of the ring that spreads and fades
 * over and over. It wraps the button and takes its shape, so the ring is always where the button
 * is, on any screen. For someone who wants less motion the ring keeps still. With `on` false the
 * button is left as it is.
 */
function Glow({ children, on = true }: { children: ReactNode; on?: boolean }) {
  const { colors } = useTheme();
  const reduced = useReducedMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [echo] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (!on || reduced !== false) return;
    echo.setValue(0);
    const spread = Animated.loop(Animated.timing(echo, { toValue: 1, duration: 1400, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE }));
    spread.start();
    return () => spread.stop();
  }, [on, reduced, echo]);

  const wide = size ? size.width + RING_OFF * 2 : 0;
  const tall = size ? size.height + RING_OFF * 2 : 0;
  const round = { position: 'absolute' as const, left: -RING_OFF, top: -RING_OFF, width: wide, height: tall, borderRadius: tall / 2, borderWidth: RING, borderColor: colors.accent };
  return (
    <View
      onLayout={(e) => {
        const { width, height } = e.nativeEvent.layout;
        if (size?.width !== width || size?.height !== height) setSize({ width, height });
      }}>
      {children}
      {on && size ? (
        // Decoration only: a tap goes through to the button, and nothing here is read out.
        <View pointerEvents="none" aria-hidden accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
          {reduced === false ? (
            <Animated.View
              style={[
                round,
                {
                  opacity: echo.interpolate({ inputRange: [0, 1], outputRange: [0.75, 0] }),
                  // A long button and a round one both spread by the same distance all the way round.
                  transform: [{ scaleX: echo.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + (RING_SPREAD * 2) / wide] }) }, { scaleY: echo.interpolate({ inputRange: [0, 1], outputRange: [1, 1 + (RING_SPREAD * 2) / tall] }) }],
                },
              ]}
            />
          ) : null}
          <View style={round} />
        </View>
      ) : null}
    </View>
  );
}
