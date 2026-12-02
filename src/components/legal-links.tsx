import { router } from 'expo-router';
import { Pressable, View } from 'react-native';

import { T } from '@/components/ui';
import { useTheme } from '@/lib/theme';

/** A quiet, underlined link to another page of the app. */
export function QuietLink({ label, to }: { label: string; to: string }) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push(to as never)}
      style={{ minHeight: 44, alignSelf: 'center', justifyContent: 'center', paddingHorizontal: 12 }}>
      <T size={14} color={colors.textMuted} center style={{ textDecorationLine: 'underline' }}>
        {label}
      </T>
    </Pressable>
  );
}

/**
 * Quiet links to the terms of service and the privacy policy, for the bottom of a screen.
 * `agree` adds the line that says going on means agreeing to the terms: it goes on the screens
 * where someone new starts, before they can add anything.
 */
export function LegalLinks({ agree }: { agree?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={{ alignItems: 'center' }}>
      {agree ? (
        <T size={14} color={colors.textMuted} center>
          By continuing you agree to the terms.
        </T>
      ) : null}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center' }}>
        <QuietLink label="Terms of service" to="/terms" />
        <QuietLink label="Privacy policy" to="/privacy" />
      </View>
    </View>
  );
}
