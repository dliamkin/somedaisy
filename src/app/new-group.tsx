import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';

import { Cover } from '@/components/cover';
import { CoverCredit } from '@/components/cover-credit';
import { CoverPicker, type FreshPhoto } from '@/components/cover-picker';
import { Button, Chip, ErrorNote, Field, Screen, T, TopBar } from '@/components/ui';
import { useCoverPhotos } from '@/lib/cover-addresses';
import { photoToSend } from '@/lib/cover-photos';
import { CLASSIC, coverChange, coverIn, DEFAULT_CLASSIC, NAME_MAX, type Cover as CoverData } from '@/lib/covers';
import { createGroup, saveCover } from '@/lib/data';
import { reportChosen, searchedPhoto, type FoundPhoto } from '@/lib/photo-search';
import { removeCover, uploadCover } from '@/lib/picture-files';
import { STARTER_LISTS, useTheme } from '@/lib/theme';

/**
 * The form that makes a group: its name, its cover and the lists it starts with. The cover is
 * chosen with the same picker the group's settings lead to (src/components/cover-picker.tsx), so
 * it can be colours or a photo from the start. Only the three colours of a group's own are left
 * for later, to keep the form short.
 */
export default function NewGroup() {
  const { colors } = useTheme();
  const [name, setName] = useState('');
  const [cover, setCover] = useState<CoverData>({ kind: 'classic', background: CLASSIC[DEFAULT_CLASSIC], pattern: true });
  // A photo chosen here and not yet sent. It can only be sent once the group exists to keep it.
  const [fresh, setFresh] = useState<FreshPhoto | null>(null);
  // The photo last tapped in the search results, so the photo service can be told if it is used.
  const [found, setFound] = useState<FoundPhoto | null>(null);
  const [choosing, setChoosing] = useState(false);
  // Why a photo could not be used, said under the picker, where the person is looking.
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [lists, setLists] = useState<string[]>(['Movies', 'Places', 'Food']);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Where a photo found by search loads from. One chosen from the phone is shown straight from the phone.
  const photoOf = useCoverPhotos([]);
  const pending = photoToSend(cover, fresh);

  const toggle = (l: string) => setLists((cur) => (cur.includes(l) ? cur.filter((x) => x !== l) : [...cur, l]));

  const submit = async () => {
    if (!name.trim() || busy || choosing) return;
    setBusy(true);
    setError(null);
    try {
      const ordered = STARTER_LISTS.filter((l) => lists.includes(l));
      // A group is made with a classic colour, as it always was. Anything newer is saved onto it
      // straight after. If that cannot be saved, the group is still made, with its classic colour,
      // and the next page says so.
      const change = coverChange(cover);
      const id = await createGroup(name.trim(), change.cover ?? DEFAULT_CLASSIC, ordered);
      let covered = true;
      if (change.cover_style) {
        try {
          // The photo goes first: the cover is only saved once there is a photo for it to point at,
          // in the folder of the group that now exists.
          if (pending) await uploadCover(id, pending);
          await saveCover(id, coverIn(id, cover));
          // The photo service asks to be told when one of its photos is put to use.
          if (found && searchedPhoto(cover)?.url === found.url) reportChosen(found);
        } catch {
          covered = false;
          // A photo that was sent, with no cover to show it, is not left behind.
          if (pending) void removeCover(id);
        }
      }
      // Straight on to inviting people: a group with one person in it has nobody to plan with.
      router.replace(`/group/${id}/invite?new=1${covered ? '' : '&cover=no'}` as never);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create the group.');
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button label="Create group" onPress={submit} disabled={!name.trim() || choosing} busy={busy} />}>
      <TopBar title="New group" subtitle="Step 1 of 2" backTo="/" />
      <Field label="Group name" value={name} onChangeText={setName} placeholder="Roommates, book club, us two..." maxLength={NAME_MAX} autoFocus />
      <View style={{ gap: 8 }}>
        <T size={16} weight="extra">
          Pick a cover
        </T>
        {/* The cover as it will look, with the name as typed so far. A new group has one petal. */}
        <Cover cover={cover} place="picker" name={name.trim() || 'Your group'} earned={1} photo={pending ? { uri: pending.uri } : photoOf(cover)} style={{ borderRadius: 26 }} />
        <CoverCredit cover={cover} />
        <T size={14} color={colors.textMuted}>
          Colours or a photo. You can change it later in the group&apos;s settings, and pick colours of your own there.
        </T>
      </View>
      {/* The folder a photo is kept in is the group's, which has no name until the group is made: `coverIn` gives it one then. */}
      <CoverPicker cover={cover} onChange={setCover} path="" own={false} pending={pending !== null} busy={busy} onFresh={setFresh} onFound={setFound} onChoosing={setChoosing} onError={setPhotoError} />
      <ErrorNote message={photoError} />
      <View style={{ gap: 8 }}>
        <T size={16} weight="extra">
          Start with some lists
        </T>
        <T size={14} color={colors.textMuted}>
          You can add more inside the group.
        </T>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {STARTER_LISTS.map((l) => (
            <Chip key={l} label={l} selected={lists.includes(l)} onPress={() => toggle(l)} />
          ))}
        </View>
      </View>
      <ErrorNote message={error} />
    </Screen>
  );
}
