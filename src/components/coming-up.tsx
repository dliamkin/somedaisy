import { Children, useState, type ReactNode } from 'react';
import { ScrollView, useWindowDimensions, View } from 'react-native';

import { WEEKDAYS } from '@/lib/plans';
import { useTheme } from '@/lib/theme';

import { MorphChip } from './morph-chip';
import { useFinger } from './sideways-row';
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
 * The day a plan is for, in a box: the day of the week over the date. On a plan's card it sits
 * over a picture, so it has a shadow to lift it off whatever the picture is. `small` is the box
 * on a plan's small card under "Up next", which sits on the card's own colour and has none.
 */
export function DateTile({ when, small }: { when: Date; small?: boolean }) {
  const { colors } = useTheme();
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        { borderRadius: 14, backgroundColor: colors.selected, alignItems: 'center', justifyContent: 'center' },
        small ? { width: 44, height: 44 } : { width: 52, height: 56, gap: 1, boxShadow: `0 4px 10px ${colors.shadowStrong}` },
      ]}>
      <T size={small ? 10 : 12} weight="extra" color={colors.accentText} style={{ lineHeight: small ? 11 : 13, letterSpacing: 0.5 }}>
        {WEEKDAYS[when.getDay()].toUpperCase()}
      </T>
      <T size={small ? 18 : 22} weight="black" style={{ lineHeight: small ? 20 : 24 }}>
        {when.getDate()}
      </T>
    </View>
  );
}

// The heading's words are this tall. Nothing in a heading is tapped, so its row is no taller.
const WORDS = 20;
// The space between the heading and the cards under it, and how much closer the heading sits to
// what is above it than the page's own space between things would put it.
const UNDER_HEADING = 16;
const CLOSER = 4;

/**
 * Cards under their heading: what is up next on a group's page, the open polls on the Polls page.
 * `heading` is a `RowHeading`. `children` are the cards: one card, or a row of them
 * (`ComingUpRow`). With none there is only the heading, for a heading that has something to say
 * then (see `none` on `RowHeading`). `under` is the space between the heading's words and the
 * cards, for a row of small cards, which sit closer to their heading.
 */
export function HeadedRow({ heading, under = UNDER_HEADING, children }: { heading: ReactNode; under?: number; children?: ReactNode }) {
  return (
    <View style={{ marginTop: -CLOSER }}>
      {heading}
      {children ? <View style={{ marginTop: under }}>{children}</View> : null}
    </View>
  );
}

/**
 * The words over a row of cards: what they are, and how many there are. With no cards, `none`
 * is said instead, more quietly. A heading that does not count what is under it leaves `count`
 * out, and is its words alone: "Past polls".
 */
export function RowHeading({
  title,
  none,
  count,
  countSays,
}: {
  title: string;
  /** What the heading says when there is nothing under it: "No open polls". Left out by a heading that is only there with cards under it. */
  none?: string;
  count?: number;
  /** The count for a screen reader: "2 plans". */
  countSays?: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, height: WORDS }}>
      {count === undefined || count > 0 ? (
        <>
          <T size={15} weight="black" lines={1}>
            {title}
          </T>
          {count === undefined ? null : (
            <View accessibilityLabel={countSays} style={{ paddingHorizontal: 8, paddingVertical: 1, borderRadius: 10, backgroundColor: colors.today }}>
              <T size={12} weight="extra">
                {count}
              </T>
            </View>
          )}
        </>
      ) : (
        <T size={15} weight="black" color={colors.textMuted} lines={1}>
          {none}
        </T>
      )}
    </View>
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
 * Several cards under one heading, in one row that slides sideways: the small cards under "Up
 * next" (src/components/up-next.tsx), the open polls. `children` are the cards, each given the
 * same width: a little less than the page, so the next one shows at the edge. They are all as
 * tall as the tallest of them. The row reaches both edges of the screen, so a card slides off the
 * edge and not off an invisible line, and it stops with a card at the page's own left edge.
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
      {Children.map(children, (one) => (
        <View style={{ width: card }}>{one}</View>
      ))}
    </ScrollView>
  );
}
