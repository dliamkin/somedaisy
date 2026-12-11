import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { UP_NEXT_BUTTONS, upNextCount, type UpNextCard } from '@/lib/up-next';

import { ActionIcon } from './action-icons';
import { ComingUpRow, DateTile, HeadedRow, RowHeading } from './coming-up';
import { ForwardIcon } from './daisy';
import { ListIcon } from './list-tile';
import { T } from './ui';

// The outline round a card, and the space between it and what the card holds.
const EDGE = 2;
const PAD = 10;
// The box at the left of a card: a plan's day, or an icon.
const BOX = 44;
// A card's button is this tall. Its tap target is the whole height of the card.
const BUTTON = 36;
// The space between the heading's words and the cards. Less than under a row of whole cards,
// since these are small.
const UNDER_HEADING = 8;

/**
 * "Up next" on a group's page, under the shortcuts: one small card for everything that is under
 * way. A plan, an idea the group is finding a day for, an open poll. What each card says and the
 * order they go in is `upNext` in src/lib/up-next.ts.
 *
 * One card alone is as wide as the page. More than one go in the row that slides sideways, the
 * one the plans' whole cards were in before (`ComingUpRow`). With no cards there is nothing here,
 * not even the heading.
 *
 * `onOpen` is a tap on a card, which opens the thing it is about. `onAct` is a tap on its button,
 * on a card that has one: the one thing the card is waiting on this person for.
 *
 * `ring` is for the practice round only (src/components/tour.tsx), which draws this very section
 * and puts its mark round the one button to tap: `key` is that button's card, and `mark` is handed
 * the button and gives it back with the mark round it. A group's page never passes it.
 */
export function UpNext({
  cards,
  onOpen,
  onAct,
  ring,
}: {
  cards: UpNextCard[];
  onOpen: (card: UpNextCard) => void;
  onAct: (card: UpNextCard) => void;
  ring?: { key: string; mark: (drawn: ReactNode) => ReactNode };
}) {
  if (cards.length === 0) return null;
  const draw = (card: UpNextCard) => (
    <SmallCard key={card.key} card={card} onOpen={() => onOpen(card)} onAct={() => onAct(card)} mark={ring?.key === card.key ? ring.mark : undefined} />
  );
  return (
    <HeadedRow under={UNDER_HEADING} heading={<RowHeading title="Up next" count={cards.length} countSays={upNextCount(cards.length)} />}>
      {cards.length === 1 ? draw(cards[0]) : <ComingUpRow>{cards.map(draw)}</ComingUpRow>}
    </HeadedRow>
  );
}

/**
 * One card under "Up next": a box at the left, the name, a line under it, and at the right a
 * button when the card needs the person looking, or an arrow when it does not. The outline says
 * what kind of thing it is: the button colour for a plan, the accent colour for a poll, a faint
 * line for the rest.
 *
 * The card and its button are two buttons side by side, since a button must not hold another.
 */
function SmallCard({ card, onOpen, onAct, mark }: { card: UpNextCard; onOpen: () => void; onAct: () => void; mark?: (drawn: ReactNode) => ReactNode }) {
  const { colors } = useTheme();
  const edge = card.kind === 'plan' ? colors.button : card.kind === 'poll' ? colors.accent : colors.line;
  const button = card.action ? (
    <View style={{ height: BUTTON, borderRadius: BUTTON / 2, paddingHorizontal: 12, justifyContent: 'center', backgroundColor: colors.button }}>
      <T size={14} weight="extra" color={colors.onButton} lines={1}>
        {UP_NEXT_BUTTONS[card.action]}
      </T>
    </View>
  ) : null;
  return (
    <View style={{ flexDirection: 'row', alignItems: 'stretch', borderRadius: 20, borderWidth: EDGE, borderColor: edge, backgroundColor: colors.card }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={card.says}
        onPress={onOpen}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, padding: PAD, paddingRight: button ? 0 : PAD, opacity: pressed ? 0.7 : 1 })}>
        {card.day ? (
          <DateTile when={card.day} small />
        ) : (
          <View style={{ width: BOX, height: BOX, borderRadius: 14, backgroundColor: colors.selected, alignItems: 'center', justifyContent: 'center' }}>
            {card.kind === 'poll' ? <ActionIcon name="poll" size={22} color={colors.accentText} /> : <ListIcon name="calendar" size={22} color={colors.link} />}
          </View>
        )}
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={14} weight="extra" lines={1}>
            {card.title}
          </T>
          <T size={12} color={colors.textMuted} lines={1}>
            {card.line}
          </T>
        </View>
        {button ? null : <ForwardIcon size={18} color={colors.link} />}
      </Pressable>
      {button ? (
        // As tall as the card, so the tap target is taller than the button drawn in it.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={card.buttonSays ?? undefined}
          onPress={onAct}
          style={({ pressed }) => ({ justifyContent: 'center', paddingLeft: 8, paddingRight: PAD, opacity: pressed ? 0.7 : 1 })}>
          {mark ? mark(button) : button}
        </Pressable>
      ) : null}
    </View>
  );
}
