import { Image } from 'expo-image';
import { router } from 'expo-router';
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { dragHidesKeyboard, keyboardFor, slideToTop, type BoxKind } from '@/lib/text-boxes';
import { fonts, useTheme } from '@/lib/theme';

import { BackIcon, CloseIcon, SearchIcon } from './daisy';
import { FlowerField } from './flower-outlines';

type Weight = 'medium' | 'bold' | 'extra' | 'black';

export function T({
  children,
  size = 16,
  weight = 'bold',
  color,
  center,
  style,
  lines,
}: {
  children: ReactNode;
  size?: number;
  weight?: Weight;
  color?: string;
  center?: boolean;
  style?: StyleProp<TextStyle>;
  lines?: number;
}) {
  const { colors } = useTheme();
  return (
    <Text
      numberOfLines={lines}
      style={[{ fontFamily: fonts[weight], fontSize: size, color: color ?? colors.text, textAlign: center ? 'center' : 'left' }, style]}>
      {children}
    </Text>
  );
}

/** The space between the side of the screen and what is on it. A little less than the space between two cards. */
export const GUTTER = 16;

type Box = ComponentRef<typeof TextInput>;
/**
 * How a text box tells the page it is on that it is being typed in, or no longer is, so the page
 * can keep it in view above the keyboard.
 */
export const TypingContext = createContext<(box: Box | null, on: boolean) => void>(() => {});

/**
 * How a search box asks the page it is on to slide it up to the top before it is typed in, and to
 * say when that is done. Only a page that offers this has it (see `useKeepInView`): on any other
 * page it is null, and the box is simply typed in where it stands.
 */
export const BringUpContext = createContext<((box: Box | null, then: () => void) => void) | null>(null);

/**
 * How something on a page asks the page to hold still while a finger is dragged across it, and
 * to let go again afterwards: the calendar, while a finger held on a day slides over the days
 * beside it. Without this the page would slide under the finger instead. Outside a `Screen` it
 * does nothing.
 */
export const HoldStillContext = createContext<(still: boolean) => void>(() => {});

/** How far from the top and bottom of the part that scrolls a box being typed in is kept. Room for its label above. */
const ABOVE = 40;
const BELOW = 16;
// How long a page takes to slide a box to its top, in milliseconds, and so how long the box waits
// before it asks for the keyboard. A phone's own slide takes about a quarter of a second.
const SLIDE_UP = 280;

/**
 * Keeps the box being typed in above the keyboard, for a page that scrolls.
 *
 * On a phone the keyboard makes the part that scrolls shorter, and the box being typed in can
 * end up under it. Each time that part changes height, and when a box is first tapped, the box
 * is scrolled back into view. The website does the same for itself (see src/lib/web-page.ts).
 *
 * The page gives `scroller` to its ScrollView as its ref, calls `reveal` from the ScrollView's
 * onLayout and `scrolled` from its onScroll, puts the ScrollView inside a KeyboardAvoidingView,
 * and hands `typing` to the boxes on it through `TypingContext`. `above` is how far from the top of
 * the part that scrolls the box is kept, for a page with a bar of its own lying over the top.
 *
 * Two more things are for a page with a search box on it, which hands `bringUp` to its boxes
 * through `BringUpContext` and calls `dragged` from its ScrollView's onScrollBeginDrag:
 *
 * `bringUp` slides a box to the top of the page first, and only then lets it ask for the keyboard.
 * What a search finds then has all the room between the box and the keyboard. It also means the
 * page is not sliding while the keyboard comes up: on Android that could leave the box at the top
 * with no keyboard, the first time it was tapped.
 *
 * `dragged` puts the keyboard away when the page is dragged, so what was found can be read with
 * the whole screen. Not in the first moments after a box is tapped, while the keyboard is still
 * arriving.
 */
