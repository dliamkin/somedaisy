import { useRef, type ReactNode } from 'react';
import { Pressable, ScrollView, View, type LayoutChangeEvent } from 'react-native';

import type { Shortcut, ShortcutKey } from '@/lib/shortcuts';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { ListIcon } from './list-tile';
import { SidewaysEdge, useFinger, useSidewaysRow, type Span } from './sideways-row';
import { GUTTER, T } from './ui';

// A chip is this tall, in a tap target of the second height. The row is as tall as the tap
// target, and takes the difference back from the space around it, so it sits as if it were only
// as tall as its chips. (A tap target that only hung out past its row would not be felt there on
// Android.)
const CHIP = 40;
const TAP = 44;
const REACH = (TAP - CHIP) / 2;
// The icon on a chip, and the space between two chips.
const ICON = 18;
const BETWEEN = 8;
// The small number on a chip that has something waiting.
const COUNT = 18;
// How wide the fade at the row's edge is. It is narrower than the one over the list tabs: on a
// phone 360 wide the count on the Polls chip ends 20 from the right edge, and a fade as wide as
// the tabs' would dim the one thing in the row that is asking to be seen.
const FADE = 24;
// The room a row keeps above and below its chips when one of them wears the practice round's
// ring, so the ring and its echo are not cut off at the row's edge (see `ring`).
const RING_ROOM = 18;

/**
 * The shortcuts at the top of a group's page, under its rank: the garden, the calendar, the
 * polls, the map and the things the group did, each a chip with an icon and a word. Which of them
 * a group has, and in what order, is `shortcutsFor` in src/lib/shortcuts.ts. A chip has a small
 * number after its word only while something behind it is waiting on the person looking, which
 * for now is open polls they have not voted in.
 *
 * The chips are on one row, which slides sideways when they do not all fit, by the rules the row
 * of list tabs follows (src/components/sideways-row.tsx): a fade and a small arrow where there
 * is more, and no scrollbar. The row reaches both edges of the screen, so a chip slides off the
 * edge and not off an invisible line, and it starts with a chip at the page's own left edge.
 *
 * `ring` is for the practice rounds only (src/components/tour.tsx and tour-map.tsx), which draw
 * this very row and put their mark round the one chip to tap: `key` is that chip, and `mark` is
 * handed it and gives it back with the mark round it. The row then keeps room for the mark, and
 * slides by itself, if it has to, so the marked chip is in view. A group's page never passes it.
 */
export function Shortcuts({
  items,
  onOpen,
  ring,
}: {
  items: Shortcut[];
  onOpen: (key: ShortcutKey) => void;
  ring?: { key: ShortcutKey; mark: (drawn: ReactNode) => ReactNode };
}) {
  const finger = useFinger();
  const row = useSidewaysRow();
  const room = ring ? RING_ROOM : 0;
  // Where the marked chip sits in the row, once it has been placed.
  const marked = useRef<Span | null>(null);
  const showMarked = () => {
    const chip = marked.current;
    const { x, width } = row.view.current;
    if (!chip || width === 0) return;
    const end = chip.x + chip.width + GUTTER;
    if (end > x + width) row.scroller.current?.scrollTo({ x: end - width, animated: false });
  };
  if (items.length === 0) return null;
  return (
    <View style={{ marginHorizontal: -GUTTER, marginVertical: -REACH - room }}>
      <ScrollView
        {...row.scroll}
        onLayout={(event: LayoutChangeEvent) => {
          row.scroll.onLayout(event);
          showMarked();
        }}
        contentContainerStyle={{ paddingHorizontal: GUTTER, paddingVertical: room, gap: BETWEEN }}>
        {items.map((item) => {
          const wears = ring?.key === item.key;
          return (
            <View
              key={item.key}
              onLayout={
                wears
                  ? (event) => {
                      const { x, width } = event.nativeEvent.layout;
                      marked.current = { x, width };
                      showMarked();
                    }
                  : undefined
              }>
              <ShortcutChip item={item} onPress={() => onOpen(item.key)} mark={wears ? ring?.mark : undefined} />
            </View>
          );
        })}
      </ScrollView>
      <SidewaysEdge name="shortcuts" side="left" on={row.more.before} top={room} height={TAP} width={FADE} onPress={finger ? undefined : () => row.along(-1)} />
      <SidewaysEdge name="shortcuts" side="right" on={row.more.after} top={room} height={TAP} width={FADE} onPress={finger ? undefined : () => row.along(1)} />
    </View>
  );
}

/**
 * One shortcut: an icon in the link colour, then a word, on the colour of a card. `mark` goes
 * round the chip as it is drawn, inside its tap target, so the mark is the chip's own shape.
 * Its count, when it has one, is a small pill in the accent colour after the word. What the
 * count means is in the chip's spoken label, so the number itself is not read out as well.
 */
function ShortcutChip({ item, onPress, mark }: { item: Shortcut; onPress: () => void; mark?: (drawn: ReactNode) => ReactNode }) {
  const { colors, dark } = useTheme();
  const drawn = (
    <View style={{ height: CHIP, borderRadius: CHIP / 2, paddingHorizontal: 14, flexDirection: 'row', alignItems: 'center', gap: 6, backgroundColor: colors.card }}>
      <ShortcutIcon name={item.key} color={colors.link} />
      <T size={14} weight="extra" lines={1}>
        {item.label}
      </T>
      {item.count ? (
        <View style={{ minWidth: COUNT, height: COUNT, borderRadius: COUNT / 2, paddingHorizontal: 5, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accent }}>
          {/* On the accent colour, dark words in dark mode and white ones in light mode, where it is deeper. */}
          <T size={11} weight="black" color={dark ? colors.ink : colors.white} lines={1}>
            {item.count}
          </T>
        </View>
      ) : null}
    </View>
  );
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={item.says} onPress={onPress} style={({ pressed }) => ({ height: TAP, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
      {mark ? mark(drawn) : drawn}
    </Pressable>
  );
}

function ShortcutIcon({ name, color }: { name: ShortcutKey; color: string }) {
  if (name === 'map') return <ActionIcon name="map" size={ICON} color={color} />;
  if (name === 'polls') return <ActionIcon name="poll" size={ICON} color={color} />;
  return <ListIcon name={name === 'garden' ? 'tulip' : name === 'calendar' ? 'calendar' : 'trophy'} size={ICON} color={color} />;
}
