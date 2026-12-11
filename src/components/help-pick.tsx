import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { Idea, List } from '@/lib/data';
import { HELP_SAYS, HELP_TITLE, OTHER_WAYS, WHICH_IDEA, type HelpWay } from '@/lib/help-pick';
import { cardPicture } from '@/lib/pictures';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { ForwardIcon } from './daisy';
import { ListIcon } from './list-tile';
import { OptionPicture, OptionRow } from './poll-bits';
import { Sheet } from './sheet';
import { Button, T } from './ui';

// "Help us pick", drawn (the rules are src/lib/help-pick.ts): the sheet behind the left button at
// the foot of a group's page, with the ways a group can decide as large rows.

/** How round a way's row is. The practice poll's mark goes round a row and has to match it. */
export const WAY_ROUND = 22;
// The box the picture of a way sits in.
const PICTURE = 52;
// What the sheet has besides its rows: its handle, its title and the room round them, and a strip
// of the dimmed page above it to tap. The list of ideas has "Back" under it as well.
const AROUND_WAYS = 130;
const AROUND_LIST = 180;

/** The picture for each way. The sparkle is the daisy's yellow where that can be seen, which is on a dark box. */
function WayPicture({ way }: { way: HelpWay }) {
  const { colors, dark } = useTheme();
  if (way === 'poll') return <ActionIcon name="poll" size={26} color={colors.accentText} />;
  if (way === 'day') return <ListIcon name="calendar" size={26} color={colors.link} />;
  return <ListIcon name="sparkle" size={26} color={dark ? colors.daisyCenter : colors.link} />;
}

/** One way to decide, as a large row: its picture, its name, one line about it, and an arrow. */
function WayRow({ way, onPress }: { way: HelpWay; onPress: () => void }) {
  const { colors } = useTheme();
  const says = HELP_SAYS[way];
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${says.title}. ${says.about}`}
      onPress={onPress}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: 14,
        padding: 14,
        borderRadius: WAY_ROUND,
        borderWidth: 2,
        borderColor: pressed ? colors.outline : colors.line,
        backgroundColor: colors.background,
      })}>
      <View style={{ width: PICTURE, height: PICTURE, borderRadius: 18, backgroundColor: colors.selected, alignItems: 'center', justifyContent: 'center' }}>
        <WayPicture way={way} />
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <T size={17} weight="black">
          {says.title}
        </T>
        {/* Two lines on most phones. On a narrow one it takes as many as it needs, and the row grows, so no words are cut. */}
        <T size={13} color={colors.textMuted} style={{ lineHeight: 18 }}>
          {says.about}
        </T>
      </View>
      <ForwardIcon size={20} color={colors.link} />
    </Pressable>
  );
}

/**
 * The ways a group can decide, one under the other. `ways` is which of them this group can use
 * (`helpWays`).
 *
 * `ring` is for the practice poll only (src/components/tour-poll.tsx), which draws these very rows
 * and puts its mark round one of them (see `ring` on the idea's card).
 */
export function HelpWays({ ways, onWay, ring }: { ways: readonly HelpWay[]; onWay: (way: HelpWay) => void; ring?: { way: HelpWay; mark: (drawn: ReactNode) => ReactNode } }) {
  return (
    <View style={{ gap: 10 }}>
      {ways.map((way) => {
        const row = <WayRow way={way} onPress={() => onWay(way)} />;
        return <View key={way}>{ring?.way === way ? ring.mark(row) : row}</View>;
      })}
    </View>
  );
}

/**
 * The sheet "Help us pick" opens. "Surprise us" and "Ask everyone" each lead to a page, so a tap
 * on one is handed to the group's page (`onWay`). "Find a day" needs to know which idea first, so
 * the sheet turns into "Which idea?": `ideas` are the ones a day can be found for, in order
 * (`ideasForADay`), and `lineFor` is the line under each. A tap on one is `onIdea`. "Back" brings
 * the ways back.
 *
 * Like any sheet, it has to be placed last in the page's outermost box.
 */
export function HelpPickSheet({
  ways,
  ideas,
  lists,
  lineFor,
  onWay,
  onIdea,
  onClose,
}: {
  ways: readonly HelpWay[];
  ideas: Idea[];
  lists: List[];
  lineFor: (idea: Idea) => string | null;
  onWay: (way: Exclude<HelpWay, 'day'>) => void;
  onIdea: (idea: Idea) => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [choosing, setChoosing] = useState(false);
  // The screen, less the parts of it the phone keeps for itself.
  const screen = height - insets.top - insets.bottom;

  // The last idea may be given a date by someone else while the list is open. Then there is nothing to list.
  if (choosing && ideas.length > 0) {
    return (
      <Sheet title={WHICH_IDEA} onClose={onClose}>
        {/* A group can have many ideas without a date. The list scrolls, and the sheet stays shorter than the screen. */}
        <ScrollView style={{ maxHeight: Math.max(132, Math.min(height * 0.55, screen - AROUND_LIST)) }} contentContainerStyle={{ gap: 4 }}>
          {ideas.map((idea) => (
            <OptionRow
              key={idea.id}
              picture={<OptionPicture picture={cardPicture(idea)} list={lists.find((l) => l.id === idea.list_id)} all={lists} />}
              name={idea.title}
              about={lineFor(idea)}
              right={<ForwardIcon size={18} color={colors.link} />}
              onPress={() => onIdea(idea)}
            />
          ))}
        </ScrollView>
        <Button label={OTHER_WAYS} kind="ghost" small onPress={() => setChoosing(false)} />
      </Sheet>
    );
  }

  return (
    <Sheet title={HELP_TITLE} onClose={onClose}>
      {/* On a very short screen, or with large letters, the rows are taller than the screen. Then they scroll. */}
      <ScrollView style={{ maxHeight: Math.max(132, screen - AROUND_WAYS) }}>
        <HelpWays ways={ways} onWay={(way) => (way === 'day' ? setChoosing(true) : onWay(way))} />
      </ScrollView>
    </Sheet>
  );
}