export function useKeepInView(above: number = ABOVE) {
  const scroller = useRef<ComponentRef<typeof ScrollView>>(null);
  const typingIn = useRef<Box | null>(null);
  const typingSince = useRef(0);
  const scrolledTo = useRef(0);
  const reveal = useCallback(() => {
    const box = typingIn.current;
    const page = scroller.current;
    if (Platform.OS === 'web' || !box || !page) return;
    try {
      page.measureInWindow((_x, top, _w, height) => {
        box.measureInWindow((_bx, boxTop, _bw, boxHeight) => {
          if (typingIn.current !== box || !height) return;
          const over = boxTop + boxHeight + BELOW - (top + height);
          const under = top + above - boxTop;
          // Below the bottom edge: move up just enough. Above the top edge: move down just enough.
          if (over > 0) page.scrollTo({ y: scrolledTo.current + over, animated: true });
          else if (under > 0) page.scrollTo({ y: Math.max(0, scrolledTo.current - under), animated: true });
        });
      });
    } catch {
      // Not being able to measure is no reason to stop someone typing.
    }
  }, [above]);
  const typing = useCallback(
    (box: Box | null, on: boolean) => {
      if (on) {
        typingIn.current = box;
        typingSince.current = Date.now();
        // A moment later, for when the keyboard is already up and only the box has changed.
        setTimeout(reveal, 80);
      } else if (typingIn.current === box) {
        // Only the box that was being typed in can say it no longer is.
        typingIn.current = null;
      }
    },
    [reveal],
  );
  const scrolled = useCallback((y: number) => {
    scrolledTo.current = y;
  }, []);
  const bringUp = useCallback(
    (box: Box | null, then: () => void) => {
      const page = scroller.current;
      if (Platform.OS === 'web' || !box || !page) return then();
      // Whatever happens to the measuring, the box is typed in: once, and no later than this.
      let done = false;
      const go = () => {
        if (done) return;
        done = true;
        then();
      };
      setTimeout(go, SLIDE_UP * 2);
      try {
        page.measureInWindow((_x, top) => {
          box.measureInWindow((_bx, boxTop) => {
            const to = slideToTop(boxTop, top, above, scrolledTo.current);
            // Already there, or as near as the page can get: nothing to wait for.
            if (to === null) return go();
            page.scrollTo({ y: to, animated: true });
            setTimeout(go, SLIDE_UP);
          });
        });
      } catch {
        go();
      }
    },
    [above],
  );
  const dragged = useCallback(() => {
    if (dragHidesKeyboard(typingIn.current ? typingSince.current : null, Date.now())) Keyboard.dismiss();
  }, []);
  return { scroller, reveal, typing, scrolled, bringUp, dragged };
}

// How long the page waits before it slides to its end, in milliseconds: long enough for what was
// just added there to have been given its place.
const SLIDE_WAIT = 60;

/**
 * Page wrapper: pastel background, phone-width column, optional pinned footer.
 * `flowers` draws the footer as a band of the brand's flowers that reaches the bottom of the screen.
 * `slideToEnd` names the newest thing at the foot of the page, such as a comment that has just
 * arrived. Each time it becomes a new name the page slides down to its end. Empty, the page stays
 * where it is. A page short enough to be seen whole has nowhere to slide.
 */
