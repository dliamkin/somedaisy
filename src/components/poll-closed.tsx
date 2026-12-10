import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import type { GroupData, Idea } from '@/lib/data';
import { lookFor } from '@/lib/looks';
import { cardPicture } from '@/lib/pictures';
import { closedParts, nowOnLine, OTHERS_SHOWN, othersHeading, othersNote, undoLine, wonLine, type PollView } from '@/lib/poll-page';
import { scoreWords, type Standing } from '@/lib/polls';
import { useTheme } from '@/lib/theme';

import { CheckIcon, ForwardIcon } from './daisy';
import { ListBanner } from './list-tile';
import { GroupPickLabel, OptionPicture } from './poll-bits';
import { Button, Card, Chip, T } from './ui';

const RADIUS = 26;
const EDGE = 3;

/**
 * A closed poll: what the group picked, as a large card, and the rest in order under it.
 *
 * The winner's card says where the idea is now and opens it. `onPlan` is given only when the
 * winner can be planned: its list gives dates and it has none yet. Each of the rest opens its
 * idea, where one the poll still holds can be put on a list.
 *
 * `undo` is given for the ten minutes after closing: how many minutes are left, and what to do.
 */
export function ClosedPoll({
  view,
  group,
  onOpen,
  onPlan,
  undo,
}: {
  view: PollView;
  group: Pick<GroupData, 'lists'>;
  onOpen: (idea: Idea) => void;
  onPlan?: (idea: Idea) => void;
  undo?: { minutes: number; busy: boolean; onUndo: () => void } | null;
}) {
  const { colors } = useTheme();
  // "See all": the rest, past the first few.
  const [all, setAll] = useState(false);
  const parts = closedParts(view);
  const { winner } = parts;
  const ideaOf = (row: Standing) => view.options.find((idea) => idea.id === row.ideaId) ?? null;
  const listOf = (idea: Idea) => group.lists.find((l) => l.id === idea.list_id) ?? null;
  const shown = all ? parts.others : parts.others.slice(0, OTHERS_SHOWN);
  const held = parts.others.filter((row) => view.held.has(row.ideaId)).length;
  const note = othersNote(held, parts.others.length - held);

  return (
    <>
      {winner ? (
        <Winner
          idea={winner}
          group={group}
          said={parts.won ? wonLine(parts.won, view.each) : null}
          where={nowOnLine(listOf(winner)?.name, view.finished.has(winner.id))}
          onOpen={() => onOpen(winner)}
          onPlan={onPlan ? () => onPlan(winner) : undefined}
        />
      ) : (
        <Card style={{ gap: 6 }}>
          {parts.winnerTitle ? (
            <>
              <View style={{ flexDirection: 'row' }}>
                <GroupPickLabel words="The group picked this" />
              </View>
              <T size={20} weight="black" style={{ lineHeight: 24, letterSpacing: -0.3 }}>
                {parts.winnerTitle}
              </T>
              <T size={14} weight="medium" color={colors.textMuted}>
                The idea has since been deleted.
              </T>
            </>
          ) : (
            <>
              <T size={18} weight="black">
                No winner
              </T>
              <T size={14} weight="medium" color={colors.textMuted}>
                Nobody had voted when the poll was closed.
              </T>
            </>
          )}
        </Card>
      )}

      {undo ? (
        <View style={{ gap: 6, alignItems: 'flex-start' }}>
          <Chip soft label={undo.busy ? 'Undoing...' : 'Closed by mistake? Undo'} accessibilityLabel="Undo closing the poll" onPress={undo.busy ? undefined : undo.onUndo} />
          <T size={13} color={colors.textMuted}>
            {undoLine(undo.minutes)}
          </T>
        </View>
      ) : null}

      {parts.others.length > 0 ? (
        <Card style={{ padding: 14, gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 28 }}>
            <T size={16} weight="black">
              {othersHeading(parts.others.length, Boolean(parts.winnerTitle))}
            </T>
            {!all && parts.others.length > OTHERS_SHOWN ? (
              <Pressable accessibilityRole="button" accessibilityLabel={`See all ${parts.others.length}`} onPress={() => setAll(true)} hitSlop={10} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
                <T size={14} weight="extra" color={colors.link}>
                  See all
                </T>
              </Pressable>
            ) : null}
          </View>
          <View>
            {shown.map((row, at) => {
              const idea = ideaOf(row);
              if (!idea) return null;
              const score = scoreWords(row.score, view.each);
              return (
                <View key={row.ideaId}>
                  {at > 0 ? <View style={{ height: 1, backgroundColor: colors.line }} /> : null}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`${idea.title}. ${score}. Open the idea.`}
                    onPress={() => onOpen(idea)}
                    style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingVertical: 8, opacity: pressed ? 0.7 : 1 })}>
                    <T size={13} weight="black" color={colors.textMuted} style={{ width: 20, textAlign: 'center' }}>
                      {row.place}
                    </T>
                    <OptionPicture picture={cardPicture(idea)} list={listOf(idea)} all={group.lists} size={36} round={11} />
                    <T size={14} weight="extra" lines={2} style={{ flex: 1, minWidth: 0 }}>
                      {idea.title}
                    </T>
                    <T size={12} weight="extra" color={colors.textMuted}>
                      {score}
                    </T>
                    <ForwardIcon color={colors.textMuted} size={11} />
                  </Pressable>
                </View>
              );
            })}
          </View>
          {note ? (
            <T size={13} color={colors.textMuted} style={{ paddingTop: 6 }}>
              {note}
            </T>
          ) : null}
        </Card>
      ) : null}
    </>
  );
}

