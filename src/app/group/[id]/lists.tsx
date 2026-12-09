import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { Daisy } from '@/components/daisy';
import { FIND_FROM, ListRow, RowTile } from '@/components/list-chooser';
import { MuteButton } from '@/components/list-mute';
import { Button, Card, ErrorNote, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { fetchGroup, listsByName, openList, setListMuted, type GroupData, type List } from '@/lib/data';
import { progressLine } from '@/lib/checklist';
import { KIND_NAMES, kindOf, optionsOf } from '@/lib/list-options';
import { MUTE_ABOUT, mutedIds, mutedLast, withMute } from '@/lib/list-mutes';
import { useTheme } from '@/lib/theme';

/**
 * Every list in the group, one under the other in order of name, each with its icon and how many
 * ideas it holds. The row of list tabs on the group page only has room for a few, so this is
 * where to find one among many. Tapping a list shuts the page and shows that list.
 *
 * It is also where a list is muted, for the person looking only (see `src/lib/list-mutes.ts`):
 * each row ends in a bell. The lists they have muted come last, under a heading of their own.
 */
export default function AllLists() {
  const { colors } = useTheme();
  const { id, list } = useLocalSearchParams<{ id: string; list?: string }>();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [find, setFind] = useState('');

  useEffect(() => {
    if (!id) return;
    fetchGroup(id).then(setGroup, (e: Error) => {
      setError(e.message);
      setGroup(null);
    });
  }, [id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));
  const pick = (listId: string | null) => {
    if (id) openList(id, { id: listId });
    back();
  };

  // Mute a list, or unmute it. The row answers at once, and the choice is saved behind that.
  const mute = async (listId: string, on: boolean) => {
    setError(null);
    setGroup((current) => (current && current.mutedLists ? { ...current, mutedLists: withMute(current.mutedLists, listId, on) } : current));
    try {
      await setListMuted(listId, on);
    } catch (e) {
      // Back to what was saved, and then why it could not be.
      setGroup((current) => (current && current.mutedLists ? { ...current, mutedLists: withMute(current.mutedLists, listId, !on) } : current));
      setError(e instanceof Error ? e.message : on ? 'Could not mute the list.' : 'Could not unmute the list.');
    }
  };

  if (group === undefined) return <Loading />;

  const lists = group?.lists ?? [];
  const muted = mutedIds(group?.mutedLists);
  // Whether lists can be muted at all: not until the database has update 038.
  const canMute = Boolean(group?.mutedLists);
  const wanted = find.trim().toLowerCase();
  // In order of name, with the muted ones after the rest.
  const sorted = mutedLast(listsByName(lists), muted);
  const shown = wanted ? sorted.filter((l) => l.name.toLowerCase().includes(wanted)) : sorted;
  const ideasOn = (listId: string) => group?.ideas.filter((i) => i.list_id === listId) ?? [];
  const ideasLine = (n: number) => (n === 0 ? 'Nothing yet' : n === 1 ? '1 idea' : `${n} ideas`);
  // Under a list's name: how much it holds, and its kind when it is not the usual one. A checklist
  // says how much of it is done instead.
  const aboutList = (l: List) => {
    const kind = kindOf(optionsOf(l));
    const held = ideasOn(l.id);
    if (kind === 'todo') return ideasLine(held.length);
    return `${(kind === 'check' ? progressLine(held) : null) ?? ideasLine(held.length)} · ${KIND_NAMES[kind]}`;
  };

  return (
    <Screen footer={<Button label="New list" kind="soft" onPress={() => router.replace(`/group/${id}/new-list` as never)} />}>
      <TopBar title="Lists" subtitle={lists.length === 1 ? '1 list' : `${lists.length} lists`} backTo={`/group/${id}`} close />
      <ErrorNote message={error} />
      {lists.length >= FIND_FROM ? <Field label="Find a list" value={find} onChangeText={setFind} placeholder="Type part of its name" maxLength={40} /> : null}
      <Card style={{ padding: 8, gap: 2 }}>
        {/* "Newest" is every list together, so it stays at the top, out of the order of names. */}
        {wanted ? null : (
          <ListRow
            picture={
              <View style={{ width: 44, height: 44, borderRadius: 15, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.background }}>
                <Daisy size={28} />
              </View>
            }
            name="Newest"
            about="Every list together, newest first"
            on={!list}
            onPress={() => pick(null)}
          />
        )}
        {shown.map((l, place) => {
          const isMuted = muted.has(l.id);
          return (
            <View key={l.id}>
              {/* Over the first of the lists this person has muted. */}
              {isMuted && !muted.has(shown[place - 1]?.id ?? '') ? (
                <T size={13} weight="extra" color={colors.textMuted} style={{ paddingHorizontal: 8, paddingTop: 12, paddingBottom: 4 }}>
                  Muted for you
                </T>
              ) : null}
              {/* The bell is beside the row and not on it, since a button must not hold another button. */}
              <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <ListRow picture={<RowTile list={l} all={lists} />} name={l.name} about={isMuted ? `Muted · ${aboutList(l)}` : aboutList(l)} on={l.id === list} onPress={() => pick(l.id)} />
                </View>
                {canMute ? <MuteButton name={l.name} muted={isMuted} onPress={() => void mute(l.id, !isMuted)} /> : null}
              </View>
            </View>
          );
        })}
        {wanted && shown.length === 0 ? (
          <View style={{ padding: 12 }}>
            <T size={14} weight="medium" color={colors.textMuted}>
              No list has that in its name.
            </T>
          </View>
        ) : null}
      </Card>
      {canMute && lists.length > 0 ? (
        <T size={13} color={colors.textMuted}>
          The bell mutes a list for you only. {MUTE_ABOUT}
        </T>
      ) : null}
    </Screen>
  );
}
