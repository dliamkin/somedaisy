import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';

import type { GroupData, Idea, List } from '@/lib/data';
import { lookFor } from '@/lib/looks';
import { cardPicture } from '@/lib/pictures';
import { barPart, foldLabel, foldUnpicked, isAhead, scoreParts, type PollView } from '@/lib/poll-page';
import { tapHint, type Each, type Standing } from '@/lib/polls';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { CheckIcon } from './daisy';
import { ListIcon, ListTile } from './list-tile';
import { Avatar, Button, Card, T } from './ui';

// Small pieces the pages of a poll share (src/lib/polls.ts): an option's picture, the labels on
// a poll's card and on its winner, the row an option is drawn as, and the parts of a poll's own
// page that the practice poll draws too (src/components/tour-poll.tsx), so the practice is never
// a copy of the page.

/**
 * An option's picture: the one its link gave or the person chose, or its list's tile when it has
 * none, or when the picture will not load. `all` is every list of the group in its usual order,
 * which decides a list's colour.
 */
export function OptionPicture({ picture, list, all, size = 44, round }: { picture: string | null; list: List | null | undefined; all: List[]; size?: number; round?: number }) {
  const { colors, dark } = useTheme();
  const [broken, setBroken] = useState<string | null>(null);
  const radius = round ?? Math.round(size * 0.3);
  if (picture && broken !== picture) {
    return (
      <Image
        source={{ uri: picture }}
        style={{ width: size, height: size, borderRadius: radius, backgroundColor: colors.background, borderWidth: dark ? 1 : 0, borderColor: colors.line }}
        contentFit="cover"
        // Decorative: the option's name is beside it.
        accessible={false}
        onError={() => setBroken(picture)}
      />
    );
  }
  const look = lookFor(
    list,
    Math.max(
      0,
      all.findIndex((l) => l.id === list?.id),
    ),
  );
  return (
    <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden' }}>
      <ListTile flat icon={look.icon} color={look.color} size={size} />
    </View>
  );
}

/** The small "POLL" label on a poll's card and page. */
export function PollLabel() {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: colors.selected }}>
      <ActionIcon name="poll" size={13} color={colors.accentText} />
      <T size={11} weight="black" color={colors.accentText} style={{ letterSpacing: 0.6 }}>
        POLL
      </T>
    </View>
  );
}

/** "You voted", beside the label, once the person looking has. The colours of "Everyone's in". */
export function VotedLabel() {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: colors.mint }}>
      <CheckIcon color={colors.mintText} size={10} />
      <T size={11} weight="black" color={colors.mintText}>
        You voted
      </T>
    </View>
  );
}

/**
 * "Group pick", on the idea that won a poll: the yellow of the daisy's center, which is the same
 * in light and dark mode, with dark words on it and a small trophy. With `onPress` it is a button
 * that opens the poll it won. `words` says it another way, as the closed poll does: "The group
 * picked this".
 */
export function GroupPickLabel({ onPress, words = 'Group pick' }: { onPress?: () => void; words?: string }) {
  const { colors } = useTheme();
  const label = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, height: 28, paddingHorizontal: 10, borderRadius: 14, backgroundColor: colors.daisyCenter }}>
      <ListIcon name="trophy" size={14} color={colors.ink} />
      <T size={12} weight="black" color={colors.ink} lines={1}>
        {words}
      </T>
    </View>
  );
  if (!onPress) return label;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Group pick. Open the poll it won." onPress={onPress} hitSlop={10} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      {label}
    </Pressable>
  );
}

/**
 * One option as a row: its picture, its name on up to two lines, a line about it, and whatever
 * belongs at the end, such as the mark of a vote or an X. `faded` is for one that cannot be
 * chosen. With `onPress` the whole row is a button.
 */
