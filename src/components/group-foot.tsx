import type { ReactNode } from 'react';
import { View } from 'react-native';

import { Button } from './ui';

/**
 * The two buttons pinned to the foot of a group's page: "Pick for us" and "Add an idea". Adding
 * is the main thing, so its button is the wider one. "Pick for us" is also the way to a group's
 * first poll.
 *
 * `ring` is for the practice poll only (src/components/tour-poll.tsx), which draws these very
 * buttons and puts its mark round "Pick for us" (see `ring` on the idea's card).
 */
export function GroupFoot({ onPick, onAdd, ring }: { onPick: () => void; onAdd: () => void; ring?: (drawn: ReactNode) => ReactNode }) {
  const pick = <Button label="Pick for us" kind="outline" onPress={onPick} style={ring ? undefined : { flex: 1 }} />;
  return (
    <View style={{ flexDirection: 'row', gap: 10 }}>
      {/* With a mark round it, the box that holds the mark is what takes the button's share of the row. */}
      {ring ? <View style={{ flex: 1 }}>{ring(pick)}</View> : pick}
      <Button label="Add an idea" onPress={onAdd} style={{ flex: 1.25 }} />
    </View>
  );
}
