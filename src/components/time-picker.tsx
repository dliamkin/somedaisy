import { Pressable, View } from 'react-native';

import { CLOCK_HOURS, CLOCK_MINUTES, clockOf, minuteLabel, minutesLabel, withHalf, withHour, withMinute } from '@/lib/plans';
import { useTheme } from '@/lib/theme';

import { Card, Segmented, T } from './ui';

// How many hours, or minutes, go on one row. Twelve of each make two rows.
const PER_ROW = 6;

function rowsOf<V>(values: V[]): V[][] {
  const rows: V[][] = [];
  for (let i = 0; i < values.length; i += PER_ROW) rows.push(values.slice(i, i + PER_ROW));
  return rows;
}

/**
 * Choosing a time of day: the hour with one tap, the minute with another, and morning or
 * afternoon. The time chosen is written out at the top. `minutes` is the time as minutes after
 * midnight, which is how the page that plans an idea keeps it.
 *
 * The minutes on offer are every fifth one. A time that is on none of them, which a plan made
 * some other way could have, is shown as it is, with no minute picked out, until one is tapped.
 *
 * `bare` leaves off the card it is usually on, for when it opens inside a card that is already there.
 */
export function TimePicker({ minutes, onChange, bare }: { minutes: number; onChange: (minutes: number) => void; bare?: boolean }) {
  const { colors } = useTheme();
  const clock = clockOf(minutes);
  return (
    <Card style={bare ? { padding: 0, gap: 12, backgroundColor: 'transparent', shadowOpacity: 0, elevation: 0, borderRadius: 0 } : { padding: 14, gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        <View accessibilityLiveRegion="polite" style={{ flexShrink: 1 }}>
          <T size={26} weight="black" lines={1}>
            {minutesLabel(minutes)}
          </T>
        </View>
        {/* Narrow enough that the longest time, such as 12:55 PM, still fits beside it on the smallest phone. */}
        <View style={{ width: 108 }}>
          <Segmented
            flat
            label="Morning or afternoon"
            options={[
              { key: 'am', label: 'AM' },
              { key: 'pm', label: 'PM' },
            ]}
            value={clock.pm ? 'pm' : 'am'}
            onChange={(half) => onChange(withHalf(minutes, half === 'pm'))}
          />
        </View>
      </View>

      <Choices
        title="Hour"
        values={CLOCK_HOURS}
        chosen={clock.hour}
        label={(hour) => String(hour)}
        says={(hour) => `${hour} o'clock`}
        onPick={(hour) => onChange(withHour(minutes, hour))}
      />
      <Choices
        title="Minute"
        values={CLOCK_MINUTES}
        chosen={clock.minute}
        label={minuteLabel}
        says={(minute) => (minute === 0 ? 'On the hour' : `${minute} minutes past`)}
        onPick={(minute) => onChange(withMinute(minutes, minute))}
      />
      <T size={12} color={colors.textMuted}>
        Tap an hour, then a minute.
      </T>
    </Card>
  );
}

/** One thing to choose among twelve, each a square to tap: the hours, or the minutes. */
function Choices({
  title,
  values,
  chosen,
  label,
  says,
  onPick,
}: {
  title: string;
  values: number[];
  chosen: number;
  label: (value: number) => string;
  /** What a screen reader says for each one. */
  says: (value: number) => string;
  onPick: (value: number) => void;
}) {
  const { colors } = useTheme();
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={title} style={{ gap: 6 }}>
      {/* Big and dark enough to be read as the name of what is under it, not as a note. */}
      <T size={16} weight="black">
        {title}
      </T>
      {rowsOf(values).map((row) => (
        <View key={row[0]} style={{ flexDirection: 'row', gap: 6 }}>
          {row.map((value) => {
            const on = value === chosen;
            return (
              <Pressable
                key={value}
                accessibilityRole="radio"
                accessibilityLabel={says(value)}
                accessibilityState={{ checked: on }}
                // Said this way too, because the website leaves the line above out of the page.
                aria-checked={on}
                onPress={() => onPick(value)}
                // A little taller to the finger than to the eye, so a tap between two rows still lands on one.
                hitSlop={{ top: 3, bottom: 3 }}
                style={({ pressed }) => ({
                  flex: 1,
                  height: 42,
                  borderRadius: 14,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderWidth: 2,
                  borderColor: on ? colors.button : 'transparent',
                  backgroundColor: on ? colors.voteOn : colors.background,
                  opacity: pressed ? 0.7 : 1,
                })}>
                <T size={15} weight="extra">
                  {label(value)}
                </T>
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}
