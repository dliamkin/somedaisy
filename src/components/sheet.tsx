import { useEffect, useState, type ReactNode } from 'react';
import { Animated, BackHandler, Easing, KeyboardAvoidingView, Platform, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useTheme } from '@/lib/theme';

import { useReducedMotion } from './celebrate';
import { useTopLayer } from './layers';
import { GUTTER, T } from './ui';

// Moving and fading can run off the main thread on phones. The web has no such thing.
const NATIVE = Platform.OS !== 'web';
// How much of the dimmed page stays in view above a sheet that holds a card, however tall the
// card: somewhere to tap to put the sheet away.
const PAGE_LEFT = 56;

/**
 * A panel that slides up from the bottom of the screen over the page, which is dimmed behind it.
 * For a few choices about one thing, or a closer look at it, without leaving the page. Tapping
 * the dimmed page, the phone's back button or the Escape key shuts it. It rides above the
 * keyboard, for a panel with a box to type in, and for one opened while the keyboard is up.
 *
 * It is drawn inside the page, not as a window of its own, so it has to be placed last in the
 * page's outermost box, after everything it should cover. Where one sheet can open over another,
 * the one that opens second is placed after the first, and the back button and the Escape key
 * shut only that one (see `useTopLayer`).
 *
 * `page` is for a sheet that holds a card off the page, as a plan's sheet holds the plan's card.
 * The panel is then the colour of the page, so the card looks as it does there, and what it holds
 * scrolls when it is taller than the screen.
 */
export function Sheet({ title, onClose, page, children }: { title?: string; onClose: () => void; page?: boolean; children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const reduced = useReducedMotion();
  const [shown] = useState(() => new Animated.Value(0));
  const onTop = useTopLayer();

  useEffect(() => {
    // Wait to hear whether the person wants less motion. Those who do get the panel in place at once.
    if (reduced === null) return;
    if (reduced) {
      shown.setValue(1);
      return;
    }
    const run = Animated.timing(shown, { toValue: 1, duration: 220, easing: Easing.out(Easing.cubic), useNativeDriver: NATIVE });
    run.start();
    return () => run.stop();
  }, [reduced, shown]);

  useEffect(() => {
    // Not this sheet's to answer while another is open over it, or while its screen is out of view.
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!onTop()) return false;
      onClose();
      return true;
    });
    if (Platform.OS !== 'web' || typeof document === 'undefined') return () => back.remove();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && onTop(event)) onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      back.remove();
      document.removeEventListener('keydown', onKey);
    };
  }, [onClose, onTop]);

  return (
    <View accessibilityViewIsModal style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
      <Animated.View style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, opacity: shown }}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={{ flex: 1, backgroundColor: colors.scrim }} />
      </Animated.View>
      {/* Only the panel is in here, and taps beside it go through to the dimmed page behind. */}
      <KeyboardAvoidingView behavior="padding" pointerEvents="box-none" style={{ flex: 1, justifyContent: 'flex-end' }}>
      <Animated.View
        style={{
          width: '100%',
          maxWidth: 480,
          alignSelf: 'center',
          opacity: shown,
          transform: [{ translateY: shown.interpolate({ inputRange: [0, 1], outputRange: [48, 0] }) }],
        }}>
        <View
          style={[
            { borderTopLeftRadius: 30, borderTopRightRadius: 30, paddingTop: 10, boxShadow: `0 -10px 30px ${colors.shadowStrong}` },
            page
              ? { backgroundColor: colors.background, maxHeight: height - insets.top - PAGE_LEFT }
              : { backgroundColor: colors.card, paddingHorizontal: 16, paddingBottom: insets.bottom + 20, gap: 10 },
          ]}>
          <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center' }} />
          {title ? (
            <T size={20} weight="black" lines={2} style={{ paddingHorizontal: page ? GUTTER + 4 : 4, paddingTop: page ? 10 : 0 }}>
              {title}
            </T>
          ) : null}
          {page ? (
            // The card is as far from the sides as it is on the page. The room above and below it is
            // inside what scrolls, so the outline round a plan's card is not cut off at an edge.
            <ScrollView contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 14, paddingBottom: insets.bottom + 20 }}>{children}</ScrollView>
          ) : (
            children
          )}
        </View>
      </Animated.View>
      </KeyboardAvoidingView>
    </View>
  );
}

/** One thing to do, as a row on a sheet: a small picture, then what it does. `about` is a line under that, for when the words alone would not say enough. */
export function SheetRow({ icon, label, about, onPress }: { icon: ReactNode; label: string; about?: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 12, borderRadius: 16, backgroundColor: pressed ? colors.background : 'transparent' })}>
      {icon}
      {about ? (
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 8 }}>
          <T size={16} weight="extra">
            {label}
          </T>
          <T size={13} color={colors.textMuted}>
            {about}
          </T>
        </View>
      ) : (
        <T size={16} weight="extra">
          {label}
        </T>
      )}
    </Pressable>
  );
}
