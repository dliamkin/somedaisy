import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { ActionIcon, type ActionIconName } from './action-icons';
import { SearchBox, T } from './ui';

// The heading's words are this tall, and each button beside them is a tap target of the second
// size. The row is as tall as the tap target, and the page takes the difference back from the
// space around the row (see where it is used), so the row sits as if it were only as tall as its
// words. The same is done for "Coming up" (src/components/coming-up.tsx).
const WORDS = 20;
const TAP = 44;
/** How far the row's tap targets reach above and below its words. */
export const IDEAS_REACH = (TAP - WORDS) / 2;
// The circle drawn in the middle of a button's tap target, and the search box's own height.
const CIRCLE = 36;
const BOX = 48;

/**
 * The words over a group's ideas: "Ideas", and at the right a button that opens search, one for
 * the map of the group's ideas, and one for the page of every list.
 *
 * Search opens in place. The whole row turns into the box to type in, with the keyboard up and
 * "Cancel" at its right, the way the bar at the top of most phone apps does. "Cancel" empties
 * the box and brings the heading back. So does leaving the box with nothing typed in it. While
 * something is typed, the box stays, so what was searched for is never out of sight.
 *
 * `find` is what is typed, kept by the page, which does the looking. Without `onFind` there is no
 * search button: a group with only a few ideas has nothing to search.
 *
 * Without `onMap` there is no map button: it is there once the group has an idea with a place.
 * It is filled in the button colour, where its neighbours are plain, so that it is found.
 *
 * `ring` is for the practice map only (src/components/tour-map.tsx), which draws this very
 * heading and puts its mark round the map button (see `ring` on the idea's card).
 */
export function IdeasHeading({
  find,
  onFind,
  searchLabel,
  maxLength,
  listsLabel,
  onLists,
  onMap,
  ring,
}: {
  find: string;
  onFind?: (typed: string) => void;
  /** What search looks through, for the button, the box and a screen reader: "Search ideas". */
  searchLabel: string;
  maxLength?: number;
  /** What the button for the page of every list says to a screen reader. */
  listsLabel: string;
  onLists: () => void;
  /** Open the map of the group's ideas. */
  onMap?: () => void;
  ring?: (drawn: ReactNode) => ReactNode;
}) {
  const { colors } = useTheme();
  const [open, setOpen] = useState(false);
  const map = onMap ? <RoundIcon icon="map" size={18} label="See ideas on a map" filled onPress={onMap} /> : null;

  if (onFind && (open || find)) {
    return (
      // The box is a little taller than the heading's row. The difference is taken back, so the tabs under it stay put.
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: BOX, marginVertical: (TAP - BOX) / 2 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <SearchBox label={searchLabel} placeholder={searchLabel} value={find} onChangeText={onFind} maxLength={maxLength} openNow={open} onLeftEmpty={() => setOpen(false)} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Cancel search"
          onPress={() => {
            onFind('');
            setOpen(false);
          }}
          style={({ pressed }) => ({ height: TAP, paddingLeft: 8, paddingRight: 4, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
          <T size={14} weight="extra" color={colors.link}>
            Cancel
          </T>
        </Pressable>
      </View>
    );
  }

  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', height: TAP }}>
      <T size={15} weight="black" lines={1}>
        Ideas
      </T>
      <View style={{ flex: 1 }} />
      {/* The circles are smaller than their tap targets, so the row is pulled out until the last circle's edge is on the page's own. */}
      <View style={{ flexDirection: 'row', marginRight: -(TAP - CIRCLE) / 2 }}>
        {onFind ? <RoundIcon icon="search" size={17} label={searchLabel} onPress={() => setOpen(true)} /> : null}
        {map && ring ? ring(map) : map}
        <RoundIcon icon="lists" size={18} label={listsLabel} onPress={onLists} />
      </View>
    </View>
  );
}

/** A small round button with an icon on it, raised off the page like a card, in a tap target bigger than itself. */
function RoundIcon({ icon, size, label, filled, onPress }: { icon: ActionIconName; size: number; label: string; filled?: boolean; onPress: () => void }) {
  const { colors, shadow } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => ({ width: TAP, height: TAP, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
      <View style={[{ width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: filled ? colors.button : colors.card }, shadow]}>
        <ActionIcon name={icon} size={size} color={filled ? colors.onButton : colors.link} />
      </View>
    </Pressable>
  );
}
