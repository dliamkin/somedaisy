import { Children, useState, type ReactNode } from 'react';
import { Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { WEEKDAYS } from '@/lib/plans';
import { useTheme } from '@/lib/theme';

import { ForwardIcon } from './daisy';
import { useFinger } from './list-strip';
import { ListIcon } from './list-tile';
import { MorphChip } from './morph-chip';
import { GUTTER, T } from './ui';

/**
 * The button that finishes a plan. Before the start time it is a quiet "Did it early", so nobody
 * taps it by accident before the plan happens. From the start time on it is a filled "We did it!".
 * Both lead to the same confirmation, which the button turns into in place, so the one to tap
 * next is under the same finger.
 */
export function FinishChip({
  started,
  confirming,
  onAskDone,
  onDone,
}: {
  /** Whether the plan's start time has come. */
  started: boolean;
  /** True once "We did it!" or "Did it early" has been tapped, while the app asks to be sure. */
  confirming: boolean;
  onAskDone: () => void;
  onDone: () => void;
}) {
  return (
    <MorphChip
      tone={started ? 'primary' : 'outline'}
      label={confirming ? 'Yes, mark as done' : started ? 'We did it!' : 'Did it early'}
      selected={confirming}
      onPress={confirming ? onDone : onAskDone}
    />
  );
}

/** What marking a plan as done does, said under the buttons while the app asks to be sure. */
export function DoneNote() {
  const { colors } = useTheme();
  return (
    <T size={13} color={colors.textMuted}>
      It moves from the list to &quot;Things we did&quot; for everyone.
    </T>
  );
}

/**
 * The buttons that finish a plan, on an idea's card in a list (see `FinishChip`). The way out of
 * the confirmation is "Not yet", at the left. The note goes underneath.
 *
 * `lead` is something to sit at the left of the button until then, on the same row: the card
 * puts the plan's date there. Where the two will not fit side by side, on a narrow phone, the
 * button goes under it, still at the right.
 */
export function DoneButtons({
  started,
  confirming,
  onAskDone,
  onDone,
  onNotYet,
  lead,
}: {
  /** Whether the plan's start time has come. */
  started: boolean;
  /** True once "We did it!" or "Did it early" has been tapped, while the app asks to be sure. */
  confirming: boolean;
  onAskDone: () => void;
  onDone: () => void;
  onNotYet: () => void;
  lead?: ReactNode;
}) {
  return (
    <>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'flex-end', gap: 6 }}>
        {confirming ? <MorphChip tone="quiet" label="Not yet" onPress={onNotYet} /> : (lead ?? null)}
        {/* Pushed to the right by the room left over, whether it is beside what is at the left or under it. */}
        <View style={{ marginLeft: 'auto' }}>
          <FinishChip started={started} confirming={confirming} onAskDone={onAskDone} onDone={onDone} />
        </View>
      </View>
      {confirming ? <DoneNote /> : null}
    </>
  );
}

/**
 * The day a plan is for, in a box: the day of the week over the date. It sits over a picture, so
 * it has a shadow to lift it off whatever the picture is.
 */
export function DateTile({ when }: { when: Date }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{ width: 52, height: 56, borderRadius: 14, backgroundColor: colors.selected, alignItems: 'center', justifyContent: 'center', gap: 1, boxShadow: `0 4px 10px ${colors.shadowStrong}` }}>
      <T size={12} weight="extra" color={colors.accentText} style={{ lineHeight: 13, letterSpacing: 0.5 }}>
        {WEEKDAYS[when.getDay()].toUpperCase()}
      </T>
      <T size={22} weight="black" style={{ lineHeight: 24 }}>
        {when.getDate()}
      </T>
    </View>
  );
}

// The heading's words are this tall, and the Calendar link beside them is a tap target of the
// second height. The row is made as tall as the tap target, and the block takes the difference
// back from the space around the row, so the row sits as if it were only as tall as its words.
// (A tap target that only hung out past its row would not be felt there on Android.)
const WORDS = 20;
const TAP = 44;
const REACH = (TAP - WORDS) / 2;
// The space between the heading and the plans under it, and how much closer the heading sits to
// what is above it than the page's own space between things would put it.
const UNDER_HEADING = 16;
const CLOSER = 4;

/**
 * A row of cards on a group's page under its heading: the plans that are coming up, the open
 * polls. `heading` is a `RowHeading`. `children` are the cards: one card, or a row of them
 * (`ComingUpRow`). With none there is only the heading.
 */
export function HeadedRow({ heading, children }: { heading: ReactNode; children?: ReactNode }) {
  return (
    <View style={{ marginTop: -REACH - CLOSER, marginBottom: children ? 0 : -REACH, gap: UNDER_HEADING - REACH }}>
      {heading}
      {children}
    </View>
  );
}

/**
 * The words over a row of cards: what they are, how many there are, and one thing to do at the
 * right. With none, `none` is said instead, more quietly, and the thing to do stays.
 */
