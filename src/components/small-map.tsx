import { useFocusEffect } from 'expo-router';
import { lazy, Suspense, useCallback, useState } from 'react';
import { View } from 'react-native';

import { zoomToShow, type MapPin } from '@/lib/map-pins';
import type { MapLine } from '@/map/scene';
import type { Point } from '@/lib/places';
import { useTheme } from '@/lib/theme';

import { MapCredit, useMapLook } from './map-chrome';

// The map's code is only fetched when a map is first needed, the way the practice round fetches
// the garden's: a form or an idea's page with no place on it never asks for it.
const MapView = lazy(() => import('./map-view'));

/**
 * A small map that shows where one place is, and does not move: on the form's place card and on
 * an idea's page. The place's pin is drawn large and ringed, and `around` are other ideas near
 * it, drawn small. For an idea with a date, `around` is the other stops of its day instead, and
 * `lines` joins them in order of time: they are then drawn as what they are, numbered, not small.
 *
 * It is a picture to look at, not a map to use. Touches pass through it to the page, so a page
 * can still be scrolled with a finger that starts on the map. The map to move about on is the
 * group's own (src/app/group/[id]/map.tsx), and there is only ever one of those on screen.
 *
 * In the phone app a map is a web view of its own, so this one is only kept while its screen is
 * the one in view. If it cannot be drawn it takes up no room, and the card it sits on reads the
 * same without it.
 */
export function SmallMap({ pin, around = [], lines, height = 118 }: { pin: MapPin; around?: MapPin[]; lines?: MapLine[]; height?: number }) {
  const { colors, dark } = useTheme();
  const look = useMapLook();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [failed, setFailed] = useState(false);
  const [inView, setInView] = useState(true);
  useFocusEffect(
    useCallback(() => {
      setInView(true);
      return () => setInView(false);
    }, []),
  );
  if (failed) return null;
  // Near enough to read the streets, and far enough out to hold the ideas round the place.
  const start = (box: { width: number; height: number }): Point & { zoom: number } => ({ lat: pin.lat, lng: pin.lng, zoom: zoomToShow(pin, around, box) });
  return (
    <View style={{ height, borderRadius: 16, overflow: 'hidden', backgroundColor: colors.background }} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      <View pointerEvents="none" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}>
        {size && inView ? (
          <Suspense fallback={null}>
            <MapView
              // A place that has been changed, or has new neighbours, gets a map of its own, opened where it should be.
              key={`${start(size).lat},${start(size).lng},${start(size).zoom}`}
              pins={[pin, ...around]}
              quiet={lines ? [] : around.map((other) => other.id)}
              apart={Boolean(lines)}
              lines={lines}
              selected={pin.id}
              dark={dark}
              look={look}
              still
              interactive={false}
              // The pin's point is on the place, so the middle of the map sits a little above it.
              padding={{ top: 34, bottom: 0, left: 0, right: 0 }}
              start={start(size)}
              label={`A map showing where ${pin.title} is`}
              onFailed={async () => setFailed(true)}
              dom={{ style: { width: size.width, height: size.height }, scrollEnabled: false }}
            />
          </Suspense>
        ) : null}
      </View>
      <MapCredit style={{ position: 'absolute', left: 6, bottom: 6, maxWidth: '94%' }} />
    </View>
  );
}
