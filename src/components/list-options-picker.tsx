import type { ReactNode } from 'react';
import { Pressable, Switch, View } from 'react-native';

import { KIND_NAMES, kindOf, showsPlaces, withKind, type ListKind, type ListOptions } from '@/lib/list-options';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { ListIcon } from './list-tile';
import { T } from './ui';

const KINDS: { key: ListKind; picture: (color: string) => ReactNode; about: string }[] = [
  { key: 'todo', picture: (color) => <ListIcon name="calendar" size={26} color={color} />, about: "Pick a date, say I'm in, then mark it done." },
  { key: 'check', picture: (color) => <ActionIcon name="ticked" size={26} color={color} />, about: 'Shopping, packing, chores. Mark each thing as done, with no dates.' },
  { key: 'keep', picture: (color) => <ListIcon name="bulb" size={26} color={color} />, about: 'Names, quotes, anything to keep. A thumbs up or down, and no dates.' },
];

const EXTRAS: { key: 'links' | 'notes'; title: string; on: string; off: string }[] = [
  { key: 'links', title: 'A link', on: 'A trailer, a map pin, a menu...', off: 'New ideas here have no link box.' },
  { key: 'notes', title: 'A note', on: 'A few words about it.', off: 'New ideas here have no note box.' },
];

/**
 * Choose what a list is for. First its kind: things to go and do, which can be given a date; a
 * checklist, whose things are marked as done where they are; or just a list, which has neither.
 * Then whether its ideas also have a place, a link and a note. An idea's name is always needed.
 *
 * `fresh` is for a list that is being made: picking a kind also sets the link and the note to
 * what that kind usually wants (both for things to do, neither for the other two), and they can
 * then be changed. For a list that exists, picking a kind leaves them alone.
 *
 * The place goes with the kind until someone switches it by hand: things to do have one, and the
 * other two do not (see `showsPlaces`).
 */
export function ListOptionsPicker({ value, onChange, fresh }: { value: ListOptions; onChange: (next: ListOptions) => void; fresh?: boolean }) {
  const { colors } = useTheme();
  const kind = kindOf(value);
  return (
    <View style={{ gap: 14 }}>
      <View style={{ gap: 8 }}>
        <T size={14} weight="extra">
          What kind of list is it?
        </T>
        <View accessibilityRole="radiogroup" accessibilityLabel="What kind of list is it?" style={{ gap: 8 }}>
          {KINDS.map((row) => {
            const on = row.key === kind;
            const title = KIND_NAMES[row.key];
            return (
              <Pressable
                key={row.key}
                accessibilityRole="radio"
                accessibilityLabel={`${title}. ${row.about}`}
                accessibilityState={{ checked: on }}
                // Said this way too, because the website leaves the line above out of the page.
                aria-checked={on}
                onPress={() => onChange(withKind(value, row.key, Boolean(fresh)))}
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 64,
                  paddingHorizontal: 12,
                  paddingVertical: 10,
                  borderRadius: 18,
                  borderWidth: 2,
                  borderColor: on ? colors.button : 'transparent',
                  backgroundColor: on ? colors.voteOn : colors.background,
                }}>
                {row.picture(colors.text)}
                <View style={{ flex: 1 }}>
                  <T size={15} weight="extra">
                    {title}
                  </T>
                  <T size={13} color={colors.textMuted}>
                    {row.about}
                  </T>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>

      <View style={{ gap: 10 }}>
        <View>
          <T size={14} weight="extra">
            Each idea can also have
          </T>
          <T size={13} color={colors.textMuted}>
            Every idea has a name. Anything turned off here is left off the form for a new idea.
          </T>
        </View>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <T size={15} weight="extra">
              A place
            </T>
            <T size={13} color={colors.textMuted}>
              {showsPlaces(value) ? 'Where it is, to open in a maps app.' : 'New ideas here have no place box.'}
            </T>
          </View>
          <Switch
            accessibilityLabel="A place"
            value={showsPlaces(value)}
            onValueChange={(next) => onChange({ ...value, places: next })}
            trackColor={{ true: colors.button, false: colors.textDisabled }}
            thumbColor={colors.white}
          />
        </View>
        {EXTRAS.map((row) => (
          <View key={row.key} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1 }}>
              <T size={15} weight="extra">
                {row.title}
              </T>
              <T size={13} color={colors.textMuted}>
                {value[row.key] ? row.on : row.off}
              </T>
            </View>
            <Switch
              accessibilityLabel={row.title}
              value={value[row.key]}
              onValueChange={(next) => onChange({ ...value, [row.key]: next })}
              trackColor={{ true: colors.button, false: colors.textDisabled }}
              thumbColor={colors.white}
            />
          </View>
        ))}
      </View>
    </View>
  );
}
