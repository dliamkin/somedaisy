import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';

import { ActionIcon } from '@/components/action-icons';
import { ForwardIcon } from '@/components/daisy';
import { ListIcon } from '@/components/list-tile';
import { Button, Card, ErrorNote, Loading, Screen, SHOW_AT_ONCE, ShowMore, T, TopBar } from '@/components/ui';
import { fetchGroup, type GroupData } from '@/lib/data';
import { NO_POLLS } from '@/lib/poll-data';
import { pastPolls } from '@/lib/poll-page';
import { openPolls } from '@/lib/polls';
import { useTheme } from '@/lib/theme';

/**
 * Past polls: a group's closed polls, the one closed last first. Each says its question, what
 * won and when it closed, and opens the closed poll. "New poll" is here too, since a group with
 * no open poll reaches this page from the Polls heading on its own page.
 */
export default function PastPolls() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  // A group that has asked a great deal shows its latest first. "Show more" brings the next few.
  const [most, setMost] = useState(SHOW_AT_ONCE);

  // Read afresh each time the page is come back to: a poll may have been deleted, or its closing undone.
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let here = true;
      fetchGroup(id).then(
        (g) => {
          if (!here) return;
          setGroup(g);
          setNow(new Date());
          setError(null);
        },
        (e: Error) => {
          if (!here) return;
          setError(e.message);
          setGroup((had) => had ?? null);
        },
      );
      return () => {
        here = false;
      };
    }, [id]),
  );

  if (group === undefined) return <Loading />;
  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));
  const go = (page: string) => router.push(`/group/${id}/${page}` as never);
  const past = pastPolls(group?.polls?.polls ?? [], now);
  const open = openPolls(group?.polls?.polls ?? []).length;
  const canStart = Boolean(group && group.polls !== null && group.lists.length > 0);

  return (
    <Screen footer={canStart ? <Button label="New poll" onPress={() => go('new-poll')} /> : undefined}>
      <TopBar title="Past polls" subtitle={past.length ? (past.length === 1 ? '1 closed' : `${past.length} closed`) : undefined} backTo={`/group/${id}`} />
      <ErrorNote message={error ?? (group && group.polls === null ? NO_POLLS : null)} />

      {past.length === 0 && !error && group && group.polls !== null ? (
        <View style={{ alignItems: 'center', gap: 10, paddingVertical: 32 }}>
          <ActionIcon name="poll" size={48} color={colors.textMuted} />
          <T size={22} weight="black" center>
            No past polls
          </T>
          <T weight="medium" color={colors.textMuted} center>
            {open > 0 ? 'When a poll is closed, it is kept here with what won.' : 'When the group cannot agree, start a poll. Once it is closed, it is kept here with what won.'}
          </T>
          <Button label="Back to the group" kind="soft" small onPress={back} />
        </View>
      ) : null}

      {past.slice(0, most).map((poll) => (
        <Pressable key={poll.id} accessibilityRole="button" accessibilityLabel={`${poll.question}. ${poll.won}. ${poll.when}. Open the poll.`} onPress={() => go(`poll?poll=${poll.id}`)} style={({ pressed }) => ({ opacity: pressed ? 0.8 : 1 })}>
          <Card style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
              <T size={17} weight="extra" lines={2} style={{ lineHeight: 21 }}>
                {poll.question}
              </T>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <ListIcon name="trophy" size={14} color={colors.textMuted} />
                <T size={14} weight="extra" lines={1} style={{ flexShrink: 1 }}>
                  {poll.won}
                </T>
              </View>
              <T size={13} color={colors.textMuted}>
                {poll.when}
              </T>
            </View>
            <ForwardIcon color={colors.textMuted} />
          </Card>
        </Pressable>
      ))}
      <ShowMore shown={Math.min(most, past.length)} total={past.length} onMore={() => setMost(most + SHOW_AT_ONCE)} />
    </Screen>
  );
}
