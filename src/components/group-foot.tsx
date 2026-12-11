import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button } from './ui';

/**
 * The two buttons pinned to the foot of a group's page: "Help us pick" and "Add an idea". Adding
 * is the main thing, so its button gets the larger share of the row. The other is for a group that
 * cannot decide, and is also the way to a group's first poll. `pick` is what it says
 * (`helpButton` in src/lib/help-pick.ts): "Help us pick" when it opens the sheet of ways to
 * decide, and "Pick for us" while that page is the only way there is.
 *
 * Each button starts as wide as its own words need, and only what is left of the row is shared
 * out (`PICK` and `ADD`). A plain share of the row gave "Help us pick" 2 dots too few on a phone
 * 360 wide, and less than that inside the practice round's mark, so its words broke onto two
 * lines. The room at each end of a button is 12 here, not a button's usual 20, so both still fit
 * on one line on a phone 320 wide. On a screen too narrow even for that, the words wrap.
 *
 * `ring` is for the practice poll only (src/components/tour-poll.tsx), which draws these very
 * buttons and puts its mark round "Help us pick" (see `ring` on the idea's card).
 */
const PICK = { flexGrow: 1, flexShrink: 1, flexBasis: 'auto' } as const;
const ADD = { flexGrow: 2, flexShrink: 1, flexBasis: 'auto' } as const;
/** The room at each end of a button's words. */
const ENDS = 12;

export function GroupFoot({ pick: label, onPick, onAdd, ring }: { pick: string; onPick: () => void; onAdd: () => void; ring?: (drawn: ReactNode) => ReactNode }) {
  const pick = <Button label={label} kind="outline" onPress={onPick} style={ring ? { paddingHorizontal: ENDS } : [PICK, { paddingHorizontal: ENDS }]} />;
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {/* With a mark round it, the box that holds the mark is what takes the button's share of the row. */}
      {ring ? <View style={PICK}>{ring(pick)}</View> : pick}
      <Button label="Add an idea" onPress={onAdd} style={[ADD, { paddingHorizontal: ENDS }]} />
    </View>
  );
}
