import { useEffect, useState } from 'react';
import { Switch, View } from 'react-native';

import { NotificationsCard } from '@/components/notifications-card';
import { Card, ErrorNote, Loading, Screen, T, TopBar } from '@/components/ui';
import {
  getNotificationSettings,
  type NotificationSettings,
  pushAvailable,
  saveNotificationSettings,
} from '@/lib/push';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/** Choose which notifications to get. The choices follow the person to every phone they use. */
export default function Notifications() {
  const { colors } = useTheme();
  const { ready, profile } = useSession();
  const [settings, setSettings] = useState<NotificationSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const signedIn = ready && Boolean(profile);

  useEffect(() => {
    if (!signedIn) return;
    let alive = true;
    getNotificationSettings().then(
      (s) => alive && setSettings(s),
      (e: unknown) => alive && setError(e instanceof Error ? e.message : 'Could not load your choices.'),
    );
    return () => {
      alive = false;
    };
  }, [signedIn]);

  // Shows the new value straight away, and puts the old one back if it could not be saved.
  const change = (next: NotificationSettings) => {
    const before = settings;
    setSettings(next);
    setError(null);
    saveNotificationSettings(next).catch((e: unknown) => {
      setSettings(before);
      setError(e instanceof Error ? e.message : 'Could not save your choice.');
    });
  };

  if (!ready) return <Loading />;

  return (
    <Screen>
      <TopBar title="Notifications" backTo="/" />
      <T weight="medium" color={colors.textMuted}>
        SomeDaisy only nudges you about the things below. Switch off any you do not want.
      </T>
      <NotificationsCard showStatus />
      {!pushAvailable ? (
        <T size={14} weight="medium" color={colors.textMuted}>
          Notifications arrive on phones with the SomeDaisy app installed. Your choices here apply to every phone you use.
        </T>
      ) : null}
      <ErrorNote message={error} />
      {settings ? (
        <Card style={{ padding: 18, gap: 18 }}>
          <Choice
            title="Reactions"
            detail="When a friend reacts to an idea you added or a comment you wrote."
            value={settings.reactions}
            onChange={(reactions) => change({ ...settings, reactions })}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <Choice
            title="Comments"
            detail="When a friend comments on an idea in one of your groups."
            value={settings.comments}
            onChange={(comments) => change({ ...settings, comments })}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <Choice
            title="Nudges"
            detail="When a friend waters an idea in the garden that you have not voted on, or is finding a day for one: asking when you are free, answering when you asked, or picking the day. For a poll: when a friend starts one, nudges you to vote, or closes it with a winner. And for a daily challenge: when a friend adds their day, an 8 PM reminder if you have not added yours, and who won."
            value={settings.nudges}
            onChange={(nudges) => change({ ...settings, nudges })}
          />
          <View style={{ height: 1, backgroundColor: colors.line }} />
          <Choice
            title="Plan reminders"
            detail="About two hours before a plan starts."
            value={settings.reminders}
            onChange={(reminders) => change({ ...settings, reminders })}
          />
        </Card>
      ) : error ? null : (
        <Loading />
      )}
    </Screen>
  );
}

function Choice({ title, detail, value, onChange }: { title: string; detail: string; value: boolean; onChange: (value: boolean) => void }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
      <View style={{ flex: 1, gap: 2 }}>
        <T size={16} weight="extra">
          {title}
        </T>
        <T size={14} weight="medium" color={colors.textMuted}>
          {detail}
        </T>
      </View>
      <Switch
        accessibilityLabel={title}
        value={value}
        onValueChange={onChange}
        trackColor={{ false: colors.outline, true: colors.button }}
        thumbColor={colors.white}
      />
    </View>
  );
}
