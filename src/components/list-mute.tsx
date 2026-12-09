import { Pressable, View } from 'react-native';

import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { Card, Chip, T } from './ui';

/**
 * The bell at the end of a list's row on the page of every list: tap it to mute the list for
 * yourself, and again to unmute it (see `src/lib/list-mutes.ts`). A plain bell means the list is
 * followed. A bell with a line through it, on a filled circle, means it is muted.
 */
export function MuteButton({ name, muted, onPress }: { /** The list's name, for a screen reader. */ name: string; muted: boolean; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={muted ? `Unmute ${name}` : `Mute ${name} for me`}
      accessibilityState={{ selected: muted }}
      onPress={onPress}
      style={({ pressed }) => ({ width: 48, height: 48, alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.6 : 1 })}>
      <View style={{ width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center', backgroundColor: muted ? colors.selected : 'transparent' }}>
        <ActionIcon name={muted ? 'muted' : 'bell'} size={20} color={muted ? colors.accentText : colors.textMuted} />
      </View>
    </Pressable>
  );
}

/**
 * What a muted list says at its top when it is opened: that it is muted, what that does, and the
 * way to unmute it. Opening the list is the one place its ideas still show for this person.
 */
export function MutedNote({ name, onUnmute }: { name: string; onUnmute: () => void }) {
  const { colors } = useTheme();
  return (
    <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 10, paddingLeft: 14, paddingRight: 10 }}>
      <ActionIcon name="muted" size={20} color={colors.accentText} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T size={14} weight="extra">
          You muted {name}
        </T>
        <T size={13} color={colors.textMuted}>
          Its ideas only show here, and it sends you no notifications.
        </T>
      </View>
      <Chip outlined small label="Unmute" accessibilityLabel={`Unmute ${name}`} onPress={onUnmute} />
    </Card>
  );
}