export function OptionRow({
  picture,
  name,
  about,
  right,
  onPress,
  faded,
  selected,
  label,
  under,
}: {
  picture: ReactNode;
  name: string;
  about?: string | null;
  right?: ReactNode;
  onPress?: () => void;
  faded?: boolean;
  /** Marked or chosen: an edge in the accent colour. */
  selected?: boolean;
  /** What a screen reader says for the row, when its name and line are not enough. */
  label?: string;
  /** Something under the name and the line, inside the row, such as "Open the idea". */
  under?: ReactNode;
}) {
  const { colors } = useTheme();
  const inside = (
    <>
      {picture}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={15} weight="extra" lines={2}>
          {name}
        </T>
        {about ? (
          <T size={12} color={colors.textMuted} lines={1}>
            {about}
          </T>
        ) : null}
        {under}
      </View>
      {right}
    </>
  );
  const box = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    minHeight: 64,
    padding: 10,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: selected ? colors.accent : 'transparent',
    backgroundColor: selected ? colors.selected : colors.card,
    opacity: faded ? 0.5 : 1,
  };
  if (!onPress) return <View style={box}>{inside}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? [name, about].filter(Boolean).join('. ')}
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(faded) }}
      disabled={faded}
      onPress={onPress}
      style={({ pressed }) => [box, { opacity: faded ? 0.5 : pressed ? 0.8 : 1 }]}>
      {inside}
    </Pressable>
  );
}

/** A wide button with a dashed edge, for adding something: "Add an option", "Pick from ideas". */
export function DashedButton({ label, icon, onPress, disabled }: { label: string; icon?: ReactNode; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 10,
        borderRadius: 18,
        borderWidth: 2,
        borderStyle: 'dashed',
        borderColor: colors.outline,
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}>
      {icon}
      <T size={14} weight="extra" color={colors.link} lines={1}>
        {label}
      </T>
    </Pressable>
  );
}

// ---------- Voting ----------

/**
 * The round mark at the end of an option's row while voting: "1st" in the button colour, "2nd"
 * in the accent colour, a tick where the poll asks for one pick, and a dashed ring for no mark.
 */
export function MarkCircle({ mark, each }: { mark: 1 | 2 | null; each: Each }) {
  const { colors, dark } = useTheme();
  if (!mark) return <View style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 2, borderStyle: 'dashed', borderColor: colors.outline }} />;
  // On the accent colour, dark words in dark mode and white ones in light mode, where it is deeper.
  const ink = mark === 1 ? colors.onButton : dark ? colors.ink : colors.white;
  return (
    <View style={{ width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: mark === 1 ? colors.button : colors.accent }}>
      {each === 1 ? (
        <CheckIcon color={ink} size={18} />
      ) : (
        <T size={15} weight="black" color={ink}>
          {mark === 1 ? '1st' : '2nd'}
        </T>
      )}
    </View>
  );
}

/** The question at the top of a poll's page, with one line under it: who asked, how many have voted, or who closed it. */
export function PollHead({ question, line }: { question: string; line: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 6 }}>
      <T size={24} weight="black" style={{ letterSpacing: -0.4, lineHeight: 28 }}>
        {question}
      </T>
      <T size={14} color={colors.textMuted}>
        {line}
      </T>
    </View>
  );
}

/** What to do, said over the options while voting: "Tap your choice." */
export function TapHint({ each }: { each: Each }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.selected }}>
      <ActionIcon name="poll" size={18} color={colors.accentText} />
      <T size={14} weight="extra" style={{ flex: 1 }}>
        {tapHint(each)}
      </T>
    </View>
  );
}

/**
 * The way to a group's first poll, on the "Pick for us" page: "Can't agree? Ask everyone." and
 * the button that opens a new poll. `ring` is for the practice poll only, which draws this very
 * card and puts its mark round the button (see `ring` on the idea's card).
 */
export function StartPollCard({ onStart, ring }: { onStart: () => void; ring?: (drawn: ReactNode) => ReactNode }) {
  const { colors } = useTheme();
  const button = <Button label="Start a poll" kind="outline" small onPress={onStart} />;
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center' }}>
      <View style={{ flex: 1 }}>
        <T size={16} weight="extra">
          Can&apos;t agree?
        </T>
        <T size={14} color={colors.textMuted}>
          Ask everyone.
        </T>
      </View>
      {ring ? ring(button) : button}
    </Card>
  );
}

