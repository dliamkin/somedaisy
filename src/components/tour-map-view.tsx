import { useState } from 'react';
import { View } from 'react-native';

import { useTheme } from '@/lib/theme';
import { pinSays, practiceMapIdeas, practiceMapPins, type MapPractice } from '@/lib/tour-map';

import { SlideIn, useReducedMotion } from './celebrate';
import { MapCredit, useMapLook } from './map-chrome';
import MapView from './map-view';
import { T } from './ui';

/** A map at least this tall keeps its daisies clear of the credit and of the line at its foot. */
const ROOMY = 420;

/**
 * The pretend group's map, for the practice map: the real map, drawn from made-up ideas. It is
 * the round's way of showing that a group has one.
 *
 * It can be moved about, and a daisy can be tapped, which chooses it as it does on a real map.
 * Here a line at the foot says which idea it is, where a real map brings up the idea's sheet.
 * Until one is tapped the line is about the idea that was just given a place.
 *
 * Like every map in the app it shows who its data is from, and never asks where anyone is.
 *
 * It is loaded only when the round reaches it (see tour.tsx), so the map's drawing code is not
 * part of what every visit to the website fetches first.
 */
export default function PracticeMap({ practice, now, onFailed }: { practice: MapPractice; now: Date; onFailed: () => void }) {
  const { colors, dark } = useTheme();
  const look = useMapLook();
  const reduced = useReducedMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);

  const ideas = practiceMapIdeas(practice, now);
  const about = ideas.find((idea) => idea.id === selected) ?? ideas[0];
  const line = ready ? pinSays(about) : null;

  return (
    <View testID="practice-map" style={{ flex: 1, backgroundColor: colors.card }} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {size && reduced !== null ? (
        <MapView
          pins={practiceMapPins(practice, now)}
          selected={selected}
          dark={dark}
          look={look}
          still={reduced}
          // The round says every idea with a place is a daisy, so each one is drawn, however small the
          // map. A real map draws ideas that are close together as one daisy with a count.
          apart
          // Clear of the credit at the top and the line at the foot. On a small phone the map is too
          // short to give that much away, and a daisy may sit under one of them.
          padding={size.height >= ROOMY ? { top: 30, bottom: 64, left: 0, right: 0 } : { top: 0, bottom: 16, left: 0, right: 0 }}
          label="A map of the pretend group's ideas"
          onSelect={async (id) => setSelected(id)}
          onFailed={async () => onFailed()}
          onReady={async () => setReady(true)}
          // In the phone app the map is a web view, which is given the box's exact size and does not scroll.
          dom={{ style: { width: size.width, height: size.height }, scrollEnabled: false }}
        />
      ) : null}
      <MapCredit style={{ position: 'absolute', left: 8, top: 8, maxWidth: '80%' }} />
      {line ? (
        <View pointerEvents="none" accessibilityLiveRegion="polite" style={{ position: 'absolute', left: 12, right: 12, bottom: 12, alignItems: 'center' }}>
          <SlideIn key={line}>
            <View style={{ paddingVertical: 9, paddingHorizontal: 16, borderRadius: 20, backgroundColor: colors.ink, maxWidth: 340 }}>
              <T size={13.5} weight="extra" color={colors.white} center>
                {line}
              </T>
            </View>
          </SlideIn>
        </View>
      ) : null}
    </View>
  );
}
