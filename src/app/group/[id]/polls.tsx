import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { HeadedRow, RowHeading } from '@/components/coming-up';
import { PollCard } from '@/components/poll-card';
import { PastPollRow, PollsIntro } from '@/components/polls-page';
import { Button, ErrorNote, Loading, Screen, SHOW_AT_ONCE, ShowMore, T, TopBar } from '@/components/ui';
import { fetchGroup, type GroupData } from '@/lib/data';
import { NO_POLLS } from '@/lib/poll-data';
import { newPollPage, NO_OPEN_POLLS, openPollsSays, openPollViews, pastPolls, START_A_POLL } from '@/lib/poll-page';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/**
 * Polls: the home of a group's polls, behind the "Polls" shortcut on its page.
 *
 * Before the group's first poll it says what a poll is for and offers three questions to start
 * from. After that it lists the open polls, each as its whole card, newest first, and under
 * "Past polls" the closed ones, the one closed last first, each a row that opens the closed poll.
 * "Start a poll" is pinned to the foot either way.
 */
export default function Polls() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useSession();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [now, setNow] = useState(() => new Date());
  // A group that has asked a great deal shows its latest past polls first. "Show more" brings the next few.
  const [most, setMost] = useState(SHOW_AT_ONCE);

  // Read afresh each time the page is come back to: a poll may have been started, voted in, closed or deleted.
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

  if (!group) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="Polls" backTo={`/group/${id}`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          {error ? 'The group could not be loaded. Check your connection, then try again.' : 'That group could not be found.'}
        </T>
      </Screen>
    );
  }

  const open = openPollViews(group, userId);
  const past = pastPolls(group.polls?.polls ?? [], now);
  // A poll puts its winner on a list, so a group with no list cannot start one yet.
  const canStart = group.polls !== null && group.lists.length > 0;
  const never = open.length === 0 && past.length === 0;

  return (
    <Screen footer={canStart ? <Button label={START_A_POLL} onPress={() => go(newPollPage())} /> : undefined}>
      <TopBar title="Polls" backTo={`/group/${id}`} />
      <ErrorNote message={error ?? (group.polls === null ? NO_POLLS : null)} />

      {group.polls === null ? null : never ? (
        <>
          <PollsIntro onStart={canStart ? (question) => go(newPollPage({ question })) : undefined} />
          {canStart ? null : (
            <T weight="medium" color={colors.textMuted} center>
              A poll puts its winner on a list, and this group has no lists yet. Make a list first.
            </T>
          )}
        </>
      ) : (
        <>
          {/* The open polls, each as its whole card at the full width of the page. With none open the heading says so, quietly. */}
          <HeadedRow heading={<RowHeading title="Open" none={NO_OPEN_POLLS} count={open.length} countSays={openPollsSays(open.length)} />}>
            {open.length > 0 ? (
              <View style={{ gap: 12 }}>
                {open.map((view) => (
                  <View key={view.poll.id}>
                    <PollCard
                      poll={view.poll}
                      options={view.options}
                      all={group.lists}
                      voted={view.voted}
                      votedCount={view.votedCount}
                      of={view.of}
                      onOpen={() => go(`poll?poll=${view.poll.id}`)}
                      onMore={() => go(`poll?poll=${view.poll.id}&menu=1`)}
                    />
                  </View>
                ))}
              </View>
            ) : null}
          </HeadedRow>

          {past.length > 0 ? (
            <HeadedRow heading={<RowHeading title="Past polls" />}>
              <View style={{ gap: 10 }}>
                {past.slice(0, most).map((poll) => (
                  <PastPollRow key={poll.id} poll={poll} onOpen={() => go(`poll?poll=${poll.id}`)} />
                ))}
                <ShowMore shown={Math.min(most, past.length)} total={past.length} onMore={() => setMost(most + SHOW_AT_ONCE)} />
              </View>
            </HeadedRow>
          ) : null}
        </>
      )}
    </Screen>
  );
}
