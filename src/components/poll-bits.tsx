import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Pressable, View } from 'react-native';

import type { List } from '@/lib/data';
import { lookFor } from '@/lib/looks';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { CheckIcon } from './daisy';
import { ListIcon, ListTile } from './list-tile';
import { T } from './ui';

// Small pieces the pages of a poll share (src/lib/polls.ts): an option's picture, the labels on
// a poll's card and on its winner, and the row an option is drawn as.

/**
 * An option's picture: the one its link gave or the person chose, or its list's tile when it has
 * none, or when the picture will not load. `all` is every list of the group in its usual order,
 * which decides a list's colour.
 */
export function OptionPicture({ picture, list, all, size = 44, round }: { picture: string | null; list: List | null | undefined; all: List[]; size?: number; round?: number }) {
  const { colors, dark } = useTheme();
  const [broken, setBroken] = useState<string | null>(null);
  const radius = round ?? Math.round(size * 0.3);
  if (picture && broken !== picture) {
    return (
      <Image
        source={{ uri: picture }}
        style={{ width: size, height: size, borderRadius: radius, backgroundColor: colors.background, borderWidth: dark ? 1 : 0, borderColor: colors.line }}
        contentFit="cover"
        // Decorative: the option's name is beside it.
        accessible={false}
        onError={() => setBroken(picture)}
      />
    );
  }
  const look = lookFor(
    list,
    Math.max(
      0,
      all.findIndex((l) => l.id === list?.id),
    ),
  );
  return (
    <View style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden' }}>
      <ListTile flat icon={look.icon} color={look.color} size={size} />
    </View>
  );
}

/** The small "POLL" label on a poll's card and page. */
export function PollLabel() {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: colors.selected }}>
      <ActionIcon name="poll" size={13} color={colors.accentText} />
      <T size={11} weight="black" color={colors.accentText} style={{ letterSpacing: 0.6 }}>
        POLL
      </T>
    </View>
  );
}

/** "You voted", beside the label, once the person looking has. The colours of "Everyone's in". */
export function VotedLabel() {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: colors.mint }}>
      <CheckIcon color={colors.mintText} size={10} />
      <T size={11} weight="black" color={colors.mintText}>
        You voted
      </T>
    </View>
  );
}

/**
 * "Group pick", on the idea that won a poll: the yellow of the daisy's center, which is the same
 * in light and dark mode, with dark words on it and a small trophy. With `onPress` it is a button
 * that opens the poll it won.
 */
export function GroupPickLabel({ onPress }: { onPress?: () => void }) {
  const { colors } = useTheme();
  const label = (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, height: 24, paddingHorizontal: 9, borderRadius: 12, backgroundColor: colors.daisyCenter }}>
      <ListIcon name="trophy" size={13} color={colors.ink} />
      <T size={11} weight="black" color={colors.ink}>
        Group pick
      </T>
    </View>
  );
  if (!onPress) return label;
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Group pick. Open the poll it won." onPress={onPress} hitSlop={10} style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}>
      {label}
    </Pressable>
  );
}

/**
 * One option as a row: its picture, its name on up to two lines, a line about it, and whatever
 * belongs at the end, such as the mark of a vote or an X. `faded` is for one that cannot be
 * chosen. With `onPress` the whole row is a button.
 */
export function OptionRow({
  picture,
  name,
  about,
  right,
  onPress,
  faded,
  selected,
  label,
  under,
}: {
  picture: ReactNode;
  name: string;
  about?: string | null;
  right?: ReactNode;
  onPress?: () => void;
  faded?: boolean;
  /** Marked or chosen: an edge in the accent colour. */
  selected?: boolean;
  /** What a screen reader says for the row, when its name and line are not enough. */
  label?: string;
  /** Something under the name and the line, inside the row, such as "Open the idea". */
  under?: ReactNode;
}) {
  const { colors } = useTheme();
  const inside = (
    <>
      {picture}
      <View style={{ flex: 1, minWidth: 0, gap: 1 }}>
        <T size={15} weight="extra" lines={2}>
          {name}
        </T>
        {about ? (
          <T size={12} color={colors.textMuted} lines={1}>
            {about}
          </T>
        ) : null}
        {under}
      </View>
      {right}
    </>
  );
  const box = {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
    minHeight: 64,
    padding: 10,
    borderRadius: 20,
    borderWidth: 2,
    borderColor: selected ? colors.accent : 'transparent',
    backgroundColor: selected ? colors.selected : colors.card,
    opacity: faded ? 0.5 : 1,
  };
  if (!onPress) return <View style={box}>{inside}</View>;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label ?? [name, about].filter(Boolean).join('. ')}
      accessibilityState={{ selected: Boolean(selected), disabled: Boolean(faded) }}
      disabled={faded}
      onPress={onPress}
      style={({ pressed }) => [box, { opacity: faded ? 0.5 : pressed ? 0.8 : 1 }]}>
      {inside}
    </Pressable>
  );
}

/** A wide button with a dashed edge, for adding something: "Add an option", "Pick from ideas". */
export function DashedButton({ label, icon, onPress, disabled }: { label: string; icon?: ReactNode; onPress: () => void; disabled?: boolean }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(disabled) }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => ({
        flex: 1,
        minHeight: 52,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 6,
        paddingHorizontal: 10,
        borderRadius: 18,
        borderWidth: 2,
        borderStyle: 'dashed',
        borderColor: colors.outline,
        opacity: disabled ? 0.45 : pressed ? 0.7 : 1,
      })}>
      {icon}
      <T size={14} weight="extra" color={colors.link} lines={1}>
        {label}
      </T>
    </Pressable>
  );
}