export function Screen({
  children,
  footer,
  flowers,
  slideToEnd,
}: {
  children: ReactNode;
  footer?: ReactNode;
  flowers?: boolean;
  slideToEnd?: string | null;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const band = Boolean(footer && flowers);
  const { scroller, reveal, typing, scrolled } = useKeepInView();
  // True while something on the page has asked it to hold still (see `HoldStillContext`).
  const [still, setStill] = useState(false);

  useEffect(() => {
    if (!slideToEnd) return;
    let alive = true;
    const slide = (animated: boolean) => {
      if (alive) scroller.current?.scrollToEnd({ animated });
    };
    // People who have asked their device for less motion are taken there at once, with no slide.
    const timer = setTimeout(() => {
      AccessibilityInfo.isReduceMotionEnabled().then(
        (reduced) => slide(!reduced),
        () => slide(true),
      );
    }, SLIDE_WAIT);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [slideToEnd, scroller]);
  return (
    // With the band, the bottom edge is left to the band itself, so its colour runs under the phone's own bar.
    <SafeAreaView edges={band ? ['top', 'left', 'right'] : undefined} style={{ flex: 1, backgroundColor: colors.background }}>
      {/* Makes room for the keyboard: the page gets shorter, so the box being typed in and the pinned buttons stay in view. */}
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, width: '100%', maxWidth: 480, alignSelf: 'center' }}>
        <TypingContext.Provider value={typing}>
        <HoldStillContext.Provider value={setStill}>
        <ScrollView
          ref={scroller}
          scrollEnabled={!still}
          keyboardShouldPersistTaps="handled"
          onLayout={reveal}
          onScroll={(e) => scrolled(e.nativeEvent.contentOffset.y)}
          scrollEventThrottle={32}
          contentContainerStyle={{ paddingHorizontal: GUTTER, paddingTop: 24, paddingBottom: footer ? 12 : 16, gap: 18, flexGrow: 1 }}>
          {children}
        </ScrollView>
        </HoldStillContext.Provider>
        </TypingContext.Provider>
        {/* The same space above and below the pinned buttons. A phone's own bar at the bottom already leaves room there. */}
        {footer && !band ? (
          <View style={{ paddingHorizontal: GUTTER, paddingTop: 12, paddingBottom: insets.bottom > 0 ? 4 : 12, gap: 8 }}>
            {footer}
          </View>
        ) : null}
        {footer && band ? <FooterBand>{footer}</FooterBand> : null}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/**
 * The band of flowers behind a page's pinned buttons, reaching the bottom of the screen. It is
 * white like the cards and lifts off the page with a shadow cast upward, which is what sets it
 * apart from the list scrolling behind it. The shadow is on the outer box and the flowers are cut
 * to shape by the inner one, so neither clips the other.
 */
export function FooterBand({ children }: { children: ReactNode }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  return (
    <View style={{ borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: colors.card, boxShadow: `0 -6px 18px ${colors.shadowStrong}` }}>
      <View
        style={{
          paddingHorizontal: GUTTER,
          paddingTop: 14,
          paddingBottom: insets.bottom + (insets.bottom > 0 ? 6 : 14),
          gap: 8,
          borderTopLeftRadius: 28,
          borderTopRightRadius: 28,
          // A hairline as well, for the phones that do not draw the shadow.
          borderTopWidth: 1,
          borderColor: colors.line,
          overflow: 'hidden',
        }}>
        <FlowerField />
        {children}
      </View>
    </View>
  );
}

export function Loading({ label }: { label?: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, backgroundColor: colors.background }}>
      <ActivityIndicator color={colors.button} />
      {label ? <T color={colors.textMuted} size={14}>{label}</T> : null}
    </View>
  );
}

type ButtonKind = 'primary' | 'soft' | 'ghost' | 'outline' | 'danger';