export function RowHeading({
  title,
  none,
  count,
  countSays,
  action,
}: {
  title: string;
  /** What the heading says when there is nothing under it: "Nothing coming up". */
  none: string;
  count: number;
  /** The count for a screen reader: "2 plans". */
  countSays: string;
  action?: RowActionProps;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: TAP }}>
      {count > 0 ? (
        <>
          <T size={15} weight="black" lines={1}>
            {title}
          </T>
          <View accessibilityLabel={countSays} style={{ paddingHorizontal: 8, paddingVertical: 1, borderRadius: 10, backgroundColor: colors.today }}>
            <T size={12} weight="extra">
              {count}
            </T>
          </View>
        </>
      ) : (
        <T size={15} weight="black" color={colors.textMuted} lines={1}>
          {none}
        </T>
      )}
      <View style={{ flex: 1 }} />
      {action ? <RowAction {...action} /> : null}
    </View>
  );
}

/** The one thing to do at the right of a row's heading, as quiet words in the link colour: "Calendar", "New poll". */
export type RowActionProps = {
  label: string;
  /** What a screen reader says in place of the label. */
  says?: string;
  /** A small picture before the label. */
  icon?: ReactNode;
  /** A number after the label, such as how many past polls there are. */
  count?: number;
  /** An arrow after the label, for something that opens another page. */
  forward?: boolean;
  onPress: () => void;
};

export function RowAction({ label, says, icon, count, forward, onPress }: RowActionProps) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={says ?? label}
      onPress={onPress}
      style={({ pressed }) => ({ height: TAP, flexDirection: 'row', alignItems: 'center', gap: 5, opacity: pressed ? 0.7 : 1 })}>
      {icon}
      <T size={13} weight="extra" color={colors.link}>
        {label}
      </T>
      {count === undefined ? null : (
        <T size={13} weight="extra" color={colors.link} style={{ opacity: 0.7 }}>
          {count}
        </T>
      )}
      {forward ? <ForwardIcon size={12} color={colors.link} /> : null}
    </Pressable>
  );
}

/**
 * The plans that are coming up, under their heading. `children` are the plans: one idea's card,
 * or the row of them (`ComingUpRow`). With none there is only the heading, which then says so and
 * keeps the way to the calendar, since the calendar also shows what the group has done.
 */
export function ComingUp({ count, onCalendar, children }: { count: number; onCalendar: () => void; children?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <HeadedRow
      heading={
        <RowHeading
          title="Coming up"
          none="Nothing coming up"
          count={count}
          countSays={count === 1 ? '1 plan' : `${count} plans`}
          action={{ label: 'Calendar', says: count > 0 ? 'Calendar. See all plans' : 'Calendar', icon: <ListIcon name="calendar" size={17} color={colors.link} />, forward: true, onPress: onCalendar }}
        />
      }>
      {children}
    </HeadedRow>
  );
}

// How much of the next card shows at the edge of the screen, which says there are more, and the
// space between two cards.
const PEEK = 24;
const BETWEEN = 12;
// The room the row keeps above and below its cards, so the outline round a card and the shadow
// under it are not cut off at the row's edge.
const ABOVE = 4;
const BELOW = 14;
// The widest the page gets (see `CoverPage`), for the first moment, before the row has been measured.
const PAGE = 480;

/**
 * Every plan that is coming up, soonest first, in one row that slides sideways. `children` are
 * the plans' cards, each given the same width: a little less than the page, so the next one shows
 * at the edge. They are all as tall as the tallest of them. The row reaches both edges of the screen, so a card slides off the edge and not
 * off an invisible line, and it stops with a card at the page's own left edge.
 */
export function ComingUpRow({ children }: { children: ReactNode }) {
  const screen = useWindowDimensions();
  const finger = useFinger();
  // How wide the row is, edge of the screen to edge of the screen.
  const [wide, setWide] = useState(0);
  const across = wide > 0 ? wide : Math.min(screen.width, PAGE);
  const card = Math.max(240, across - GUTTER - BETWEEN - PEEK);
  return (
    <ScrollView
      horizontal
      // A mouse has no other way to slide the row. A finger does not need the bar.
      showsHorizontalScrollIndicator={!finger}
      snapToInterval={card + BETWEEN}
      snapToAlignment="start"
      decelerationRate="fast"
      onLayout={(event) => {
        const { width } = event.nativeEvent.layout;
        if (Math.abs(width - wide) > 0.5) setWide(width);
      }}
      // The room kept under the cards is taken back, so what follows sits where it would under a
      // single card. Not with a mouse: the bar it drags is in that room.
      style={{ marginHorizontal: -GUTTER, marginTop: -ABOVE, marginBottom: finger ? -BELOW : 0, flexGrow: 0 }}
      contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: ABOVE, paddingBottom: BELOW, gap: BETWEEN, alignItems: 'stretch' }}>
      {Children.map(children, (plan) => (
        <View style={{ width: card }}>{plan}</View>
      ))}
    </ScrollView>
  );
}