/**
 * One option on a poll's page while voting: its picture, its name on up to two lines, one line
 * about it, "Open the idea", and its mark at the end. Tapping anywhere on the row marks it.
 * `onMore` opens the option's own menu. `ring` is for the practice poll only, which puts its mark
 * round the circle at the end.
 */
export function VoteRow({
  picture,
  name,
  about,
  mark,
  each,
  onTap,
  onOpen,
  onMore,
  ring,
}: {
  picture: ReactNode;
  name: string;
  about?: string | null;
  mark: 1 | 2 | null;
  each: Each;
  onTap: () => void;
  onOpen: () => void;
  onMore?: () => void;
  ring?: (drawn: ReactNode) => ReactNode;
}) {
  const { colors } = useTheme();
  const says = mark === null ? `${name}. Not chosen. Tap to choose it.` : `${name}. ${each === 1 ? 'Your choice' : mark === 1 ? 'Your first choice' : 'Your second choice'}. Tap to clear it.`;
  const circle = (
    <Pressable accessibilityRole="button" accessibilityLabel={says} accessibilityState={{ selected: mark !== null }} onPress={onTap} hitSlop={6}>
      <MarkCircle mark={mark} each={each} />
    </Pressable>
  );
  return (
    // Tapping anywhere on the row marks it. A screen reader is given the mark at the end instead.
    <Pressable
      accessible={false}
      focusable={false}
      tabIndex={-1}
      onPress={onTap}
      style={[
        { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 10, borderRadius: 22, borderWidth: 2, borderColor: mark === 1 ? colors.button : mark === 2 ? colors.accent : 'transparent', backgroundColor: colors.card },
        Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null,
      ]}>
      {picture}
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={16} weight="extra" lines={2}>
          {name}
        </T>
        {about ? (
          <T size={13} color={colors.textMuted} lines={1}>
            {about}
          </T>
        ) : null}
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Pressable accessibilityRole="link" accessibilityLabel={`Open the idea: ${name}`} onPress={onOpen} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <T size={13} weight="extra" color={colors.link} style={{ textDecorationLine: 'underline' }}>
              Open the idea
            </T>
          </Pressable>
          {onMore ? <MoreDots label={`More about ${name}`} onPress={onMore} /> : null}
        </View>
      </View>
      {ring ? ring(circle) : circle}
    </Pressable>
  );
}

