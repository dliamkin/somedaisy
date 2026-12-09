// What floats over the map of a group's ideas: the buttons at the top, the credit for the map's
// data, and the sheet at the bottom, which is about the idea whose daisy was tapped or, with none
// chosen, about the map as a whole. The map itself is drawn underneath, in
// src/components/map-view.tsx.
//
// Sizes and spacing are the mocks' (docs/mocks-maps). Every colour here is a theme token: only
// the map's own picture has colours of its own (src/map/palette.ts).

import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, ScrollView, View, type StyleProp, type ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { openLink } from '@/lib/links';
import type { ListLook } from '@/lib/looks';
import { MAP_CREDIT, MAP_CREDIT_LINE } from '@/map/provider';
import { useTheme } from '@/lib/theme';

import { ActionIcon, type ActionIconName } from './action-icons';
import type { MapLook } from './map-view';
import { BackIcon, CheckIcon } from './daisy';
import { ListBadge, ListTile } from './list-tile';
import { Sheet } from './sheet';
import { Chip, T } from './ui';

/** The space between the side of the screen and what is on it. */
const EDGE = 16;

/** A round button that floats over the map. */
function Round({ label, onPress, size = 44, children }: { label: string; onPress: () => void; size?: number; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => ({
        width: size,
        height: size,
        borderRadius: size / 2,
        backgroundColor: colors.card,
        alignItems: 'center',
        justifyContent: 'center',
        boxShadow: `0 6px 16px ${colors.shadowStrong}`,
        opacity: pressed ? 0.85 : 1,
      })}>
      {children}
    </Pressable>
  );
}

/** Which side of the map is on show: the group's ideas, or the things it did. */
export type MapSide = 'ideas' | 'done';

/** The two-part switch at the top of the map: "Ideas" and "Things we did". The side on show is filled in the button colour. */
function SideSwitch({ side, onSide }: { side: MapSide; onSide: (side: MapSide) => void }) {
  const { colors } = useTheme();
  const part = (key: MapSide, label: string) => {
    const on = side === key;
    return (
      <Pressable
        accessibilityRole="tab"
        accessibilityLabel={label}
        accessibilityState={{ selected: on }}
        aria-selected={on}
        onPress={() => onSide(key)}
        // The switch's own edge is part of what can be tapped, so each side is as tall to the touch as the round buttons beside it.
        hitSlop={{ top: 4, bottom: 4 }}
        style={({ pressed }) => ({ height: 36, borderRadius: 18, paddingHorizontal: 14, alignItems: 'center', justifyContent: 'center', flexShrink: 1, backgroundColor: on ? colors.button : 'transparent', opacity: pressed ? 0.8 : 1 })}>
        <T size={14} weight="extra" color={on ? colors.onButton : colors.text} lines={1}>
          {label}
        </T>
      </Pressable>
    );
  };
  return (
    <View accessibilityRole="tablist" accessibilityLabel="What the map shows" style={{ flexDirection: 'row', gap: 4, padding: 4, borderRadius: 24, flexShrink: 1, backgroundColor: colors.card, boxShadow: `0 6px 16px ${colors.shadowStrong}` }}>
      {part('ideas', 'Ideas')}
      {part('done', 'Things we did')}
    </View>
  );
}

/**
 * The top of the map: the way back, the switch between the group's ideas and the things it did,
 * and the button that shows everything again. Under them is whatever the screen puts there,
 * which is the "when" row. `onHeight` hears how far down the screen all this reaches, so the map
 * can keep its pins clear of it.
 */
export function MapTop({
  onBack,
  onFit,
  onHeight,
  side,
  onSide,
  children,
}: {
  onBack: () => void;
  /** Left out when there is nothing on the map to show. */
  onFit?: () => void;
  onHeight: (height: number) => void;
  side: MapSide;
  onSide: (side: MapSide) => void;
  children?: ReactNode;
}) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const top = insets.top + 16;
  return (
    <View pointerEvents="box-none" onLayout={(e) => onHeight(top + e.nativeEvent.layout.height)} style={{ position: 'absolute', left: EDGE, right: EDGE, top, gap: 10 }}>
      <View pointerEvents="box-none" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Round label="Back" onPress={onBack}>
          <BackIcon />
        </Round>
        <View pointerEvents="none" style={{ flex: 1 }} />
        <SideSwitch side={side} onSide={onSide} />
        <View pointerEvents="none" style={{ flex: 1 }} />
        {onFit ? (
          <Round label="Show everything on the map" onPress={onFit}>
            <ActionIcon name="fit" size={22} color={colors.text} />
          </Round>
        ) : (
          // The room the button would take, so the switch stays in the middle without it.
          <View pointerEvents="none" style={{ width: 44 }} />
        )}
      </View>
      {children}
    </View>
  );
}

