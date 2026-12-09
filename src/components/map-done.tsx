// What the sheet under the map holds on the "Things we did" side: how many things the group has
// done and where, the most recent few, and the way to "Things we did". And, when one green pin is
// tapped, that one thing. The rules are in src/lib/map-done.ts.
//
// Sizes and spacing are the mock's (docs/mocks-maps/07-map-where-we-have-been.html). Every colour
// here is a theme token.

import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import type { ListLook } from '@/lib/looks';
import type { DoneRow } from '@/lib/map-done';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { CheckIcon } from './daisy';
import { ListBadge, ListTile } from './list-tile';
import { SheetButton } from './map-chrome';
import { T } from './ui';

/** The underlined words at the foot of the sheet that open "Things we did". */
function AllLink({ onPress }: { onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel="Open Things we did" onPress={onPress} hitSlop={6} style={({ pressed }) => ({ alignSelf: 'center', minHeight: 36, justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <T size={14} weight="extra" color={colors.link} style={{ textDecorationLine: 'underline' }}>
        Open Things we did
      </T>
    </Pressable>
  );
}

/**
 * The sheet with no pin chosen: how many things the group has done and in how many cities, the
 * most recent few with their day, and the way to "Things we did". Tapping a row chooses that
 * thing on the map. It never needs the map behind it.
 */
export function DoneSummary({
  title,
  line,
  rows,
  note,
  onPick,
  onAll,
  onRetry,
}: {
  title: string;
  line: string | null;
  rows: DoneRow[];
  /** What is said about the things done that have no place, if any have none. */
  note: string | null;
  onPick: (id: string) => void;
  /** Open "Things we did". Left out when the group has done nothing yet. */
  onAll?: () => void;
  /** Read the things done again, after they could not be read. */
  onRetry?: () => void;
}) {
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
        {onRetry ? <SheetButton small label="Try again" onPress={onRetry} /> : null}
      </View>
      {rows.length > 0 ? (
        <View>
          {rows.map((row) => (
            <Pressable
              key={row.id}
              accessibilityRole="button"
              accessibilityLabel={`${row.title}. ${row.line}`}
              onPress={() => onPick(row.id)}
              style={({ pressed }) => ({ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingVertical: 4, borderRadius: 16, opacity: pressed ? 0.7 : 1 })}>
              <View style={{ width: 36, height: 36, borderRadius: 18, backgroundColor: colors.done, alignItems: 'center', justifyContent: 'center' }}>
                <CheckIcon size={18} color={colors.onDone} />
              </View>
              <View style={{ flex: 1, minWidth: 0 }}>
                <T size={15} weight="extra" lines={1}>
                  {row.title}
                </T>
                <T size={12} color={colors.textMuted} lines={1}>
                  {row.line}
                </T>
              </View>
              {/* The colour of its list, as on the garden's list of things done. */}
              <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: row.color }} />
            </Pressable>
          ))}
        </View>
      ) : null}
      {note ? (
        <T size={13} color={colors.textMuted}>
          {note}
        </T>
      ) : null}
      {onAll ? <AllLink onPress={onAll} /> : null}
    </>
  );
}

/** What the sheet says about one thing the group did. */
export type MapDone = {
  id: string;
  title: string;
  /** The thing's picture, when it has one. Otherwise its list's tile is shown. */
  picture: string | null;
  look: ListLook;
  listName: string | null;
  /** "Done Sat 12 Jun". */
  when: string;
  /** Where it was: "Sagrada Família · Eixample, Barcelona". */
  where: string;
  note: string | null;
};

/**
 * The sheet for the thing whose green pin was tapped. It says what "Things we did" says on that
 * thing's card: when it was done, its name, its list and its note, with the way to share it as a
 * picture. It adds where it was, and "Open in Maps".
 */
export function MapDoneSheet({ thing, onMaps, onShare, onAll, onClose }: { thing: MapDone; onMaps: () => void; onShare: () => void; onAll: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  // Remember the picture that failed, so a different one gets its own chance.
  const [broken, setBroken] = useState<string | null>(null);
  const picture = thing.picture && thing.picture !== broken ? thing.picture : null;
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {picture ? (
          <Image source={{ uri: picture }} style={{ width: 72, height: 72, borderRadius: 18, backgroundColor: colors.background }} contentFit="cover" accessibilityLabel={`The picture for ${thing.title}`} onError={() => setBroken(picture)} />
        ) : (
          <ListTile flat icon={thing.look.icon} color={thing.look.color} size={72} />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 4, alignItems: 'flex-start' }}>
          {thing.listName ? <ListBadge name={thing.listName} icon={thing.look.icon} color={thing.look.color} /> : null}
          <T size={18} weight="black" lines={2} style={{ lineHeight: 21 }}>
            {thing.title}
          </T>
          <T size={13} color={colors.textMuted} lines={1}>
            {thing.where}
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

      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <CheckIcon size={16} color={colors.good} />
        <T size={14} weight="extra" color={colors.good} lines={1} style={{ flex: 1, minWidth: 0 }}>
          {thing.when}
        </T>
      </View>
      {thing.note ? (
        <T size={14} weight="medium" lines={3}>
          {thing.note}
        </T>
      ) : null}

      <View style={{ flexDirection: 'row', gap: 8 }}>
        <SheetButton label="Open in Maps" icon="out" onPress={onMaps} />
        <SheetButton label="Share as a picture" says={`Share ${thing.title} as a picture`} filled onPress={onShare} />
      </View>
      <AllLink onPress={onAll} />
    </>
  );
}
