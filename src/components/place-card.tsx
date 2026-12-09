import { Platform, Pressable, View } from 'react-native';

import type { MapPin } from '@/lib/map-pins';
import type { MapLine } from '@/map/scene';
import { openInMaps, placeLine, shortArea, type Place } from '@/lib/places';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { Daisy, ForwardIcon } from './daisy';
import { SmallMap } from './small-map';
import { Card, T } from './ui';

/**
 * Where an idea is, as one line on its card: a pin, the place's name or where it is, cut short
 * if it runs past the card's edge, and "Map" at the right. Tapping it opens the group's map on
 * that idea. It is a line of words and never a map: a page of cards must not hold a page of maps.
 *
 * Without `onMap` it is only words, for a card that has no map to open.
 */
export function PlaceLine({ place, title, onMap }: { place: Place; title: string; onMap?: () => void }) {
  const { colors } = useTheme();
  const words = placeLine(place, title);
  const line = (
    <>
      <ActionIcon name="pin" size={16} color={colors.textMuted} />
      <T size={14} weight="medium" color={colors.textMuted} lines={1} style={{ flex: 1, minWidth: 0 }}>
        {words}
      </T>
    </>
  );
  if (!onMap) {
    return (
      <View accessible accessibilityLabel={`Where: ${words}`} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        {line}
      </View>
    );
  }
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Where: ${words}. See it on the map`}
      onPress={onMap}
      hitSlop={{ top: 8, bottom: 6 }}
      style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 28, opacity: pressed ? 0.6 : 1 }, Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null]}>
      {line}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2 }}>
        <T size={13} weight="extra" color={colors.link}>
          Map
        </T>
        <ForwardIcon size={11} color={colors.link} />
      </View>
    </Pressable>
  );
}

/** A button on the place card, filled or outlined, with a small picture before its words if it has one. */
function CardButton({ label, icon, filled, onPress }: { label: string; icon?: 'out'; filled?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const ink = filled ? colors.onButton : colors.link;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        height: 46,
        borderRadius: 23,
        paddingHorizontal: 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        flexGrow: 1,
        flexShrink: 1,
        flexBasis: 0,
        borderWidth: filled ? 0 : 2,
        borderColor: colors.button,
        backgroundColor: filled ? colors.button : 'transparent',
        opacity: pressed ? 0.8 : 1,
      })}>
      {icon ? <ActionIcon name={icon} size={18} color={ink} /> : null}
      <T size={15} weight="extra" color={ink} lines={1}>
        {label}
      </T>
    </Pressable>
  );
}

/**
 * Where an idea is, on the idea's own page: a small map that does not move, with this idea's pin
 * large and ringed and the other ideas near it small; the place's name and where it is; "Open in
 * Maps", which hands the place to the phone's maps app or a maps website; and "See what's
 * nearby", which opens the group's map on this idea.
 *
 * Getting there is the maps app's job: nothing here draws a route or says how long it takes.
 *
 * `pin` is the idea as the map draws it, and `around` the other ideas within a short walk.
 * `nearby` is the line that says how many of those there are, which opens the map on them too.
 *
 * An idea with a date is shown in its day instead (`day`): the small map has that day's stops,
 * numbered and joined in order of time, a line says when it is and where it comes among them,
 * and the second button opens the group's map on that day with this stop chosen.
 */
export function PlaceCard({
  place,
  pin,
  around,
  nearby,
  day,
  onMap,
}: {
  place: Place;
  pin: MapPin;
  around: MapPin[];
  nearby: string | null;
  day?: { line: string; button: string; lines: MapLine[] } | null;
  onMap: () => void;
}) {
  const { colors } = useTheme();
  const area = shortArea(place.area);
  return (
    <>
      <Card style={{ padding: 8, gap: 10 }}>
        <SmallMap pin={pin} around={around} lines={day?.lines} height={160} />
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6 }}>
          <ActionIcon name="pin" size={20} color={colors.textMuted} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={16} weight="extra" lines={2}>
              {place.name}
            </T>
            {area ? (
              <T size={13} color={colors.textMuted} lines={2}>
                {area}
              </T>
            ) : null}
          </View>
        </View>
        {day ? (
          <T size={13} weight="extra" color={colors.link} style={{ paddingHorizontal: 6 }}>
            {day.line}
          </T>
        ) : null}
        <View style={{ flexDirection: 'row', gap: 8, paddingHorizontal: 2, paddingBottom: 2 }}>
          <CardButton label="Open in Maps" icon="out" filled onPress={() => openInMaps(place)} />
          <CardButton label={day ? day.button : "See what's nearby"} onPress={onMap} />
        </View>
      </Card>
      {nearby ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${nearby}. See them on the map`}
          onPress={onMap}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 18, backgroundColor: colors.selected, paddingVertical: 12, paddingHorizontal: 14, opacity: pressed ? 0.8 : 1 })}>
          <View style={{ flexDirection: 'row' }}>
            {around.slice(0, 2).map((other, i) => (
              <View key={other.id} style={{ marginLeft: i === 0 ? 0 : -8, width: 26, height: 26, borderRadius: 13, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center' }}>
                <Daisy size={20} petal={other.color} />
              </View>
            ))}
          </View>
          <T size={14} weight="extra" style={{ flex: 1 }}>
            {nearby}
          </T>
          <ForwardIcon size={12} color={colors.text} />
        </Pressable>
      ) : null}
    </>
  );
}
