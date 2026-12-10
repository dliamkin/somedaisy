import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import type { Point } from '@/lib/places';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { Card, T } from './ui';

/**
 * What the box that searches for a place is called, on the form for an idea and to a screen
 * reader (src/components/place-box.tsx). It is kept here, beside what the search finds, so the
 * practice map can say it without fetching the whole of that box.
 */
export const PLACE_LABEL = 'Where? (optional)';

/**
 * The places a search found, as a card of rows to choose from: a pin, the place's name, and one
 * line saying roughly where it is. Tapping a row chooses it. What is handed in as `children`
 * goes at the foot of the card: on the form for an idea, who the places come from and the way to
 * drop a pin instead (src/components/place-box.tsx).
 *
 * `ring` is for the practice map only (src/components/tour-map.tsx), which draws this very card
 * from made-up places and puts its mark round each row's pin (see `ring` on the idea's card).
 */
export function FoundPlaces<P extends Point & { name: string; area: string }>({
  places,
  onChoose,
  ring,
  children,
}: {
  places: P[];
  onChoose: (place: P) => void;
  ring?: (drawn: ReactNode) => ReactNode;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const pin = <ActionIcon name="pin" size={18} color={colors.textMuted} />;
  return (
    <Card style={{ padding: 6, gap: 0 }}>
      {places.map((place, i) => (
        <Pressable
          key={`${place.name} ${place.area} ${place.lat} ${place.lng}`}
          accessibilityRole="button"
          accessibilityLabel={place.area ? `${place.name}, ${place.area}` : place.name}
          onPress={() => onChoose(place)}
          style={({ pressed }) => ({
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            minHeight: 52,
            paddingVertical: 8,
            paddingHorizontal: 8,
            borderRadius: 16,
            borderTopWidth: i === 0 ? 0 : 1,
            borderTopColor: colors.line,
            backgroundColor: pressed ? colors.voteOn : 'transparent',
          })}>
          {ring ? ring(pin) : pin}
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={15} weight="extra" lines={1}>
              {place.name}
            </T>
            {place.area ? (
              <T size={13} color={colors.textMuted} lines={1}>
                {place.area}
              </T>
            ) : null}
          </View>
        </Pressable>
      ))}
      {children}
    </Card>
  );
}
