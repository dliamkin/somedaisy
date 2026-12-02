import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Easing, Platform, useWindowDimensions } from 'react-native';

import { DIVE_MS, diveArrived, diveCovered, diveOver, diveSize, LIFT_MS, useDive, WAIT_MOST, WAIT_SHOWS, zoomStops, type Dive } from '@/lib/daisy-dive';
import { useTheme } from '@/lib/theme';

import { Daisy, RankDaisy } from './daisy';

// Growing and fading can run off the main thread on phones. The web has no such thing.
const NATIVE = Platform.OS !== 'web';

const FILL = { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 } as const;

/**
 * The dive from the daisy on a group's cover into the group's garden, drawn over whichever screen
 * is open. Nothing at all unless a dive is under way (see src/lib/daisy-dive.ts).
 *
 * It is drawn inside the app and not on a screen, because it starts on one screen and ends on
 * another: it has to be placed in the app's outermost box, after the screens it covers.
 */
export function DaisyDive() {
  const dive = useDive();
  if (dive.stage === 'none') return null;
  return <Diving key={dive.turn} dive={dive} />;
}

function Diving({ dive }: { dive: Exclude<Dive, { stage: 'none' }> }) {
  const { colors } = useTheme();
  const { width, height } = useWindowDimensions();
  const [zoom] = useState(() => new Animated.Value(0));
  const [lift] = useState(() => new Animated.Value(1));
  const { stage, from, to } = dive;

  // The daisy grows until its middle is all there is. Then the garden is opened, behind the yellow.
  // A clock moves the dive on, and not the end of the drawing, so nothing can leave it stuck.
  useEffect(() => {
    if (stage !== 'in') return;
    const run = Animated.timing(zoom, { toValue: 1, duration: DIVE_MS, easing: Easing.linear, useNativeDriver: NATIVE });
    run.start();
    const timer = setTimeout(() => {
      diveCovered();
      router.push(to as never);
    }, DIVE_MS + 30);
    return () => {
      run.stop();
      clearTimeout(timer);
    };
  }, [stage, zoom, to]);

  // The garden says when it has something to show. If it never does, the yellow lifts anyway.
  useEffect(() => {
    if (stage !== 'covered') return;
    const timer = setTimeout(diveArrived, WAIT_MOST);
    return () => clearTimeout(timer);
  }, [stage]);

  useEffect(() => {
    if (stage !== 'out') return;
    const run = Animated.timing(lift, { toValue: 0, duration: LIFT_MS, easing: Easing.out(Easing.quad), useNativeDriver: NATIVE });
    run.start();
    const timer = setTimeout(diveOver, LIFT_MS + 30);
    return () => {
      run.stop();
      clearTimeout(timer);
    };
  }, [stage, lift]);

  const { reach, grows } = diveSize(from, width, height);
  const stops = zoomStops(grows);
  const cx = from.x + from.size / 2;
  const cy = from.y + from.size / 2;

  return (
    <Animated.View
      testID="daisy-dive"
      // Nothing under it can be tapped until the garden shows. Nothing in it is read out.
      pointerEvents={stage === 'out' ? 'none' : 'auto'}
      onStartShouldSetResponder={() => true}
      aria-hidden
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[FILL, { overflow: 'hidden', opacity: lift, backgroundColor: stage === 'in' ? 'transparent' : colors.daisyCenter }]}>
      {stage === 'in' ? (
        <>
          {/* A copy of the cover's daisy, right over it, growing and turning a little as it comes. */}
          <Animated.View
            style={{
              position: 'absolute',
              left: from.x,
              top: from.y,
              transform: [{ scale: zoom.interpolate({ inputRange: stops.at, outputRange: stops.scale }) }, { rotate: zoom.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '90deg'] }) }],
            }}>
            <RankDaisy earned={dive.earned} size={from.size} />
          </Animated.View>
          {/* Its middle again, as a plain round shape that keeps a clean edge however big it gets.
              It is drawn at its full size and starts small, so it is never stretched. */}
          <Animated.View
            style={{
              position: 'absolute',
              left: cx - reach,
              top: cy - reach,
              width: reach * 2,
              height: reach * 2,
              borderRadius: reach,
              backgroundColor: colors.daisyCenter,
              transform: [{ scale: zoom.interpolate({ inputRange: stops.at, outputRange: stops.scale.map((s) => s / grows) }) }],
            }}
          />
        </>
      ) : (
        <StillComing />
      )}
    </Animated.View>
  );
}

/** A small white daisy that turns in the middle of the yellow, once the garden has kept it waiting a moment. */
function StillComing() {
  const { colors } = useTheme();
  const [seen] = useState(() => new Animated.Value(0));
  const [turn] = useState(() => new Animated.Value(0));
  useEffect(() => {
    const run = Animated.parallel([
      Animated.sequence([Animated.delay(WAIT_SHOWS), Animated.timing(seen, { toValue: 1, duration: 250, useNativeDriver: NATIVE })]),
      Animated.loop(Animated.timing(turn, { toValue: 1, duration: 2600, easing: Easing.linear, useNativeDriver: NATIVE })),
    ]);
    run.start();
    return () => run.stop();
  }, [seen, turn]);
  return (
    <Animated.View style={[FILL, { alignItems: 'center', justifyContent: 'center', opacity: seen }]}>
      <Animated.View style={{ transform: [{ rotate: turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] }) }] }}>
        <Daisy size={64} petal={colors.white} center={colors.daisyCenter} />
      </Animated.View>
    </Animated.View>
  );
}
