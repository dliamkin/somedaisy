import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { Avatar, Button, Card, ErrorNote, Loading, Screen, T, TopBar } from '@/components/ui';
import { BLOCK_WHERE, BLOCKED_ABOUT, BLOCKED_TITLE, blockedNote, fetchBlockedPeople, NO_BLOCKING, NOBODY_BLOCKED, setBlocked, type BlockedPerson } from '@/lib/blocks';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/**
 * Everyone this person has blocked, in any group, with "Unblock" beside each. It is opened from
 * the account page, and is the one place a block can be undone once the two no longer share a
 * group. What blocking does is in src/lib/blocks.ts.
 *
 * Someone still in one of this person's groups is shown as they are now. Someone who is not is
 * shown by the name they had when they were blocked, with no picture.
 */
export default function Blocked() {
  const { colors } = useTheme();
  const { ready, profile } = useSession();
  // Undefined while loading, and null when blocking is not set up in the database yet.
  const [people, setPeople] = useState<BlockedPerson[] | null | undefined>(undefined);
  // The person being unblocked, so that their button alone shows it.
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const signedIn = ready && Boolean(profile);

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) return;
      let alive = true;
      fetchBlockedPeople().then(
        (found) => alive && setPeople(found),
        (e: unknown) => {
          if (!alive) return;
          setError(e instanceof Error ? e.message : 'Could not load the people you have blocked.');
          setPeople((current) => current ?? []);
        },
      );
      return () => {
        alive = false;
      };
    }, [signedIn]),
  );

  const unblock = async (person: BlockedPerson) => {
    if (busy) return;
    setBusy(person.id);
    setError(null);
    setNote(null);
    try {
      await setBlocked(person.id, false);
      setPeople((current) => (current ? current.filter((p) => p.id !== person.id) : current));
      setNote(blockedNote(person.name, false));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that. Try again.');
    } finally {
      setBusy(null);
    }
  };

  if (!ready || (signedIn && people === undefined)) return <Loading />;
  const list = people ?? [];

  return (
    <Screen>
      <TopBar title={BLOCKED_TITLE} backTo="/account" />
      <ErrorNote message={error} />
      {note ? (
        <T size={14} weight="extra" color={colors.good} center>
          {note}
        </T>
      ) : null}
      {signedIn && people === null ? (
        <T weight="medium" color={colors.textMuted}>
          {NO_BLOCKING}
        </T>
      ) : list.length === 0 ? (
        <>
          <T weight="medium" color={colors.textMuted}>
            {NOBODY_BLOCKED}
          </T>
          <T size={14} weight="medium" color={colors.textMuted}>
            {BLOCK_WHERE}
          </T>
        </>
      ) : (
        <>
          <T weight="medium" color={colors.textMuted}>
            {BLOCKED_ABOUT}
          </T>
          <Card style={{ padding: 18, gap: 10 }}>
            {list.map((person) => (
              <View key={person.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
                <Avatar name={person.name} color={person.color ?? colors.line} photo={person.photo} size={40} />
                <T weight="extra" lines={2} style={{ flex: 1 }}>
                  {person.name}
                </T>
                <Button label="Unblock" accessibilityLabel={`Unblock ${person.name}`} kind="outline" small onPress={() => void unblock(person)} busy={busy === person.id} disabled={busy !== null && busy !== person.id} />
              </View>
            ))}
          </Card>
        </>
      )}
    </Screen>
  );
}