/**
 * Who the map's data comes from, which is shown wherever a map is. Each name leads to its
 * maker's page. `style` places it: just above the sheet on the map's own screen, and in a corner
 * of a small map.
 */
export function MapCredit({ style }: { style?: StyleProp<ViewStyle> }) {
  const { colors } = useTheme();
  return (
    <View accessibilityLabel={`Map credit: ${MAP_CREDIT_LINE}`} style={[{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: 6, backgroundColor: colors.background, opacity: 0.88 }, style]}>
      {MAP_CREDIT.map((part) => (
        <Pressable key={part.label} accessibilityRole="link" accessibilityLabel={part.label} onPress={() => openLink(part.link)} hitSlop={{ top: 12, bottom: 12, left: 2, right: 2 }}>
          <T size={10} weight="bold" color={colors.textMuted}>
            {part.label}
          </T>
        </Pressable>
      ))}
    </View>
  );
}

/**
 * The sheet at the bottom of the map. It is always there, and what it holds changes with what
 * is chosen. `onHeight` hears how tall it is, so the map can keep a chosen pin clear of it.
 *
 * `head` stays put at the top of the sheet. What is under it scrolls once the sheet would be
 * taller than `most` allows, so a long timetable never covers the whole map.
 */
export function MapSheet({ head, children, most, onHeight }: { head?: ReactNode; children: ReactNode; most?: number; onHeight: (height: number) => void }) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const foot = Math.max(20, insets.bottom + 10);
  return (
    <View
      onLayout={(e) => onHeight(e.nativeEvent.layout.height)}
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        maxHeight: most,
        backgroundColor: colors.card,
        borderTopLeftRadius: 28,
        borderTopRightRadius: 28,
        paddingTop: 10,
        gap: 10,
        boxShadow: `0 -10px 30px ${colors.shadowStrong}`,
      }}>
      <View style={{ width: 44, height: 5, borderRadius: 3, backgroundColor: colors.line, alignSelf: 'center' }} />
      {head ? <View style={{ paddingHorizontal: 20 }}>{head}</View> : null}
      <ScrollView style={{ flexGrow: 0, flexShrink: 1 }} contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: foot, gap: 12 }} showsVerticalScrollIndicator={false}>
        {children}
      </ScrollView>
    </View>
  );
}

/** A button on the sheet, as tall as the mocks draw it, filled or outlined, with a small picture before its words if it has one. */
export function SheetButton({ label, says, icon, filled, small, disabled, onPress }: { label: string; says?: string; icon?: ActionIconName; filled?: boolean; small?: boolean; disabled?: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  const ink = filled ? colors.onButton : colors.link;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={says ?? label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        height: small ? 40 : 48,
        borderRadius: small ? 20 : 24,
        paddingHorizontal: small ? 14 : 10,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 8,
        flexGrow: small ? 0 : 1,
        flexShrink: small ? 0 : 1,
        flexBasis: small ? 'auto' : 0,
        borderWidth: filled ? 0 : 2,
        borderColor: colors.button,
        backgroundColor: filled ? colors.button : 'transparent',
        opacity: disabled ? 0.45 : pressed ? 0.8 : 1,
      })}>
      {icon ? <ActionIcon name={icon} size={18} color={ink} /> : null}
      <T size={small ? 14 : 15} weight="extra" color={ink} lines={1}>
        {label}
      </T>
    </Pressable>
  );
}

/**
 * The sheet with nothing chosen: how many ideas are on the map and, where some have no place,
 * how many, with "Add places". "See them as a list" is every idea on the map by name, for when a
 * list is easier than a map, and for when the map could not be drawn. What is handed in as
 * `children` goes between: on "All", a row for each day that has plans.
 */
