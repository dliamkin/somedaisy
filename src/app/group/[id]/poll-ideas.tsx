import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';

import { CheckIcon } from '@/components/daisy';
import { OptionPicture, OptionRow } from '@/components/poll-bits';
import { Button, Chip, ErrorNote, GUTTER, Loading, Screen, SHOW_AT_ONCE, ShowMore, T, TopBar } from '@/components/ui';
import { fetchGroup, type GroupData } from '@/lib/data';
import { cardPicture } from '@/lib/pictures';
import { addToPollLabel, borrowable, leavePicked, pickingFor } from '@/lib/poll-draft';
import { openPolls, OPTIONS_MAX } from '@/lib/polls';
import { useSession } from '@/lib/session';
import { useTheme } from '@/lib/theme';

/**
 * Pick from ideas: tick the ideas the group already has that should be options in the poll being
 * made. They are borrowed: they show in the poll while it is open and go back to their own lists
 * when it closes. An idea with a date, one the group is finding a day for and one another poll
 * has borrowed cannot be picked, and each says why.
 *
 * The poll itself stays on the page this one was opened from (new-poll.tsx). The two leave word
 * for each other in `src/lib/poll-draft.ts`.
 */
export default function PollIdeas() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useSession();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  // What the poll already has, and how many more it can take. Read once, when the page opens.
  const [opened] = useState(() => (id ? pickingFor(id) : null));
  const [listId, setListId] = useState<string | null>(null);
  const [ticked, setTicked] = useState<string[]>([]);
  const [showing, setShowing] = useState(SHOW_AT_ONCE);

  useEffect(() => {
    if (!id) return;
    fetchGroup(id).then(setGroup, (e: Error) => {
      setError(e.message);
      setGroup(null);
    });
  }, [id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}/new-poll` as never));

  if (group === undefined) return <Loading />;
  if (!group) {
    return (
      <Screen footer={<Button label="Back" kind="soft" onPress={back} />}>
        <TopBar title="Pick from ideas" backTo={`/group/${id}/new-poll`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          {error ? 'The ideas could not be loaded. Check your connection, then try again.' : 'That group could not be found.'}
        </T>
      </Screen>
    );
  }

  const already = new Set(opened?.already ?? []);
  const room = opened?.room ?? OPTIONS_MAX;
  const asked = new Set((group.asks ?? []).map((a) => a.idea_id));
  // The ideas an open poll has borrowed, shown faded so nobody wonders where they went. One made
  // for a poll was never on a list, so it is not among them.
  const open = new Set(openPolls(group.polls?.polls ?? []).map((p) => p.id));
  const made = new Set((group.polls?.options ?? []).filter((o) => o.made).map((o) => o.idea_id));
  const lent = group.held.filter((idea) => idea.poll_id && open.has(idea.poll_id) && !made.has(idea.id));
  // What the poll already has is not offered again.
  const rows = borrowable(group.ideas, lent, asked).filter((row) => !already.has(row.idea.id));
  const counts = new Map<string, number>();
  for (const row of rows) counts.set(row.idea.list_id, (counts.get(row.idea.list_id) ?? 0) + 1);
  const lists = group.lists.filter((l) => counts.has(l.id));
  const chosenList = lists.some((l) => l.id === listId) ? listId : null;
  const inList = chosenList ? rows.filter((row) => row.idea.list_id === chosenList) : rows;
  const full = ticked.length >= room;
  const nameOf = (uid: string | null) => (uid === userId ? 'you' : (group.members.find((m) => m.user_id === uid)?.name ?? 'someone'));

  const tick = (ideaId: string) => setTicked((now) => (now.includes(ideaId) ? now.filter((t) => t !== ideaId) : now.length >= room ? now : [...now, ideaId]));

  const add = () => {
    leavePicked(group.id, ticked);
    back();
  };

  return (
    <Screen
      footer={
        <>
          {full && room > 0 ? (
            <T size={13} color={colors.textMuted} center>
              {`That fills the poll. It can have ${OPTIONS_MAX} options at most.`}
            </T>
          ) : null}
          <Button label={addToPollLabel(ticked.length)} onPress={add} disabled={ticked.length === 0} />
        </>
      }>
      <TopBar title="Pick from ideas" backTo={`/group/${id}/new-poll`} />
      <T size={14} weight="medium" color={colors.textMuted} center>
        They show in the poll while it is open, then go back to their own lists.
      </T>

      {lists.length > 1 ? (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginHorizontal: -GUTTER, flexGrow: 0 }} contentContainerStyle={{ paddingHorizontal: GUTTER, gap: 8 }}>
          <Chip label="All lists" dark selected={chosenList === null} onPress={() => setListId(null)} />
          {lists.map((l) => (
            <Chip
              key={l.id}
              label={l.name}
              count={counts.get(l.id) ?? 0}
              dark
              selected={chosenList === l.id}
              onPress={() => {
                setListId(l.id);
                setShowing(SHOW_AT_ONCE);
              }}
            />
          ))}
        </ScrollView>
      ) : null}

      {rows.length === 0 ? (
        <T weight="medium" color={colors.textMuted} center>
          {already.size > 0 ? 'Every idea that can be picked is in the poll already.' : 'There are no ideas to pick from yet. Go back and add an option instead.'}
        </T>
      ) : (
        <View style={{ gap: 8 }}>
          {inList.slice(0, showing).map(({ idea, why }) => {
            const on = ticked.includes(idea.id);
            const from = group.lists.find((l) => l.id === idea.list_id) ?? null;
            const by = `Added by ${nameOf(idea.added_by)}`;
            // With every list on show, the row says which list the idea is on.
            const about = why ?? (chosenList === null && lists.length > 1 && from ? `${from.name} · ${by}` : by);
            return (
              <OptionRow
                key={idea.id}
                picture={<OptionPicture picture={cardPicture(idea)} list={from} all={group.lists} />}
                name={idea.title}
                about={about}
                faded={Boolean(why) || (full && !on)}
                selected={on}
                label={`${idea.title}. ${about}.`}
                onPress={why ? undefined : () => tick(idea.id)}
                right={
                  why ? null : (
                    <View
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: 14,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderWidth: 2,
                        borderColor: on ? colors.button : colors.outline,
                        backgroundColor: on ? colors.button : 'transparent',
                      }}>
                      {on ? <CheckIcon color={colors.onButton} size={12} /> : null}
                    </View>
                  )
                }
              />
            );
          })}
          <ShowMore shown={Math.min(showing, inList.length)} total={inList.length} onMore={() => setShowing(showing + SHOW_AT_ONCE)} />
        </View>
      )}
    </Screen>
  );
}
