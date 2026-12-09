import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';

import { cleanPlaceSearch, CREDIT, NO_PLACES_FOUND, PLACE_SAYS, placeFromFound, SEARCH_MAX, SEARCH_WAIT, searchPlaces, type FoundPlace, type PlaceTrouble } from '@/lib/place-search';
import type { MapPin } from '@/lib/map-pins';
import { makePlace, movedPlace, pinStart, PLACE_NAME_MAX, type Place, type Point } from '@/lib/places';
import { useTheme } from '@/lib/theme';
import { deviceSpot } from '@/lib/zone-spots';

import { ActionIcon } from './action-icons';
import { TextLink } from './cover-credit';
import { PinDrop } from './pin-drop';
import { SmallMap } from './small-map';
import { Card, Field, T } from './ui';

/** What the box is called, on the form and to a screen reader. */
export const PLACE_LABEL = 'Where? (optional)';

/** What the last search found, and the words it was for. */
type Looked = { words: string; places: FoundPlace[]; trouble: PlaceTrouble | null };

/**
 * "Where?" on the form for an idea: a box to type a place into, with up to five places under it
 * to choose from, and once one is chosen a card with its name and area in place of the box.
 *
 * The search starts after three letters and a pause in the typing, and only the answer to the
 * newest search is shown. `near` is where to look first: the middle of the places the group
 * already has, never where anyone is. The place is looked up here once and kept on the idea.
 * It is never looked up again.
 *
 * On the card, "Change" goes back to the box with the place's name in it, the cross takes the
 * place off the idea, and the pencil lets the name be changed: what a map calls a place is not
 * always what friends call it. "Move the pin" is for a place that is the right one with its pin
 * a little off: it opens the map for dropping a pin on that place, in one tap. Over them is a
 * small map of where the place is, with its pin in `color`, the colour of the list the idea is
 * on. The map does not move.
 *
 * `focusSoon` opens the keyboard in the box once the page has arrived, for a form opened to say
 * where an idea is.
 *
 * For a place a search does not know, "Drop a pin" opens a map to move under a pin
 * (src/components/pin-drop.tsx). It is under the results, and under the box when there are none,
 * since it needs no search. `around` is the group's other ideas, drawn on that map to find the
 * way by. In a group with no places yet the map opens on the part of the world the device's
 * clock is set to (src/lib/zone-spots.ts), never on where anyone is.
 */