export function Button({
  label,
  onPress,
  kind = 'primary',
  disabled,
  busy,
  small,
  style,
  accessibilityLabel,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  disabled?: boolean;
  busy?: boolean;
  small?: boolean;
  style?: StyleProp<ViewStyle>;
  /** What a screen reader says in place of the label, for one of several buttons with the same word, such as "Unblock" beside each name. */
  accessibilityLabel?: string;
}) {
  const { colors, shadow } = useTheme();
  const height = small ? 44 : 56;
  const bg = kind === 'primary' ? colors.button : kind === 'ghost' ? 'transparent' : colors.card;
  const fg = kind === 'primary' ? colors.onButton : kind === 'soft' ? colors.text : kind === 'danger' ? colors.danger : colors.link;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: Boolean(disabled || busy) }}
      disabled={disabled || busy}
      onPress={onPress}
      style={({ pressed }) => [
        {
          height,
          borderRadius: height / 2,
          backgroundColor: bg,
          alignItems: 'center',
          justifyContent: 'center',
          paddingHorizontal: 20,
          opacity: disabled ? 0.45 : pressed ? 0.85 : 1,
          borderWidth: kind === 'outline' || kind === 'danger' ? 3 : 0,
          borderColor: kind === 'danger' ? colors.danger : colors.button,
        },
        kind === 'primary' || kind === 'soft' ? shadow : null,
        style,
      ]}>
      {busy ? (
        <ActivityIndicator color={fg} />
      ) : (
        <T size={small ? 15 : 18} weight="extra" color={fg}>
          {label}
        </T>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { colors, shadow } = useTheme();
  return <View style={[{ backgroundColor: colors.card, borderRadius: 24, padding: 14, gap: 12 }, shadow, style]}>{children}</View>;
}

/**
 * A card with the faint flowers behind what it holds, for the things worth a second look: a plan
 * that is coming up, something on the do-again shelf. `shift` shows a different stretch of flowers.
 */
export function FlowerCard({ children, shift = 21 }: { children: ReactNode; shift?: number }) {
  return (
    // The card carries the shadow. The box inside it cuts the flowers to the card's rounded shape.
    <Card style={{ padding: 0 }}>
      <View style={{ borderRadius: 24, overflow: 'hidden', padding: 14, gap: 12 }}>
        <FlowerField shift={shift} />
        {children}
      </View>
    </Card>
  );
}

/** A person's circle: their photo when they have one that loads, otherwise their initial on their colour. */
export function Avatar({ name, color, size = 30, photo }: { name: string; color: string; size?: number; photo?: string | null }) {
  const { colors } = useTheme();
  // Remember the photo that failed, so a different one gets its own chance.
  const [broken, setBroken] = useState<string | null>(null);
  if (photo && broken !== photo) {
    return (
      <Image
        source={{ uri: photo }}
        style={{ width: size, height: size, borderRadius: size / 2, backgroundColor: color }}
        contentFit="cover"
        accessibilityLabel={name}
        onError={() => setBroken(photo)}
      />
    );
  }
  return (
    <View
      style={{
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: color,
        alignItems: 'center',
        justifyContent: 'center',
      }}>
      <T size={Math.round(size * 0.43)} weight="extra" color={colors.onPastel}>
        {(name.trim()[0] ?? '?').toUpperCase()}
      </T>
    </View>
  );
}

// In a phone's browser, holding a finger on words selects them and brings up the browser's own
// menu. On a chip that does something when held, the words are not selectable.
const HELD = Platform.OS === 'web' ? ({ userSelect: 'none', WebkitTouchCallout: 'none' } as object) : null;

export function Chip({
  label,
  selected,
  onPress,
  onLongPress,
  holdFor,
  dark,
  dashed,
  outlined,
  soft,
  small,
  quiet,
  before,
  after,
  count,
  accessibilityLabel,
}: {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  /** What holding a finger on the chip does, and for how long it has to be held, in milliseconds. A hold is not also a tap. */
  onLongPress?: () => void;
  holdFor?: number;
  dark?: boolean;
  dashed?: boolean;
  /** A visible edge even when not selected, for a chip sitting on a white card. */
  outlined?: boolean;
  /**
   * For a choice on a card, such as a vote: a pale edge so it reads as a button, and the button
   * colour rather than pink once chosen.
   */
  soft?: boolean;
  /** Shorter and with smaller words, for a row of votes on a card. It can still be tapped a little outside its edge. */
  small?: boolean;
  /** Fainter than the chips beside it until it is chosen, for something that has been set aside, such as a muted list. */
  quiet?: boolean;
  /** A small picture before the words, such as an emoji. */
  before?: ReactNode;
  /** A number after the words, smaller and fainter: how many things the chip stands for. */
  count?: number;
  /** A small picture after everything else, such as the dots that say the chip opens a menu. */
  after?: ReactNode;
  accessibilityLabel?: string;
}) {
  const { colors } = useTheme();
  const active = Boolean(selected);
  const hairline = Boolean(soft) && !active;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityState={{ selected: active }}
      onPress={onPress}
      onLongPress={onLongPress}
      delayLongPress={holdFor}
      hitSlop={small ? { top: 5, bottom: 5 } : undefined}
      style={[
        onLongPress ? HELD : null,
        {
        minHeight: small ? 34 : 44,
        paddingHorizontal: small ? 12 : 14,
        borderRadius: 22,
        flexDirection: 'row',
        gap: 5,
        alignItems: 'center',
        justifyContent: 'center',
        borderWidth: 2,
        borderStyle: dashed ? 'dashed' : 'solid',
        borderColor: dashed ? colors.outline : hairline ? colors.line : active && soft ? colors.button : active && !dark ? colors.accent : outlined ? colors.outline : 'transparent',
        backgroundColor: dashed ? 'transparent' : active ? (dark ? colors.tabOn : soft ? colors.voteOn : colors.selected) : colors.card,
        opacity: quiet && !active ? 0.6 : 1,
        },
      ]}>
      {before}
      <T size={small ? 13 : 15} weight="extra" color={active && dark ? colors.onTabOn : colors.text}>
        {label}
      </T>
      {count === undefined ? null : (
        <T size={12} weight="extra" color={active && dark ? colors.onTabOn : colors.text} style={{ opacity: 0.7 }}>
          {count}
        </T>
      )}
      {after}
    </Pressable>
  );
}

