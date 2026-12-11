import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { IDEA_VIEW_LABEL, IDEA_VIEW_SAYS, IDEA_VIEWS, type IdeaView } from '@/lib/idea-view';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { SearchBox, T } from './ui';

// The heading's words are this tall, and the button beside them is a tap target of the second
// size. The row is as tall as the tap target, and the page takes the difference back from the
// space around the row (see where it is used), so the row sits as if it were only as tall as its
// words. The same is done for "Up next" (src/components/coming-up.tsx).
const WORDS = 20;
const TAP = 44;
/** How far the row's tap targets reach above and below its words. */
export const IDEAS_REACH = (TAP - WORDS) / 2;
// The circle drawn in the middle of the button's tap target, and the search box's own height.
const CIRCLE = 36;
const BOX = 48;
// The part of the switch that is drawn filled, in the half that is chosen.
const THUMB = { width: 38, height: 30 };

/**
 * The words over a group's ideas: "Ideas", and at the right a button that opens search. (The map
 * of the group's ideas is one of the shortcuts at the top of the page, and the page of every list
 * is at the start of the row of list tabs under this heading.)
 *
 * Search opens in place. The whole row turns into the box to type in, with the keyboard up and
 * "Cancel" at its right, the way the bar at the top of most phone apps does. "Cancel" empties
 * the box and brings the heading back. So does leaving the box with nothing typed in it. While
 * something is typed, the box stays, so what was searched for is never out of sight.
 *
 * With `view` and `onView` the heading ends in the switch between big cards and small rows
 * (`ViewSwitch`), and search is at its left. The switch steps aside while the search box is open.
 *
 * `find` is what is typed, kept by the page, which does the looking. Without `onFind` there is no
 * search button: a group with only a few ideas has nothing to search.
 */
export function IdeasHeading({
  find,
  onFind,
  searchLabel,
  maxLength,
  view,
  onView,
}: {
  find: string;
  onFind?: (typed: string) => void;
  /** What search looks through, for the button, the box and a screen reader: "Search ideas". */
  searchLabel: string;
  maxLength?: number;
  /** How the ideas are shown now, and the way to change it. Without both there is no switch. */
  view?: IdeaView;
  onView?: (view: IdeaView) => void;
}) {
  const { colors, shadow } = useTheme();
  const [open, setOpen] = useState(false);
  const switched = view !== undefined && onView !== undefined;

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
      {onFind ? (
        // A small round button, raised off the page like a card, in a tap target bigger than itself.
        // The circle is smaller than its tap target, so it is pulled out until its edge is on the page's own.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={searchLabel}
          onPress={() => setOpen(true)}
          // Beside the switch it keeps its own place, and the switch is what reaches the page's edge.
          style={({ pressed }) => ({ width: TAP, height: TAP, marginRight: switched ? 0 : -(TAP - CIRCLE) / 2, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.85 : 1 })}>
          <View style={[{ width: CIRCLE, height: CIRCLE, borderRadius: CIRCLE / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card }, shadow]}>
            <ActionIcon name="search" size={17} color={colors.link} />
          </View>
        </Pressable>
      ) : null}
      {switched ? <ViewSwitch view={view} onView={onView} /> : null}
    </View>
  );
}

/**
 * The switch between big cards and small rows (docs/LAYOUT-GROUP-PAGE.md, section 7): one pill
 * with two halves, an icon in each, and the chosen half filled in the button colour. It is drawn
 * as tall as the search button's circle, and each half is a tap target of the second size.
 *
 * What is drawn and what is tapped are two layers. The pill is raised off the page like a card,
 * and on Android something raised is drawn over what comes after it. So the pill holds everything
 * that is seen, and the two things to tap are laid over it with nothing drawn in them.
 */
function ViewSwitch({ view, onView }: { view: IdeaView; onView: (view: IdeaView) => void }) {
  const { colors, shadow } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={IDEA_VIEW_LABEL} style={{ width: TAP * IDEA_VIEWS.length, height: TAP, marginLeft: 4, justifyContent: 'center' }}>
      <View pointerEvents="none" style={[{ height: CIRCLE, borderRadius: CIRCLE / 2, flexDirection: 'row', alignItems: 'center', backgroundColor: colors.card }, shadow]}>
        {IDEA_VIEWS.map((each) => (
          <View key={each} style={{ width: TAP, alignItems: 'center' }}>
            <View style={{ ...THUMB, borderRadius: THUMB.height / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: each === view ? colors.button : 'transparent' }}>
              <ActionIcon name={each === 'cards' ? 'cards' : 'menu'} size={17} color={each === view ? colors.onButton : colors.link} />
            </View>
          </View>
        ))}
      </View>
      <View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, flexDirection: 'row' }}>
        {IDEA_VIEWS.map((each) => (
          <Pressable
            key={each}
            accessibilityRole="radio"
            accessibilityLabel={IDEA_VIEW_SAYS[each]}
            accessibilityState={{ checked: each === view }}
            // Said this way too, because the website leaves the line above out of the page.
            aria-checked={each === view}
            onPress={() => onView(each)}
            style={{ width: TAP, height: TAP }}
          />
        ))}
      </View>
    </View>
  );
}
