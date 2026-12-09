import { lazy, Suspense, useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import type { MapPin } from '@/lib/map-pins';
import { canDropPin, pinPlace, PLACE_NAME_MAX, type Place, type Point } from '@/lib/places';
import { useTheme } from '@/lib/theme';

import { useReducedMotion } from './celebrate';
import { CloseIcon, Daisy } from './daisy';
import { MapCredit, useMapLook } from './map-chrome';
import { Button, Field, T } from './ui';

// The map's code is only fetched when a map is first needed.
const MapView = lazy(() => import('./map-view'));

/** The fixed pin: how wide its disc is, how thick its ring, and how far its point reaches under the disc. */
const DISC = 44;
const RING = 4;
const POINT = 8;

/**
 * Dropping a pin: for a place a search does not know, such as a friend's house or a bend in a
 * trail. The map opens over the whole screen with a pin fixed over it. The person moves the map
 * until the pin is on the place, types what to call it, and taps "Use this place".
 *
 * Nothing is looked up. The place is the name that was typed and the spot under the pin, with no
 * area. The map never asks where anyone is: it opens on the place the idea had, or near the
 * places the group already has (`start`), and is moved by hand from there.
 *
 * The pin can only be dropped once the map is close enough for the spot under it to be one place
 * and not a whole town. Until then the button waits, and a line says to move in.
 *
 * `around` is the group's other ideas, drawn so there is something to find the way by. They
 * cannot be tapped here.
 *
 * `moving` is for a place that is already chosen and only needs its pin put right ("Move the
 * pin"): the map opens on the place with its name in the box, and the words say move, not drop.
 */
export function PinDrop({
  start,
  name: startName,
  moving,
  around,
  color,
  onUse,
  onCancel,
}: {
  start: Point & { zoom: number };
  /** What the box holds to begin with, such as what was searched for and not found. */
  name: string;
  moving?: boolean;
  around: MapPin[];
  /** The colour of the pin's petals: the list the idea is on. */
  color: string;
  onUse: (place: Place) => void;
  onCancel: () => void;
}) {
  const { colors, dark } = useTheme();
  const look = useMapLook();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  // How far the bar at the top reaches down, and how tall the panel at the bottom is. The pin stands in the middle of what is left.
  const [topEdge, setTopEdge] = useState(0);
  const [panel, setPanel] = useState(0);
  const [name, setName] = useState(startName.slice(0, PLACE_NAME_MAX));
  // Where the middle of the map is, once the map has said. Null until it has been drawn.
  const [at, setAt] = useState<(Point & { zoom: number }) | null>(null);
  const [failed, setFailed] = useState(false);

  const close = canDropPin(at?.zoom);
  const place = close ? pinPlace(name, at) : null;
  // The point of the pin: the middle of the part of the map that nothing covers.
  const middle = size ? { x: size.width / 2, y: topEdge + (size.height - topEdge - panel) / 2 } : null;

  return (
    <Modal visible transparent animationType="fade" statusBarTranslucent onRequestClose={onCancel}>
      <View style={{ flex: 1, backgroundColor: colors.background, alignItems: 'center' }}>
        <View style={{ flex: 1, width: '100%', maxWidth: 480, overflow: 'hidden' }} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
          {size && reduced !== null && !failed ? (
            <Suspense fallback={null}>
              <MapView
                pins={around}
                selected={null}
                dark={dark}
                look={look}
                still={reduced}
                tappable={false}
                held
                padding={{ top: topEdge, bottom: panel, left: 0, right: 0 }}
                start={start}
                label="A map to move until the pin is on the place"
                onMoved={async (lat, lng, zoom) => setAt({ lat, lng, zoom })}
                onFailed={async () => setFailed(true)}
                dom={{ style: { width: size.width, height: size.height }, scrollEnabled: false }}
              />
            </Suspense>
          ) : null}

          {/* The pin stays where it is while the map moves under it. Touches go through it to the map. */}
          {middle && !failed ? (
            <View pointerEvents="none" style={{ position: 'absolute', left: middle.x - DISC / 2, top: middle.y - DISC - POINT + 2, width: DISC, alignItems: 'center' }}>
              <View style={{ width: DISC, height: DISC, borderRadius: DISC / 2, backgroundColor: colors.white, alignItems: 'center', justifyContent: 'center', boxShadow: `0 0 0 ${RING}px ${colors.button}, 0 6px 14px ${colors.shadowStrong}` }}>
                <Daisy size={Math.round(DISC * 0.76)} petal={color} />
              </View>
              <View style={{ width: 0, height: 0, marginTop: RING - 2, borderLeftWidth: 6, borderRightWidth: 6, borderTopWidth: POINT, borderLeftColor: 'transparent', borderRightColor: 'transparent', borderTopColor: colors.button }} />
            </View>
          ) : null}

          <View pointerEvents="box-none" onLayout={(e) => setTopEdge(insets.top + 16 + e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 16, right: 16, top: insets.top + 16, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={moving ? 'Close without moving the pin' : 'Close without dropping a pin'}
              onPress={onCancel}
              style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, backgroundColor: colors.card, alignItems: 'center', justifyContent: 'center', boxShadow: `0 6px 16px ${colors.shadowStrong}`, opacity: pressed ? 0.85 : 1 })}>
              <CloseIcon />
            </Pressable>
            <View pointerEvents="none" style={{ flexShrink: 1, minHeight: 44, justifyContent: 'center', paddingHorizontal: 16, paddingVertical: 8, borderRadius: 22, backgroundColor: colors.card, boxShadow: `0 6px 16px ${colors.shadowStrong}` }}>
              <T size={15} weight="extra" lines={2}>
                {moving ? 'Move the pin' : 'Drop a pin'}
              </T>
            </View>
          </View>

          {failed ? (
            <View style={{ position: 'absolute', left: 24, right: 24, top: topEdge + 40, gap: 6 }}>
              <T size={22} weight="black">
                The map couldn&apos;t load
              </T>
              <T weight="medium" color={colors.textMuted}>
                Dropping a pin needs the map, and the map needs the internet. Check your connection, then try again.
              </T>
            </View>
          ) : null}

          <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, justifyContent: 'flex-end' }}>
            {failed ? null : <MapCredit style={{ alignSelf: 'flex-start', marginLeft: 8, marginBottom: 8, maxWidth: '80%' }} />}
            <View
              onLayout={(e) => setPanel(e.nativeEvent.layout.height)}
              style={{
                backgroundColor: colors.card,
                borderTopLeftRadius: 28,
                borderTopRightRadius: 28,
                paddingTop: 18,
                paddingHorizontal: 20,
                paddingBottom: Math.max(20, insets.bottom + 10),
                gap: 12,
                boxShadow: `0 -10px 30px ${colors.shadowStrong}`,
              }}>
              {failed ? (
                <Button label="Close" kind="outline" onPress={onCancel} />
              ) : (
                <>
                  <T size={14} weight="medium" color={colors.textMuted} style={{ lineHeight: 19 }}>
                    {close ? 'Move the map until the pin is on the place.' : at ? 'Move in closer, until you can see the streets round the place.' : 'Getting the map...'}
                  </T>
                  <Field label="What is this place called?" value={name} onChangeText={setName} placeholder="Grandma's house, the lookout..." maxLength={PLACE_NAME_MAX} />
                  <Button label="Use this place" disabled={!place} onPress={() => place && onUse(place)} />
                </>
              )}
            </View>
          </KeyboardAvoidingView>
        </View>
      </View>
    </Modal>
  );
}
