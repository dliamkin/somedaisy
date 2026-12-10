import { Platform, Pressable, View } from 'react-native';

import type { Idea, List } from '@/lib/data';
import { cardPicture } from '@/lib/pictures';
import { eachOf, optionsLine, votedLine, type Poll } from '@/lib/polls';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { FlowerField } from './flower-outlines';
import { OptionPicture, PollLabel, VotedLabel } from './poll-bits';
import { Button, T } from './ui';

// How many of the options' pictures a card shows, overlapping, and how big each is.
const PICTURES = 4;
const PICTURE = 30;

/**
 * An open poll on the group's page: its question, a few of its options' pictures, how many have
 * voted, and one button. "Vote" for someone who has not, "See how it stands" for someone who
 * has. The whole card opens the poll. Its edge is the accent colour, where a plan's card has the
 * button colour, so the two rows read differently.
 *
 * `options` are the poll's ideas in the order they were added. `all` is every list of the group,
 * which decides the colour of the tile an option without a picture gets.
 */
export function PollCard({
  poll,
  options,
  all,
  voted,
  votedCount,
  of,
  onOpen,
  onMore,
}: {
  poll: Poll;
  options: Idea[];
  all: List[];
  /** Whether the person looking has voted. */
  voted: boolean;
  /** How many members have voted, and how many members there are. */
  votedCount: number;
  of: number;
  onOpen: () => void;
  /** Opens the poll's menu. Without it the card has no "..." button. */
  onMore?: () => void;
}) {
  const { colors, shadow } = useTheme();
  const part = of > 0 ? Math.min(1, votedCount / of) : 0;
  return (
    // Tapping anywhere on the card opens the poll. A screen reader is given the button inside instead.
    <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={onOpen} style={[{ flex: 1 }, Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null]}>
      <View style={[{ flex: 1, borderRadius: 24, backgroundColor: colors.card, borderWidth: 2, borderColor: colors.accent }, shadow]}>
        {/* The outer box carries the shadow. This one cuts the flowers to the card's rounded shape. */}
        <View style={{ flex: 1, borderRadius: 22, overflow: 'hidden', padding: 14, gap: 10 }}>
          <FlowerField shift={7} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <PollLabel />
            {voted ? <VotedLabel /> : null}
            <View style={{ flex: 1 }} />
            {onMore ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={`More about the poll: ${poll.question}`}
                onPress={onMore}
                hitSlop={8}
                style={({ pressed }) => ({ width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
                <ActionIcon name="more" size={20} color={colors.textMuted} />
              </Pressable>
            ) : (
              <View style={{ height: 32 }} />
            )}
          </View>
          <T size={18} weight="black" lines={2}>
            {poll.question}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            {options.length > 0 ? (
              <View style={{ flexDirection: 'row' }}>
                {options.slice(0, PICTURES).map((idea, at) => (
                  <View key={idea.id} style={{ width: PICTURE, height: PICTURE, borderRadius: 10, borderWidth: 2, borderColor: colors.card, overflow: 'hidden', marginLeft: at === 0 ? 0 : -8 }}>
                    <OptionPicture picture={cardPicture(idea)} list={all.find((l) => l.id === idea.list_id)} all={all} size={PICTURE - 4} round={8} />
                  </View>
                ))}
              </View>
            ) : null}
            <T size={13} weight="bold" color={colors.textMuted} lines={1} style={{ flex: 1 }}>
              {optionsLine(options.length, eachOf(poll))}
            </T>
          </View>
          {/* Pushed to the foot, so cards of different heights in one row end the same way. */}
          <View style={{ flex: 1 }} />
          <View style={{ gap: 6 }}>
            <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.today }}>
              <View style={{ width: `${Math.round(part * 100)}%`, height: 6, borderRadius: 3, backgroundColor: colors.accent }} />
            </View>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <T size={12} weight="bold" color={colors.textMuted} style={{ flex: 1 }}>
                {votedLine(votedCount, of)}
              </T>
              <Button
                label={voted ? 'See how it stands' : 'Vote'}
                kind={voted ? 'outline' : 'primary'}
                small
                onPress={onOpen}
                accessibilityLabel={`${voted ? 'See how it stands' : 'Vote'}: ${poll.question}`}
                style={voted ? null : { paddingHorizontal: 26 }}
              />
            </View>
          </View>
        </View>
      </View>
    </Pressable>
  );
}
