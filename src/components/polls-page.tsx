import { Pressable, View } from 'react-native';

import { POLLS_INTRO, type PastPoll } from '@/lib/poll-page';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { ForwardIcon } from './daisy';
import { ListIcon } from './list-tile';
import { DashedButton, MarkCircle } from './poll-bits';
import { T } from './ui';

// The pieces of the Polls page (src/app/group/[id]/polls.tsx) that are its own: what it says to a
// group that has never had a poll, and the row a closed poll is listed as. An open poll is drawn
// there by its card (src/components/poll-card.tsx).

// The marks in the picture: the first option was given second place and the second one first,
// which is a poll asking for a top two, part way through someone's vote.
const MARKS: (1 | 2 | null)[] = [2, 1, null];

/**
 * A small made-up poll: a question and three options, two of them marked. It is a picture of
 * what a poll looks like and nothing more: it takes no taps, and a screen reader passes it by.
 * The marks are the app's own, drawn smaller.
 */
function PollPicture() {
  const { colors } = useTheme();
  const { question, options } = POLLS_INTRO.picture;
  // Each option's picture is a plain tile, in three of the app's pastels.
  const tiles = [colors.peach, colors.rose, colors.mint];
  return (
    <View
      pointerEvents="none"
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ borderRadius: 24, borderWidth: 2, borderColor: colors.accent, backgroundColor: colors.card, padding: 14, gap: 8 }}>
      <T size={14} weight="black" lines={1}>
        {question}
      </T>
      {options.map((name, at) => (
        <View key={name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, height: 52, paddingHorizontal: 8, borderRadius: 16, backgroundColor: colors.background }}>
          <View style={{ width: 36, height: 36, borderRadius: 10, backgroundColor: tiles[at % tiles.length] }} />
          {/* On the narrowest phones the longest name takes a second line, which the row has room for. */}
          <T size={14} weight="extra" lines={2} style={{ flex: 1, minWidth: 0, lineHeight: 17 }}>
            {name}
          </T>
          <MarkCircle mark={MARKS[at] ?? null} each={2} size={36} />
        </View>
      ))}
    </View>
  );
}

/**
 * What the Polls page shows before a group's first poll: the picture of a poll, what one is for
 * in two lines, and three questions to start from. A tap on a question is `onStart` with it, and
 * the page opens a new poll with it filled in. Without `onStart` the questions are left out, for
 * a group that cannot start a poll yet.
 */
export function PollsIntro({ onStart }: { onStart?: (question: string) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ gap: 18 }}>
      <PollPicture />
      <View style={{ gap: 6 }}>
        <T size={22} weight="black" center>
          {POLLS_INTRO.title}
        </T>
        <T size={15} weight="medium" color={colors.textMuted} center style={{ lineHeight: 21 }}>
          {POLLS_INTRO.words}
        </T>
      </View>
      {onStart ? (
        <View style={{ gap: 8 }}>
          <T size={13} color={colors.textMuted} center>
            {POLLS_INTRO.startFrom}
          </T>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 8 }}>
            {POLLS_INTRO.starters.map((question) => (
              <DashedButton key={question} chip label={question} says={`Start a poll: ${question}`} onPress={() => onStart(question)} />
            ))}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/**
 * One closed poll under "Past polls": a trophy, the question, and one line saying what won and
 * when. The whole row opens the closed poll. A long winner's name is cut short, so "won" and the
 * day are always there to read. A poll that closed with no winner has a quiet mark in place of
 * the trophy, which would say something had won.
 */
export function PastPollRow({ poll, onOpen }: { poll: PastPoll; onOpen: () => void }) {
  const { colors, shadow } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${poll.question}. ${poll.won}. ${poll.when}. Open the poll.`}
      onPress={onOpen}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 12, borderRadius: 20, backgroundColor: colors.card, opacity: pressed ? 0.8 : 1 }, shadow]}>
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: poll.winner !== null ? colors.daisyCenter : colors.today }}>
        {poll.winner !== null ? <ListIcon name="trophy" size={18} color={colors.ink} /> : <ActionIcon name="poll" size={18} color={colors.textMuted} />}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={16} weight="extra" lines={2}>
          {poll.question}
        </T>
        {poll.winner !== null ? (
          // Two pieces on one line: the winner's name, cut short when it is long, and "won · today", always whole.
          <View style={{ flexDirection: 'row', gap: 4 }}>
            <T size={13} color={colors.textMuted} lines={1} style={{ flexShrink: 1, minWidth: 0 }}>
              {poll.winner}
            </T>
            <T size={13} color={colors.textMuted} lines={1} style={{ flexShrink: 0 }}>
              {poll.tail}
            </T>
          </View>
        ) : (
          <T size={13} color={colors.textMuted} lines={1}>
            {poll.line}
          </T>
        )}
      </View>
      <ForwardIcon size={18} color={colors.link} />
    </Pressable>
  );
}