export function MapSummary({ title, line, hint, onAdd, onList, children }: { title: string; line: string | null; hint: string | null; onAdd?: () => void; onList?: () => void; children?: ReactNode }) {
  const { colors } = useTheme();
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <T size={18} weight="black">
            {title}
          </T>
          {line ? (
            <T size={13} color={colors.textMuted}>
              {line}
            </T>
          ) : null}
        </View>
        {onAdd ? <SheetButton small label="Add places" onPress={onAdd} /> : null}
      </View>
      {hint ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 16, backgroundColor: colors.background }}>
          <ActionIcon name="pin" size={18} color={colors.textMuted} />
          <T size={13} color={colors.textMuted} style={{ flex: 1 }}>
            {hint}
          </T>
        </View>
      ) : null}
      {children}
      {onList ? (
        <Pressable accessibilityRole="button" onPress={onList} hitSlop={6} style={({ pressed }) => ({ alignSelf: 'center', minHeight: 36, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
          <T size={14} weight="extra" color={colors.link} style={{ textDecorationLine: 'underline' }}>
            See them as a list
          </T>
        </Pressable>
      ) : null}
    </>
  );
}

/** What the sheet says about one idea. */
export type MapIdea = {
  id: string;
  title: string;
  /** The idea's picture, when it has one. Otherwise its list's tile is shown. */
  picture: string | null;
  look: ListLook;
  listName: string | null;
  /** Where it is and who added it: "Gothic Quarter, Barcelona · Added by Stef". */
  line: string;
  /** Something to go and do, which people are in or out on. Otherwise it is only kept on a list. */
  toDo: boolean;
  ups: number;
  /** What the person looking has answered. */
  mine: 'in' | 'eh' | null;
  /** "Waiting on 3", "Everyone's in", or nothing to say. */
  waiting: string | null;
  /** When it is planned for, in words. Null when it has no date. */
  planned: string | null;
  /** Whether it can be given a date at all. */
  canDate: boolean;
};

/**
 * The sheet for the idea whose daisy was tapped: its picture or its list's tile, its list, its
 * name, where it is and who added it, the "I'm in" and "Eh" votes, "Open in Maps", "Plan it" (or
 * its date, with "Change date"), and the way to the idea's own page.
 */
export function MapIdeaSheet({
  idea,
  busy,
  onVote,
  onMaps,
  onPlan,
  onOpen,
  onClose,
}: {
  idea: MapIdea;
  /** True while an answer is being saved, so the votes wait. */
  busy: boolean;
  onVote: (vote: 'in' | 'eh') => void;
  onMaps: () => void;
  onPlan: () => void;
  onOpen: () => void;
  onClose: () => void;
}) {
  const { colors } = useTheme();
  // Remember the picture that failed, so a different one gets its own chance.
  const [broken, setBroken] = useState<string | null>(null);
  const picture = idea.picture && idea.picture !== broken ? idea.picture : null;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {picture ? (
          <Image source={{ uri: picture }} style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: colors.background }} contentFit="cover" accessibilityLabel={`The picture for ${idea.title}`} onError={() => setBroken(picture)} />
        ) : (
          <ListTile flat icon={idea.look.icon} color={idea.look.color} size={72} />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-start' }}>
          {idea.listName ? <ListBadge name={idea.listName} icon={idea.look.icon} color={idea.look.color} /> : null}
          <T size={18} weight="black" lines={2} style={{ lineHeight: 21 }}>
            {idea.title}
          </T>
          <T size={13} color={colors.textMuted} lines={1}>
            {idea.line}
          </T>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Close"
          onPress={onClose}
          hitSlop={6}
          style={({ pressed }) => ({ alignSelf: 'flex-start', width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, opacity: pressed ? 0.7 : 1 })}>
          <ActionIcon name="close" size={18} color={colors.textMuted} />
        </Pressable>
      </View>

      {idea.toDo ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <Chip soft small label={idea.ups ? `I'm in · ${idea.ups}` : "I'm in"} accessibilityLabel={`I'm in, ${idea.ups}`} selected={idea.mine === 'in'} onPress={busy ? undefined : () => onVote('in')} />
          <Chip soft small label="Eh" selected={idea.mine === 'eh'} onPress={busy ? undefined : () => onVote('eh')} />
          <View style={{ flex: 1 }} />
          {idea.waiting ? (
            <T size={13} color={colors.textMuted} lines={1}>
              {idea.waiting}
            </T>
          ) : null}
        </View>
      ) : null}

      {idea.planned ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
          <ActionIcon name="date" size={16} color={colors.link} />
          <T size={14} weight="extra" color={colors.link} lines={1} style={{ flex: 1, minWidth: 0 }}>
            {idea.planned}
          </T>
          <Pressable accessibilityRole="button" accessibilityLabel={`Change the date of ${idea.title}`} onPress={onPlan} hitSlop={8} style={({ pressed }) => ({ opacity: pressed ? 0.6 : 1 })}>
            <T size={14} weight="extra" color={colors.link} style={{ textDecorationLine: 'underline' }}>
              Change date
            </T>
          </Pressable>
        </View>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <SheetButton label="Open in Maps" icon="out" filled={Boolean(idea.planned) || !idea.canDate} onPress={onMaps} />
        {!idea.planned && idea.canDate ? <SheetButton label="Plan it" filled onPress={onPlan} /> : null}
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`Open the idea, ${idea.title}`} onPress={onOpen} hitSlop={6} style={({ pressed }) => ({ alignSelf: 'center', minHeight: 36, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
        <T size={14} weight="extra" color={colors.link} style={{ textDecorationLine: 'underline' }}>
          Open the idea
        </T>
      </Pressable>
    </>
  );
}

/** One row of a list on a sheet. */
export type SheetRow = { id: string; title: string; line: string | null; look: ListLook };

/**
 * A list of ideas on a sheet over the map: the ideas with no place yet, or every idea that is on
 * the map. Tapping one hands it to `onPick`. It scrolls when it is long, and never needs the map
 * behind it.
 */
export function IdeaListSheet({ title, about, rows, onPick, onClose }: { title: string; about: string | null; rows: SheetRow[]; onPick: (id: string) => void; onClose: () => void }) {
  const { colors } = useTheme();
  return (
    <Sheet title={title} onClose={onClose}>
      {about ? (
        <T size={13} color={colors.textMuted}>
          {about}
        </T>
      ) : null}
      <ScrollView style={{ maxHeight: 380 }} contentContainerStyle={{ gap: 2 }}>
        {rows.map((row) => (
          <Pressable
            key={row.id}
            accessibilityRole="button"
            accessibilityLabel={row.line ? `${row.title}. ${row.line}` : row.title}
            onPress={() => onPick(row.id)}
            style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, padding: 6, borderRadius: 16, backgroundColor: pressed ? colors.voteOn : 'transparent' })}>
            <ListTile flat icon={row.look.icon} color={row.look.color} size={40} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <T size={15} weight="extra" lines={1}>
                {row.title}
              </T>
              {row.line ? (
                <T size={13} color={colors.textMuted} lines={1}>
                  {row.line}
                </T>
              ) : null}
            </View>
          </Pressable>
        ))}
      </ScrollView>
    </Sheet>
  );
}

