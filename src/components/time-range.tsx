import { Pressable, View } from 'react-native';

import { DAY, hoursLabel, shadeOf, type Busy } from '@/lib/free-days';
import { useTheme } from '@/lib/theme';

import { T } from './ui';

// The times written under a strip that stands for a whole day.
const MARKS = ['12 AM', '6 AM', '12 PM', '6 PM', '12 AM'];

/**
 * One end of a stretch of time: when it is, with a button either side to move it half an hour.
 * The exact way to set a time, and the way for a screen reader and a keyboard, beside dragging.
 */
export function TimeEnd({
  label,
  says,
  time,
  onEarlier,
  onLater,
  canEarlier,
  canLater,
}: {
  label: string;
  /** What a screen reader calls this end. */
  says: string;
  time: string;
  onEarlier: () => void;
  onLater: () => void;
  canEarlier: boolean;
  canLater: boolean;
}) {
  const { colors } = useTheme();
  const step = (sign: string, name: string, onPress: () => void, can: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`${says} half an hour ${name}`}
      accessibilityState={{ disabled: !can }}
      disabled={!can}
      onPress={onPress}
      style={({ pressed }) => ({ width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background, opacity: !can ? 0.4 : pressed ? 0.7 : 1 })}>
      <T size={20} weight="black" color={colors.link} style={{ lineHeight: 24 }}>
        {sign}
      </T>
    </Pressable>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <T size={15} weight="extra" color={colors.textMuted} style={{ flex: 1 }}>
        {label}
      </T>
      {step('−', 'earlier', onEarlier, canEarlier)}
      <View accessibilityLabel={`${says}: ${time}`} accessibilityLiveRegion="polite" style={{ width: 88, alignItems: 'center' }}>
        <T size={16} weight="extra">
          {time}
        </T>
      </View>
      {step('+', 'later', onLater, canLater)}
    </View>
  );
}

/**
 * One day from midnight to midnight as a strip, shaded by how many people are free at each time,
 * the same way the calendar shades its days. It shows at a glance when in the day people overlap.
 */
export function HoursStrip({ stretches, of }: { /** See `hoursOfDay`. */ stretches: Busy[]; /** How many people are in the group. */ of: number }) {
  const { colors } = useTheme();
  const says = stretches.map((s) => `${hoursLabel(s)}: ${s.free} free`).join('. ');
  return (
    <View accessible accessibilityLabel={`When in the day people are free. ${says}`} style={{ gap: 2 }}>
      <View style={{ height: 16, borderRadius: 6, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.background, overflow: 'hidden' }}>
        {stretches.map((s) => (
          <View
            key={s.from}
            style={{ position: 'absolute', top: 0, bottom: 0, left: `${(s.from / DAY) * 100}%`, width: `${((s.to - s.from) / DAY) * 100}%`, backgroundColor: colors.button, opacity: shadeOf(s.free, of).opacity }}
          />
        ))}
        {/* A fine line at 6 AM, midday and 6 PM, to read the times by. */}
        {[0.25, 0.5, 0.75].map((along) => (
          <View key={along} style={{ position: 'absolute', top: 0, bottom: 0, left: `${along * 100}%`, width: 1, backgroundColor: colors.outline, opacity: 0.5 }} />
        ))}
      </View>
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        {MARKS.map((mark, i) => (
          <T key={i} size={11} color={colors.textMuted}>
            {mark}
          </T>
        ))}
      </View>
    </View>
  );
}