/** The winner as a large card: its picture with "The group picked this" on it, its name and score over the foot, where it is now, and its buttons. */
function Winner({ idea, group, said, where, onOpen, onPlan }: { idea: Idea; group: Pick<GroupData, 'lists'>; said: string | null; where: string | null; onOpen: () => void; onPlan?: () => void }) {
  const { colors, shadow } = useTheme();
  const [broken, setBroken] = useState<string | null>(null);
  const found = cardPicture(idea);
  const picture = found && found !== broken ? found : null;
  const list = group.lists.find((l) => l.id === idea.list_id) ?? null;
  const look = lookFor(list, Math.max(0, list ? group.lists.indexOf(list) : 0));
  return (
    <View style={[{ borderRadius: RADIUS, borderWidth: EDGE, borderColor: colors.button, backgroundColor: colors.card }, shadow]}>
      <View style={{ height: 150, borderTopLeftRadius: RADIUS - EDGE, borderTopRightRadius: RADIUS - EDGE, overflow: 'hidden', backgroundColor: colors.background }}>
        {picture ? (
          <Image source={{ uri: picture }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" onError={() => setBroken(picture)} />
        ) : (
          <ListBanner icon={look.icon} color={look.color} />
        )}
        {/* The name is in white over the foot of the picture, which is darkened behind it. The same in both modes. */}
        <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 52, paddingHorizontal: 14, paddingBottom: 12 }}>
          <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
            <Defs>
              <LinearGradient id="poll-winner-fade" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.ink} stopOpacity={0} />
                <Stop offset="0.55" stopColor={colors.ink} stopOpacity={0.62} />
                <Stop offset="1" stopColor={colors.ink} stopOpacity={0.9} />
              </LinearGradient>
            </Defs>
            <Rect width={1} height={1} fill="url(#poll-winner-fade)" />
          </Svg>
          <T size={20} weight="black" color={colors.white} lines={2} style={{ lineHeight: 23, letterSpacing: -0.3 }}>
            {idea.title}
          </T>
          {said ? (
            <T size={13} weight="extra" color={colors.white} lines={1} style={{ opacity: 0.95 }}>
              {said}
            </T>
          ) : null}
        </View>
        <View style={{ position: 'absolute', left: 12, top: 12, right: 12, flexDirection: 'row' }}>
          <GroupPickLabel words="The group picked this" />
        </View>
      </View>
      <View style={{ padding: 14, gap: 12 }}>
        {where ? (
          <View style={{ flexDirection: 'row' }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 30, paddingVertical: 5, paddingHorizontal: 11, borderRadius: 15, backgroundColor: colors.mint, flexShrink: 1 }}>
              <CheckIcon color={colors.mintText} size={11} />
              <T size={13} weight="extra" color={colors.mintText} lines={2} style={{ flexShrink: 1 }}>
                {where}
              </T>
            </View>
          </View>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 10 }}>
          <Button label="Open the idea" kind="outline" small onPress={onOpen} style={{ flex: 1, paddingHorizontal: 8 }} />
          {onPlan ? <Button label="Plan it" small onPress={onPlan} style={{ flex: 1, paddingHorizontal: 8 }} /> : null}
        </View>
      </View>
    </View>
  );
}