/** The three dots that open a menu about one row. */
export function MoreDots({ label, onPress }: { label: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      hitSlop={10}
      style={({ pressed }) => ({ width: 28, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <ActionIcon name="more" size={18} color={colors.textMuted} />
    </Pressable>
  );
}

// ---------- How it stands ----------

/** Someone who picked an option: their circle, with a small 1 or 2 for a first or second choice. */
export type Picker = { key: string; name: string; color: string; photo: string | null; place: number };

/**
 * One option in the standings: its place, picture, name and score, a bar, and the circles of the
 * people who picked it. The one ahead has an edge in the button colour. With `onOpen` the row
 * opens the option's idea.
 */
export function StandingRow({
  place,
  picture,
  name,
  score,
  part,
  pickers,
  ahead,
  each,
  onOpen,
  onMore,
}: {
  place: number;
  picture: ReactNode;
  name: string;
  /** The score in two parts, drawn in two sizes: "6" and "points". */
  score: { count: string; word: string };
  /** How much of the bar is filled, from 0 to 1. */
  part: number;
  pickers: Picker[];
  ahead: boolean;
  each: Each;
  onOpen?: () => void;
  onMore?: () => void;
}) {
  const { colors, dark } = useTheme();
  const who = pickers.length === 0 ? 'Nobody yet' : pickers.map((p) => (each === 2 ? `${p.name}, ${p.place === 1 ? 'first' : 'second'} choice` : p.name)).join('. ');
  return (
    <Pressable
      accessible={false}
      focusable={false}
      tabIndex={-1}
      disabled={!onOpen}
      onPress={onOpen}
      style={[{ borderRadius: 20, backgroundColor: colors.card, borderWidth: 2, borderColor: ahead ? colors.button : 'transparent', padding: 12, gap: 8 }, onOpen && Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null]}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <T size={18} weight="black" center style={{ width: 26 }}>
          {place}
        </T>
        {picture}
        <Pressable
          accessibilityRole={onOpen ? 'button' : 'text'}
          accessibilityLabel={`Place ${place}. ${name}. ${score.count} ${score.word}. ${who}.${onOpen ? ' Open the idea.' : ''}`}
          disabled={!onOpen}
          onPress={onOpen}
          style={{ flex: 1, minWidth: 0 }}>
          <T size={15} weight="extra" lines={1}>
            {name}
          </T>
        </Pressable>
        <T size={15} weight="black" lines={1}>
          {score.count}{' '}
          <T size={12} color={colors.textMuted}>
            {score.word}
          </T>
        </T>
        {onMore ? <MoreDots label={`More about ${name}`} onPress={onMore} /> : null}
      </View>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.today }}>
        <View style={{ width: `${Math.round(part * 100)}%`, height: 8, borderRadius: 4, backgroundColor: ahead ? colors.button : colors.accent }} />
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', alignContent: 'center', minHeight: 30, rowGap: 6 }}>
        {pickers.length === 0 ? (
          <T size={12} color={colors.textMuted}>
            Nobody yet
          </T>
        ) : (
          pickers.map((picker) => (
            <View key={picker.key} style={{ marginRight: each === 2 ? 10 : 6 }}>
              <View style={{ width: 28, height: 28, borderRadius: 14, borderWidth: 2, borderColor: colors.white, overflow: 'hidden' }}>
                <Avatar name={picker.name} color={picker.color} photo={picker.photo} size={24} />
              </View>
              {each === 2 ? (
                <View
                  style={{
                    position: 'absolute',
                    right: -8,
                    bottom: -4,
                    width: 20,
                    height: 20,
                    borderRadius: 10,
                    borderWidth: 2,
                    borderColor: colors.card,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: picker.place === 1 ? colors.button : colors.accent,
                  }}>
                  <T size={10} weight="black" color={picker.place === 1 ? colors.onButton : dark ? colors.ink : colors.white}>
                    {picker.place}
                  </T>
                </View>
              ) : null}
            </View>
          ))
        )}
      </View>
    </Pressable>
  );
}

/**
 * How a poll stands, for someone who has voted: the options in order, the one ahead outlined,
 * with the ones nobody picked folded away after the rest. `onOpen` opens an option's idea and
 * `onMore` its menu.
 */
export function Standings({
  view,
  group,
  unfolded,
  onUnfold,
  onOpen,
  onMore,
}: {
  view: PollView;
  group: Pick<GroupData, 'members' | 'lists'>;
  unfolded: boolean;
  onUnfold: () => void;
  onOpen: (idea: Idea) => void;
  onMore?: (idea: Idea) => void;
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
        onMore={onMore ? () => onMore(idea) : undefined}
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

/**
 * The two buttons at the foot of a poll someone has voted in: "Change my vote" and "Close the
 * poll". They share a row, so each is a little shorter and tighter than a button on its own.
 * `ring` is for the practice poll only, which puts its mark round "Close the poll".
 */
export function PollFootPair({ onChange, onClosePoll, ring }: { onChange: () => void; onClosePoll: () => void; ring?: (drawn: ReactNode) => ReactNode }) {
  const pair = { height: 52, borderRadius: 26, paddingHorizontal: 10 };
  const close = <Button label="Close the poll" small style={ring ? pair : [pair, { flex: 1 }]} onPress={onClosePoll} />;
  return (
    <View style={{ flexDirection: 'row', gap: 8 }}>
      <Button label="Change my vote" kind="outline" small style={[pair, { flex: 1 }]} onPress={onChange} />
      {/* With a mark round it, the box that holds the mark is what takes the button's half of the row. */}
      {ring ? <View style={{ flex: 1 }}>{ring(close)}</View> : close}
    </View>
  );
}
