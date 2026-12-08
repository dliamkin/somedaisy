import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { AvatarStack } from '@/components/avatar-stack';
import { Cover } from '@/components/cover';
import { CoverCredit } from '@/components/cover-credit';
import { CoverPicker, type FreshPhoto } from '@/components/cover-picker';
import { Button, ErrorNote, Loading, Screen, T, TopBar } from '@/components/ui';
import { useCoverPhotos } from '@/lib/cover-addresses';
import { PHOTO_NOT_SAVED, photoToSend, uploadedPhoto } from '@/lib/cover-photos';
import { coverOf, coverPath, sameCover, type Cover as CoverData } from '@/lib/covers';
import { fetchGroup, markChanged, saveCover, type GroupData } from '@/lib/data';
import { reportChosen, searchedPhoto, type FoundPhoto } from '@/lib/photo-search';
import { removeCover, uploadCover } from '@/lib/picture-files';
import { levelFor, TITLES } from '@/lib/points';
import { useTheme } from '@/lib/theme';

/**
 * The cover picker: choose how a group's cover looks, in colours or with a photo. The cover at
 * the top is a preview, with the group's real name and daisy, and changes with every tap. Nothing
 * changes for anyone else until "Save cover" is tapped. Any member can change the cover.
 *
 * What there is to choose from is `CoverPicker` (src/components/cover-picker.tsx), which the form
 * that makes a group has too. A photo of the group's own is cut to shape there and only sent when
 * the cover is saved. A group keeps one photo: a new one takes the place of the old, and going
 * back to colours or to a photo found by search removes it.
 */
export default function GroupCover() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  // The cover as chosen so far. Null until something is chosen, which leaves the cover the group has.
  const [chosen, setChosen] = useState<CoverData | null>(null);
  // A photo picked here and not yet sent, with the version it will be saved under. It is what the
  // preview shows while the chosen cover is that photo.
  const [fresh, setFresh] = useState<FreshPhoto | null>(null);
  // The photo last tapped in the search results, kept so the photo service can be told if it is saved.
  const [tapped, setTapped] = useState<FoundPhoto | null>(null);
  const [choosing, setChoosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Where the photo the group already has loads from.
  const photoOf = useCoverPhotos(group ? [coverOf(group)] : []);

  useEffect(() => {
    if (!id) return;
    fetchGroup(id).then(setGroup, (e: Error) => {
      setError(e.message);
      setGroup(null);
    });
  }, [id]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}/settings` as never));

  if (group === undefined) return <Loading />;
  if (!group || !id) {
    return (
      <Screen footer={<Button label="Back to groups" kind="soft" onPress={() => router.replace('/')} />}>
        <TopBar title="Group cover" backTo="/" />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          That group is not available.
        </T>
      </Screen>
    );
  }

  const saved = coverOf(group);
  const cover = chosen ?? saved;
  const people = group.members.length;
  // A photo picked here is shown straight from the device. The one already saved comes from storage.
  const pending = photoToSend(cover, fresh);
  const photo = pending ? { uri: pending.uri } : photoOf(cover);

  const save = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // The photo goes first: the cover is only saved once there is a photo for it to point at.
      if (pending) await uploadCover(id, pending);
      await saveCover(id, cover);
      // Back to colours, or on to a photo found by search: the photo the group had uploaded is no
      // longer shown anywhere, so it is removed.
      if (uploadedPhoto(saved) && !uploadedPhoto(cover)) await removeCover(id);
      // The photo service asks to be told when one of its photos is put to use.
      if (tapped && searchedPhoto(cover)?.url === tapped.url) reportChosen(tapped);
      // The group's page tells the other members when it next comes into view.
      markChanged(id);
      back();
    } catch (e) {
      setError(e instanceof Error ? e.message : pending ? PHOTO_NOT_SAVED : 'Could not save the cover. Try again.');
      setBusy(false);
    }
  };

  return (
    <Screen footer={<Button label="Save cover" onPress={() => void save()} disabled={sameCover(cover, saved) || choosing} busy={busy} />}>
      <TopBar title="Group cover" backTo={`/group/${id}/settings`} />
      <Cover
        cover={cover}
        place="picker"
        name={group.name}
        // One petal for each rank the group has reached. Without points, the whole daisy.
        earned={group.points !== null ? levelFor(group.points).index + 1 : TITLES.length}
        photo={photo}
        style={{ borderRadius: 26 }}>
        {(ink, shade) => (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <AvatarStack members={group.members} size={28} ring={colors.white} ink={ink} />
            <T size={14} weight="extra" color={ink} style={shade}>
              {people === 1 ? "It's just you" : `${people} people`}
            </T>
          </View>
        )}
      </Cover>
      <CoverCredit cover={cover} />
      <CoverPicker
        cover={cover}
        onChange={setChosen}
        path={coverPath(id)}
        half={saved.kind === 'photo' ? 'photo' : 'colors'}
        kept={saved.kind === 'photo'}
        pending={pending !== null}
        busy={busy}
        onFresh={setFresh}
        onFound={setTapped}
        onChoosing={setChoosing}
        onError={setError}
      />
      <ErrorNote message={error} />
    </Screen>
  );
}