export function PlaceBox({
  value,
  onChange,
  near,
  color,
  focusSoon,
  around,
}: {
  value: Place | null;
  onChange: (place: Place | null) => void;
  near: Point | null;
  color?: string;
  focusSoon?: boolean;
  around?: MapPin[];
}) {
  const { colors } = useTheme();
  const [typed, setTyped] = useState('');
  const [looked, setLooked] = useState<Looked | null>(null);
  // The name while it is being changed, which for a moment can be empty. Null when it is not being changed.
  const [naming, setNaming] = useState<string | null>(null);
  // True once "Change" has brought the box back, so the keyboard comes up in it.
  const [changing, setChanging] = useState(false);
  // True while the map for dropping a pin is open.
  const [dropping, setDropping] = useState(false);
  // Where the place was before "Change" took it off, so a pin can be dropped from there.
  const [was, setWas] = useState<Point | null>(null);

  const words = value ? null : cleanPlaceSearch(typed);
  const answer = looked && looked.words === words ? looked : null;
  const waiting = words !== null && !answer;
  const lat = near?.lat ?? null;
  const lng = near?.lng ?? null;

  useEffect(() => {
    if (!words || !waiting) return;
    let alive = true;
    const timer = setTimeout(() => {
      void searchPlaces(words, lat !== null && lng !== null ? { lat, lng } : null).then((found) => {
        // An answer for words that have since been changed is dropped: a newer search replaces an older one.
        if (alive) setLooked({ words, ...found });
      });
    }, SEARCH_WAIT);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [words, waiting, lat, lng]);

  if (value) {
    return (
      <View style={{ gap: 6 }}>
        <T size={14} weight="extra">
          {PLACE_LABEL}
        </T>
        <Card style={{ padding: 8, gap: 10 }}>
          <SmallMap pin={{ id: 'place', title: value.name, lat: value.lat, lng: value.lng, color: color ?? colors.accent, planned: false, tag: null }} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingLeft: 6 }}>
            <ActionIcon name="pin" size={20} color={colors.textMuted} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={16} weight="extra" lines={2}>
                {value.name}
              </T>
              {value.area ? (
                <T size={13} color={colors.textMuted} lines={2}>
                  {value.area}
                </T>
              ) : null}
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Change the place, ${value.name}`}
              onPress={() => {
                // Back to the box, with the name in it, so the other places of that name are one tap away.
                setTyped(value.name.slice(0, SEARCH_MAX));
                setNaming(null);
                setChanging(true);
                setWas({ lat: value.lat, lng: value.lng });
                onChange(null);
              }}
              hitSlop={8}
              style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 4, opacity: pressed ? 0.6 : 1 })}>
              <T size={14} weight="extra" color={colors.link}>
                Change
              </T>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={`Remove the place, ${value.name}`}
              onPress={() => {
                setTyped('');
                setNaming(null);
                setChanging(false);
                setWas(null);
                onChange(null);
              }}
              hitSlop={4}
              style={({ pressed }) => ({ width: 40, height: 44, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
              <ActionIcon name="close" size={20} color={colors.textMuted} />
            </Pressable>
          </View>
          {/* The two small changes to a place that is the right one: where exactly its pin is, and what it is called. */}
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 18, paddingLeft: 6 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Move the pin on the map"
              onPress={() => setDropping(true)}
              hitSlop={6}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, opacity: pressed ? 0.6 : 1 })}>
              <ActionIcon name="pin" size={15} color={colors.link} />
              <T size={13} weight="extra" color={colors.link}>
                Move the pin
              </T>
            </Pressable>
            {naming === null ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Change the name of the place"
                onPress={() => setNaming(value.name)}
                hitSlop={6}
                style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, opacity: pressed ? 0.6 : 1 })}>
                <ActionIcon name="edit" size={15} color={colors.link} />
                <T size={13} weight="extra" color={colors.link}>
                  Call it something else
                </T>
              </Pressable>
            ) : null}
          </View>
          {naming === null ? null : (
            <Field
              label="What to call this place"
              value={naming}
              onChangeText={(next) => {
                setNaming(next);
                // An empty box is not a name. The place keeps the last one it had until there is another.
                const renamed = makePlace({ ...value, name: next });
                if (renamed) onChange(renamed);
              }}
              maxLength={PLACE_NAME_MAX}
              autoFocus
            />
          )}
        </Card>
        {dropping ? (
          <PinDrop
            moving
            start={pinStart(value, near)}
            name={value.name}
            around={around ?? []}
            color={color ?? colors.accent}
            onUse={(dropped) => {
              setDropping(false);
              // The name may have been changed on the map, so the box for it here closes.
              setNaming(null);
              onChange(movedPlace(value, dropped.name, dropped) ?? dropped);
            }}
            onCancel={() => setDropping(false)}
          />
        ) : null}
      </View>
    );
  }

  const note = answer ? (answer.trouble ? PLACE_SAYS[answer.trouble] : answer.places.length === 0 ? NO_PLACES_FOUND : null) : null;
  const found = answer !== null && answer.places.length > 0;
  const dropPin = (label: string) => (
    <Pressable accessibilityRole="button" accessibilityLabel="Drop a pin on the map" onPress={() => setDropping(true)} hitSlop={8} style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 32, opacity: pressed ? 0.6 : 1 })}>
      <ActionIcon name="pin" size={15} color={colors.link} />
      <T size={13} weight="extra" color={colors.link} style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Pressable>
  );

  return (
    <View style={{ gap: 8 }}>
      <Field label={PLACE_LABEL} value={typed} onChangeText={setTyped} placeholder="A park, a cafe, an address..." maxLength={SEARCH_MAX} autoFocus={changing} focusSoon={focusSoon} />
      {waiting ? (
        <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
          <ActivityIndicator size="small" color={colors.button} />
          <T size={14} color={colors.textMuted}>
            Looking for places...
          </T>
        </View>
      ) : null}
      {note ? (
        <T size={14} color={colors.textMuted}>
          {note}
        </T>
      ) : null}
      {answer && answer.places.length > 0 ? (
        <Card style={{ padding: 6, gap: 0 }}>
          {answer.places.map((place, i) => (
            <Pressable
              key={`${place.name} ${place.area} ${place.lat} ${place.lng}`}
              accessibilityRole="button"
              accessibilityLabel={place.area ? `${place.name}, ${place.area}` : place.name}
              onPress={() => {
                setChanging(false);
                onChange(placeFromFound(place));
              }}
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
              <ActionIcon name="pin" size={18} color={colors.textMuted} />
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
          {/* Both ask to be named wherever their places show. */}
          <T size={12} weight="medium" color={colors.textMuted} style={{ paddingHorizontal: 8, paddingTop: 8, paddingBottom: 4, lineHeight: 17 }}>
            Places from <TextLink to={CREDIT.data.link}>{CREDIT.data.label}</TextLink>, powered by <TextLink to={CREDIT.search.link}>{CREDIT.search.label}</TextLink>
          </T>
          <View style={{ paddingHorizontal: 8, paddingBottom: 2 }}>{dropPin('Not here? Drop a pin')}</View>
        </Card>
      ) : null}
      {/* It needs no search, so it is there before anything is typed and when search cannot be reached. */}
      {found ? null : <View style={{ alignSelf: 'flex-start' }}>{dropPin('Drop a pin on the map')}</View>}
      {dropping ? (
        <PinDrop
          start={pinStart(was, near, deviceSpot())}
          // What was typed and not found is most likely what the place is called.
          name={typed.replace(/\s+/g, ' ').trim()}
          around={around ?? []}
          color={color ?? colors.accent}
          onUse={(place) => {
            setDropping(false);
            setChanging(false);
            onChange(place);
          }}
          onCancel={() => setDropping(false)}
        />
      ) : null}
    </View>
  );
}