/** One list the map can show or leave off. */
export type FilterRow = { id: string; name: string; look: ListLook; count: number; muted: boolean };

/**
 * Which lists are on the map: every list of the group with a tick, and "All lists" above them.
 * A list this person has muted starts without its tick, as it is left out everywhere else, and
 * can be ticked here to see it on the map all the same.
 */
export function ListFilterSheet({ rows, hidden, onChange, onClose }: { rows: FilterRow[]; hidden: ReadonlySet<string>; onChange: (hidden: Set<string>) => void; onClose: () => void }) {
  const { colors } = useTheme();
  const all = rows.every((row) => !hidden.has(row.id));
  const toggle = (id: string) => {
    const next = new Set(hidden);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    onChange(next);
  };
  const tick = (on: boolean) => (
    <View style={{ width: 24, height: 24, borderRadius: 8, borderWidth: 2, borderColor: on ? colors.button : colors.outline, backgroundColor: on ? colors.button : 'transparent', alignItems: 'center', justifyContent: 'center' }}>{on ? <CheckIcon size={14} color={colors.onButton} /> : null}</View>
  );
  return (
    <Sheet title="Lists on the map" onClose={onClose}>
      <ScrollView style={{ maxHeight: 400 }} contentContainerStyle={{ gap: 2 }}>
        <Pressable
          accessibilityRole="checkbox"
          accessibilityLabel="All lists"
          accessibilityState={{ checked: all }}
          aria-checked={all}
          onPress={() => onChange(all ? new Set(rows.map((row) => row.id)) : new Set())}
          style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, padding: 6, borderRadius: 16, backgroundColor: pressed ? colors.voteOn : 'transparent' })}>
          {tick(all)}
          <T size={15} weight="extra" style={{ flex: 1 }}>
            All lists
          </T>
        </Pressable>
        {rows.map((row) => {
          const on = !hidden.has(row.id);
          const about = `${row.count === 1 ? '1 idea' : `${row.count} ideas`} with a place${row.muted ? ' · You muted this list' : ''}`;
          return (
            <Pressable
              key={row.id}
              accessibilityRole="checkbox"
              accessibilityLabel={`${row.name}. ${about}`}
              accessibilityState={{ checked: on }}
              aria-checked={on}
              onPress={() => toggle(row.id)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, padding: 6, borderRadius: 16, backgroundColor: pressed ? colors.voteOn : 'transparent' })}>
              {tick(on)}
              <ListTile flat icon={row.look.icon} color={row.look.color} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15} weight="extra" lines={1}>
                  {row.name}
                </T>
                <T size={13} color={colors.textMuted} lines={1}>
                  {about}
                </T>
              </View>
            </Pressable>
          );
        })}
      </ScrollView>
    </Sheet>
  );
}

/**
 * The theme's colours for what the map draws that is not the map itself: its pins, the line
 * through a day's stops and the circle round one. Every map in the app is handed these, so they
 * all follow light and dark mode the same way.
 */
export function useMapLook(): MapLook {
  const { colors } = useTheme();
  return {
    disc: colors.white,
    centre: colors.daisyCenter,
    ring: colors.button,
    onRing: colors.onButton,
    badge: colors.text,
    onBadge: colors.background,
    badgeEdge: colors.background,
    card: colors.card,
    ink: colors.text,
    faint: colors.textMuted,
    done: colors.done,
    onDone: colors.onDone,
    shadow: colors.shadowStrong,
  };
}