// How long a box that asked for `focusSoon` waits, in milliseconds: a page takes about a third of a second to slide in.
const FOCUS_WAIT = 450;

export function Field({
  label,
  value,
  onChangeText,
  placeholder,
  multiline,
  autoFocus,
  focusSoon,
  maxLength,
  onSubmit,
  kind,
  after,
  maxHeight,
}: {
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  multiline?: boolean;
  /**
   * The tallest a box of several lines grows to as it fills, after which what is in it scrolls.
   * For a box on a sheet, which has to stay on the screen with the keyboard up.
   */
  maxHeight?: number;
  autoFocus?: boolean;
  /**
   * Like `autoFocus`, for a box on a page that is still sliding in when the box appears: it waits
   * until the page has arrived, since a phone asked for its keyboard any sooner may not bring it.
   */
  focusSoon?: boolean;
  maxLength?: number;
  onSubmit?: () => void;
  /**
   * Picks the right keyboard for an email address, an emailed code or a web address (see
   * `keyboardFor`). Only the first two are for signing in. Every other box is kept away from the
   * phone's password manager, which would otherwise offer to save what was typed as a sign-in.
   */
  kind?: BoxKind;
  /** Something to sit beside the box, such as a button that fills it in. */
  after?: ReactNode;
}) {
  const { colors, dark } = useTheme();
  // The box being typed in gets an edge in the button colour, in place of the browser's own focus ring.
  const [focused, setFocused] = useState(false);
  const box = useRef<Box>(null);
  const typing = useContext(TypingContext);
  // A box that goes away while it is being typed in is no longer the one to keep in view.
  useEffect(() => {
    const mine = box.current;
    return () => typing(mine, false);
  }, [typing]);
  // Once, when the box first appears. It is the box at that moment that is waited for.
  const [soon] = useState(Boolean(focusSoon));
  useEffect(() => {
    if (!soon) return;
    const timer = setTimeout(() => box.current?.focus(), FOCUS_WAIT);
    return () => clearTimeout(timer);
  }, [soon]);
  const signIn = kind === 'email' || kind === 'code';
  return (
    <View style={{ gap: 6 }}>
      <T size={14} weight="extra">
        {label}
      </T>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <TextInput
        ref={box}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textDisabled}
        keyboardAppearance={dark ? 'dark' : 'light'}
        multiline={multiline}
        autoFocus={autoFocus}
        maxLength={maxLength}
        onSubmitEditing={onSubmit}
        onFocus={() => {
          setFocused(true);
          typing(box.current, true);
        }}
        onBlur={() => {
          setFocused(false);
          typing(box.current, false);
        }}
        // A box of several lines grows downwards as it is typed in, towards the keyboard, so the
        // page is asked to bring it back into view each time it does.
        onContentSizeChange={multiline ? () => (focused ? typing(box.current, true) : undefined) : undefined}
        keyboardType={keyboardFor(kind, Platform.OS)}
        autoCapitalize={kind ? 'none' : undefined}
        autoCorrect={kind ? false : undefined}
        autoComplete={kind === 'email' ? 'email' : kind === 'code' ? 'one-time-code' : 'off'}
        importantForAutofill={signIn ? 'auto' : 'no'}
        textContentType={kind === 'email' ? 'emailAddress' : kind === 'code' ? 'oneTimeCode' : undefined}
        returnKeyType={multiline ? 'default' : 'done'}
        style={{
          flex: 1,
          minWidth: 0,
          minHeight: multiline ? 88 : 52,
          maxHeight: multiline ? maxHeight : undefined,
          borderRadius: 18,
          borderWidth: 2,
          borderColor: focused ? colors.button : colors.line,
          outlineWidth: 0,
          backgroundColor: colors.card,
          paddingHorizontal: 16,
          paddingVertical: multiline ? 14 : 0,
          fontFamily: fonts.bold,
          fontSize: 16,
          color: colors.text,
          textAlignVertical: multiline ? 'top' : 'center',
        }}
      />
        {after}
      </View>
    </View>
  );
}

