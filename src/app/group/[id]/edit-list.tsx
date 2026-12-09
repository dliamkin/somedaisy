import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';

import { Dialog } from '@/components/dialog';
import { ListLookPicker, type LookChoice } from '@/components/list-look-picker';
import { ListOptionsPicker } from '@/components/list-options-picker';
import { Button, Card, ErrorNote, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { fetchLists, keepsChecklists, keepsListOptions, keepsPlaces, markChanged, NO_CHECKLISTS, NO_LIST_OPTIONS, NO_LIST_PLACES, openList, removeList, renameList, setListLook, setListOptions, type List } from '@/lib/data';
import { optionsOf, sameOptions, type ListOptions } from '@/lib/list-options';
import { cleanHex, isIcon } from '@/lib/looks';
import { useTheme } from '@/lib/theme';

/** A list's icon and colour as it has them now. Null where the app chooses for it. */
const lookOf = (list: List): LookChoice => ({ icon: isIcon(list.icon) ? list.icon : null, color: cleanHex(list.color) });

/**
 * Change a list, on a page of its own: its name, what kind of list it is, and how it looks, all
 * saved with one button. It is the page that makes a list (new-list.tsx), filled in. A list's
 * menu on the group's page opens it, and so does the list's name in the group's settings.
 *
 * The list can be removed from here too, when nothing is on it. That is asked about first.
 */
export default function EditList() {
  const { colors } = useTheme();
  const { id, list: listId } = useLocalSearchParams<{ id: string; list?: string }>();
  const [lists, setLists] = useState<List[] | null>(null);
  const [name, setName] = useState('');
  const [options, setOptions] = useState<ListOptions | null>(null);
  const [look, setLook] = useState<LookChoice | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Whether "Remove this list" has been tapped, and why it could not be removed.
  const [removing, setRemoving] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchLists(id).then(
      (found) => {
        setLists(found);
        const mine = found.find((l) => l.id === listId);
        if (!mine) return;
        setName(mine.name);
        setOptions(optionsOf(mine));
        setLook(lookOf(mine));
      },
      (e: Error) => {
        setError(e.message);
        setLists([]);
      },
    );
  }, [id, listId]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));

  if (lists === null) return <Loading />;

  const place = lists.findIndex((l) => l.id === listId);
  const list = place === -1 ? null : lists[place];
  if (!id || !list || !options || !look) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="Edit list" backTo={`/group/${id}`} close />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          That list is no longer in the group.
        </T>
      </Screen>
    );
  }

  const clean = name.trim();
  const was = { options: optionsOf(list), look: lookOf(list) };
  const renamed = clean !== list.name;
  const newKind = !sameOptions(options, was.options);
  const newLook = look.icon !== was.look.icon || look.color !== was.look.color;

  const save = async () => {
    if (!clean || busy) return;
    setBusy(true);
    setError(null);
    try {
      // Only what was changed is sent, so a database without one of the updates still saves the rest.
      if (renamed) await renameList(list.id, clean);
      if (newKind) await setListOptions(list.id, options);
      if (newLook) await setListLook(list.id, look);
      markChanged(id);
      back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save the list. Try again.');
      setBusy(false);
    }
  };

  const remove = async () => {
    if (busy) return;
    setBusy(true);
    setRefused(null);
    try {
      await removeList(list.id);
      markChanged(id);
      // The group page goes back to every list together, since this one is gone.
      openList(id, { id: null });
      back();
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'Could not remove the list.');
      setBusy(false);
    }
  };

  return (
    <>
      <Screen footer={<Button label="Save list" onPress={() => void save()} disabled={!clean || !(renamed || newKind || newLook)} busy={busy && !removing} />}>
        <TopBar title="Edit list" subtitle={list.name} backTo={`/group/${id}`} close />
        <Field label="List name" value={name} onChangeText={setName} maxLength={40} />
        {keepsListOptions(lists) === false ? <ErrorNote message={`${NO_LIST_OPTIONS} Until it is run, every list is a list of things to do.`} /> : null}
        {options.checks && keepsListOptions(lists) !== false && keepsChecklists(lists) === false ? <ErrorNote message={NO_CHECKLISTS} /> : null}
        {/* And for the place box, once its switch has been touched. */}
        {options.places !== undefined && keepsPlaces(lists) === false ? <ErrorNote message={NO_LIST_PLACES} /> : null}
        <Card>
          <ListOptionsPicker value={options} onChange={setOptions} />
        </Card>
        <Card>
          <ListLookPicker name={name} place={place} value={look} onChange={setLook} />
        </Card>
        <ErrorNote message={error} />
        <Button
          label="Remove this list"
          kind="ghost"
          small
          onPress={() => {
            setRefused(null);
            setRemoving(true);
          }}
          disabled={busy}
        />
      </Screen>
      {removing ? (
        <Dialog title={`Remove ${list.name}?`} onClose={() => setRemoving(false)} locked={busy}>
          <T size={15} weight="medium">
            The list goes for everyone in the group. Only a list with nothing on it can be removed: not ideas, and not things you have done.
          </T>
          <ErrorNote message={refused} />
          <Button label="Remove list" kind="danger" onPress={() => void remove()} busy={busy} />
          <Button label="Keep it" kind="ghost" small onPress={() => setRemoving(false)} disabled={busy} />
        </Dialog>
      ) : null}
    </>
  );
}
