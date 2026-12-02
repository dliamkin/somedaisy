import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { timeOfDay } from '@/lib/garden';
import { DEFAULT_LOOK, seasonFor } from '@/lib/garden-look';
import { useTheme } from '@/lib/theme';
import { flowerSays, GARDEN_SAYS, practiceFlowers, type Practice } from '@/lib/tour';

import { SlideIn, useReducedMotion } from './celebrate';
import GardenView from './garden-view';
import { T } from './ui';

/** How long after the garden is first drawn the idea that was just done flies into the house: once the camera has come down and the flowers are up. */
const FLY_AFTER_MS = 4200;

/**
 * The pretend group's garden, for the practice round: the real garden, drawn from made-up
 * flowers. It is the round's way of showing that a group has one.
 *
 * A flower can be tapped, and the camera moves in on it as it does in a real garden. Here a line
 * at the foot says what the flower's shape means, where a real garden opens the idea's sheet. A
 * moment after it opens, the idea the newcomer has just done flies into the house, which is what
 * "We did it!" does to a flower. For people who have asked for less motion nothing flies: the
 * line says where the idea went.
 *
 * It is loaded only when the round reaches it (see tour.tsx), so the garden's drawing code is
 * not part of what every visit to the website fetches first.
 */
export default function PracticeGarden({ practice, leaves, now, onFailed }: { practice: Practice; /** The colour of each leaf: the newcomer's, then the two friends'. */ leaves: string[]; now: Date; onFailed: () => void }) {
  const { colors, dark } = useTheme();
  const reduced = useReducedMotion();
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const [ready, setReady] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  // The idea that was just done: still standing, on its way to the house, or in it.
  const [flight, setFlight] = useState<'standing' | 'flying' | 'landed'>('standing');
  // The last thing the line at the foot was given to say.
  const [said, setSaid] = useState<string | null>(null);

  const done = practice.idea;
  const moving = reduced === false;
  // Nothing flies in a still garden, so where the done idea went is said from the start.
  const line = said ?? (ready && done && reduced === true ? GARDEN_SAYS.framed(done.title) : null);

  useEffect(() => {
    if (!ready || !done || !moving) return;
    const timer = setTimeout(() => {
      setSelected(null);
      setFlight('flying');
      setSaid(GARDEN_SAYS.flying(done.title));
    }, FLY_AFTER_MS);
    return () => clearTimeout(timer);
  }, [ready, done, moving]);

  const flowers = practiceFlowers(practice, moving && flight !== 'landed').map((flower) => (flight === 'flying' && flower.id === done?.key ? { ...flower, fly: true } : flower));

  return (
    <View testID="practice-garden" style={{ flex: 1, backgroundColor: colors.card }} onLayout={(e) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height })}>
      {size && reduced !== null ? (
        <GardenView
          flowers={flowers}
          bed={0}
          selected={selected}
          pick={null}
          time={timeOfDay(dark, now)}
          still={reduced}
          // A group that has done one thing: the first petal, the cottage, and a yard with nothing earned for it yet.
          earned={1}
          leaves={leaves}
          season={seasonFor(now)}
          lawn={DEFAULT_LOOK.lawn}
          roof={DEFAULT_LOOK.roof}
          walls={DEFAULT_LOOK.walls}
          door={DEFAULT_LOOK.door}
          bench={false}
          bath={false}
          lights={false}
          picnic={false}
          wood={false}
          fire={false}
          pond={false}
          level={1}
          memories={[]}
          hung={0}
          house={false}
          wall={0}
          frame={null}
          overview={false}
          water={null}
          visits={[]}
          snap={0}
          art={null}
          card={null}
          sound={false}
          chime={null}
          paused={false}
          tag={{ card: colors.card, ink: colors.text }}
          onSelect={async (id) => {
            setSelected(id);
            const flower = flowers.find((f) => f.id === id);
            if (flower) setSaid(flowerSays(flower));
          }}
          onLanded={async () => {
            setFlight('landed');
            if (done) setSaid(GARDEN_SAYS.framed(done.title));
          }}
          // The house stays shut here: going in is for a real garden, where there is something on its walls.
          onDoor={async () => setSaid(GARDEN_SAYS.door)}
          onInside={async () => {}}
          onWall={async () => {}}
          onFrame={async () => {}}
          onWatered={async () => {}}
          onVisit={async () => {}}
          onSnapshot={async () => {}}
          onArt={async () => {}}
          onCard={async () => {}}
          onFailed={async () => onFailed()}
          onReady={async () => setReady(true)}
          // In the phone app the garden is a web view, which is given the box's exact size and does not scroll.
          dom={{ style: { width: size.width, height: size.height }, scrollEnabled: false }}
        />
      ) : null}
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