/**
 * A box to search with: a magnifying glass, the words, and an X that empties it once there is
 * something in it. What it finds changes as each letter is typed, so there is no button to press.
 *
 * On a phone, on a page that offers it (see `BringUpContext`), tapping the box first slides it to
 * the top of the page, and the keyboard comes up once it is there. Until the box is being typed
 * in, the whole of it takes that tap, the magnifying glass included.
 *
 * With `openNow` the box is one that a button has just brought onto the page: it is typed in
 * straight away, slid up first in the same way. `onLeftEmpty` is told when the box stops being
 * typed in with nothing in it, so the page can put it away again.
 */
export function SearchBox({
  label,
  value,
  onChangeText,
  placeholder,
  maxLength,
  openNow,
  onLeftEmpty,
}: {
  /** What the box searches, for a screen reader. */
  label: string;
  value: string;
  onChangeText: (v: string) => void;
  placeholder?: string;
  maxLength?: number;
  openNow?: boolean;
  onLeftEmpty?: () => void;
}) {
  const { colors, dark } = useTheme();
  const [focused, setFocused] = useState(false);
  const box = useRef<Box>(null);
  const typing = useContext(TypingContext);
  const bringUp = useContext(BringUpContext);
  const lifts = Platform.OS !== 'web' && bringUp !== null;
  // Once, when the box first appears. On the website it is typed in before the tap that brought it
  // is over, since a phone's browser only brings its keyboard up for a tap. On a phone the box is
  // given a moment to take its place, then slid up as a tap on it would.
  const opened = useRef(!openNow);
  useLayoutEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (!lifts || !bringUp) {
      box.current?.focus();
      return;
    }
    const frame = requestAnimationFrame(() => bringUp(box.current, () => box.current?.focus()));
    return () => cancelAnimationFrame(frame);
  }, [lifts, bringUp]);
  // A box that goes away while it is being typed in is no longer the one to keep in view.
  useEffect(() => {
    const mine = box.current;
    return () => typing(mine, false);
  }, [typing]);
  // A phone's back button puts the keyboard away and leaves the box as if it were still being typed
  // in. Here the box lets go as well, so the next tap on it is a first tap again and slides it up.
  useEffect(() => {
    if (!lifts) return;
    const hidden = Keyboard.addListener('keyboardDidHide', () => box.current?.blur());
    return () => hidden.remove();
  }, [lifts]);
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        height: 48,
        borderRadius: 24,
        borderWidth: 2,
        borderColor: focused ? colors.button : colors.line,
        backgroundColor: colors.card,
      }}>
      <View style={{ flex: 1, minWidth: 0, height: '100%', flexDirection: 'row', alignItems: 'center', paddingLeft: 14 }}>
      <SearchIcon color={colors.textMuted} />
      <TextInput
        ref={box}
        accessibilityLabel={label}
        value={value}
        onChangeText={onChangeText}
        placeholder={placeholder}
        placeholderTextColor={colors.textDisabled}
        keyboardAppearance={dark ? 'dark' : 'light'}
        maxLength={maxLength}
        onFocus={() => {
          setFocused(true);
          typing(box.current, true);
        }}
        onBlur={() => {
          setFocused(false);
          typing(box.current, false);
          if (!value) onLeftEmpty?.();
        }}
        autoCapitalize="none"
        autoCorrect={false}
        // Kept away from the phone's password manager, like every box that is not for signing in.
        autoComplete="off"
        importantForAutofill="no"
        returnKeyType="search"
        style={{
          flex: 1,
          minWidth: 0,
          height: '100%',
          outlineWidth: 0,
          paddingLeft: 8,
          paddingRight: value ? 0 : 14,
          paddingVertical: 0,
          fontFamily: fonts.bold,
          fontSize: 16,
          color: colors.text,
        }}
      />
        {/* Laid over the box until it is being typed in, to take the first tap. A screen reader goes
            straight to the box underneath. */}
        {lifts && !focused ? (
          <Pressable
            accessible={false}
            importantForAccessibility="no"
            onPress={() => bringUp(box.current, () => box.current?.focus())}
            style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}
          />
        ) : null}
      </View>
      {value ? (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Clear search"
          onPress={() => {
            onChangeText('');
            // Emptied to type something else: the box is still the one being typed in.
            box.current?.focus();
          }}
          style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
          <CloseIcon color={colors.textMuted} />
        </Pressable>
      ) : null}
    </View>
  );
}

/** How many things a long list shows before it asks. "Show more" adds this many again. */
export const SHOW_AT_ONCE = 25;

/**
 * The end of a long list that is only partly on show: how much of it is, and a button for more.
 * Nothing at all once everything is showing.
 */
export function ShowMore({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  const { colors } = useTheme();
  if (shown >= total) return null;
  return (
    <View style={{ gap: 8 }}>
      <T size={13} color={colors.textMuted} center>
        Showing {shown} of {total}
      </T>
      <Button label="Show more" kind="outline" small onPress={onMore} />
    </View>
  );
}

/**
 * A switch between a few choices that are always all on show, such as two ways of doing the
 * same thing. One is always chosen.
 */
export function Segmented<K extends string>({
  label,
  options,
  value,
  onChange,
  flat,
  tight,
}: {
  /** What is being chosen, for a screen reader. */
  label: string;
  options: { key: K; label: string }[];
  value: K;
  onChange: (key: K) => void;
  /** For a switch that sits on a card: the page's colour behind it, and no shadow. */
  flat?: boolean;
  /** For four choices in a row, which have to fit on a narrow phone: slightly smaller words with less room beside them. */
  tight?: boolean;
}) {
  const { colors, shadow } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 26, backgroundColor: flat ? colors.background : colors.card }, flat ? null : shadow]}>
      {options.map((option) => {
        const on = option.key === value;
        return (
          <Pressable
            key={option.key}
            accessibilityRole="radio"
            accessibilityLabel={option.label}
            accessibilityState={{ checked: on }}
            // Said this way too, because the website leaves the line above out of the page.
            aria-checked={on}
            onPress={() => onChange(option.key)}
            style={{ flex: 1, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: tight ? 2 : 8, backgroundColor: on ? colors.button : 'transparent' }}>
            <T size={tight ? 14 : 15} weight="extra" color={on ? colors.onButton : colors.text} lines={1}>
              {option.label}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

export function CircleButton({
  children,
  onPress,
  label,
  flat,
  white,
}: {
  children: ReactNode;
  onPress: () => void;
  label: string;
  /** No shadow, for a button in a row of them. */
  flat?: boolean;
  /** White in every mode, for a button on a group's cover, which does not change with the mode. Give it a dark icon. */
  white?: boolean;
}) {
  const { colors, shadow } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[
        { width: 44, height: 44, borderRadius: 22, backgroundColor: white ? colors.white : colors.card, alignItems: 'center', justifyContent: 'center' },
        flat ? null : shadow,
      ]}>
      {children}
    </Pressable>
  );
}

export function TopBar({
  title,
  subtitle,
  backTo,
  right,
  close,
}: {
  title: string;
  subtitle?: string;
  backTo?: string;
  right?: ReactNode;
  /** An X in place of the back arrow, in the same spot, for a page opened to do one thing and then shut. */
  close?: boolean;
}) {
  const { colors } = useTheme();
  const goBack = () => {
    if (router.canGoBack()) router.back();
    else router.replace((backTo ?? '/') as never);
  };
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
      {backTo !== undefined ? (
        <CircleButton onPress={goBack} label={close ? 'Close' : 'Back'}>
          {close ? <CloseIcon /> : <BackIcon />}
        </CircleButton>
      ) : (
        <View style={{ width: 44, height: 44 }} />
      )}
      <View style={{ alignItems: 'center', flexShrink: 1, paddingHorizontal: 8 }}>
        <T size={20} weight="black" lines={1}>
          {title}
        </T>
        {subtitle ? (
          <T size={13} color={colors.textMuted}>
            {subtitle}
          </T>
        ) : null}
      </View>
      {right ?? <View style={{ width: 44, height: 44 }} />}
    </View>
  );
}

export function ErrorNote({ message }: { message: string | null }) {
  const { colors } = useTheme();
  if (!message) return null;
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: colors.dangerTint, borderRadius: 16, padding: 12 }}>
      <T size={14} color={colors.danger}>
        {message}
      </T>
    </View>
  );
}
