import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { View } from 'react-native';

import { IdeaPicture, type PictureChoice } from '@/components/idea-picture';
import { IdeaTagsPicker } from '@/components/idea-tags-picker';
import { LinkPreviewNote, useLinkPreview } from '@/components/link-preview';
import { AddBoxes, ListChooser } from '@/components/list-chooser';
import { PlaceBox } from '@/components/place-box';
import { Button, Card, ErrorNote, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { deleteIdea, fetchGroup, findIdea, lateChange, markChanged, updateIdea, type Idea, type IdeaTags, type List } from '@/lib/data';
import { LINK_MAX, NOTE_MAX, tidyLink } from '@/lib/links';
import { ideaPhoto, samePhoto } from '@/lib/idea-photos';
import { formShows } from '@/lib/list-options';
import { lookFor } from '@/lib/looks';
import { mapIdeas, toPins } from '@/lib/map-pins';
import { reportChosen } from '@/lib/photo-search';
import { removePicture, uploadPicture } from '@/lib/picture-files';
import { ownPicture } from '@/lib/pictures';
import { placeForLink, placeOf, samePlace, searchHint, type Place } from '@/lib/places';
import { isHeld } from '@/lib/polls';
import { attachPreview } from '@/lib/preview';
import { useTheme } from '@/lib/theme';

/**
 * Change an idea's words or list, or remove it. Any member of the group can.
 *
 * An idea that is an option in a poll can be changed here too, all but its list: a poll holds it,
 * and it goes on a list when the poll lets it go (src/lib/polls.ts).
 */
export default function EditIdea() {
  const { colors } = useTheme();
  // `place` is said by the map's "Add places": the form opens at the place box, ready to be typed in.
  const { id, idea: ideaId, place: forPlace } = useLocalSearchParams<{ id: string; idea?: string; place?: string }>();
  const [idea, setIdea] = useState<Idea | null | undefined>(undefined);
  const [lists, setLists] = useState<List[]>([]);
  const [listId, setListId] = useState<string | null>(null);
  const [title, setTitle] = useState('');
  const [link, setLink] = useState('');
  const [note, setNote] = useState('');
  const [tags, setTags] = useState<IdeaTags>({ takes: null, setting: null });
  // Boxes the list leaves off the form that the person has asked for, for this idea only.
  const [added, setAdded] = useState({ link: false, note: false, place: Boolean(forPlace) });
  // Where the idea is: the place it has, another chosen here, or none.
  const [place, setPlace] = useState<Place | null>(null);
  // The link, and where it ended up, that a place was last read from. Each is read once.
  const [readFor, setReadFor] = useState<string | null>(null);
  // When the form was opened, which is "now" for the days on other ideas' pins.
  const [opened] = useState(() => new Date());
  // The group's other ideas with whatever places they have, which say where place search should look first.
  const [others, setOthers] = useState<Idea[]>([]);
  // The idea's picture: the one it has (its own, or a photo found by search), a new one chosen here, or none.
  const [picture, setPicture] = useState<PictureChoice>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    fetchGroup(id)
      .then((g) => {
        // On a list, or held by a poll.
        const found = findIdea(g, ideaId);
        setIdea(found);
        setLists(g?.lists ?? []);
        setOthers((g?.ideas ?? []).filter((i) => i.id !== ideaId));
        if (found) {
          setPlace(placeOf(found.place));
          setListId(found.list_id);
          setTitle(found.title);
          setLink(found.link ?? '');
          setNote(found.note ?? '');
          setTags({ takes: found.takes ?? null, setting: found.setting ?? null });
          // Its own picture is the one its card shows, so that is the one the form shows too.
          const has = ownPicture(found.picture);
          const photo = ideaPhoto(found.photo);
          setPicture(has ? { kind: 'kept', path: has } : photo ? { kind: 'found', photo } : null);
        }
      })
      .catch((e: Error) => {
        setError(e.message);
        setIdea(null);
      });
  }, [id, ideaId]);

  const back = () => (router.canGoBack() ? router.back() : router.replace(`/group/${id}` as never));

  // Each list says which boxes it wants. A box with something already in it always shows, so a
  // link or note the idea came with can be changed or taken off.
  const hadPlace = placeOf(idea?.place);
  const shows = formShows(lists.find((l) => l.id === listId), {
    link: added.link || Boolean(idea?.link) || link.trim() !== '',
    note: added.note || Boolean(idea?.note) || note.trim() !== '',
    place: added.place || hadPlace !== null || place !== null,
  });
  // The picture the idea will have. The one it has now needs no looking up.
  const preview = useLinkPreview(link, idea?.link ? { link: idea.link, picture: idea.image_url ?? null } : null);

  // A link copied from a maps app often carries its place. It is only read from a link that is
  // new to the idea: opening the form does not add a place to an idea that was saved without one.
  // A place the person chose themselves is never replaced.
  const typedLink = tidyLink(shows.link ? link : '');
  const newLink = typedLink.ok && typedLink.link && typedLink.link !== (idea?.link ?? null) ? typedLink.link : null;
  const landed = newLink && (preview.state === 'found' || preview.state === 'missing') && preview.link === newLink ? (preview.at ?? null) : null;
  const readKey = newLink ? `${newLink} ${landed ?? ''}` : null;
  if (readKey !== readFor) {
    setReadFor(readKey);
    const read = readKey ? placeForLink(newLink, landed, title) : null;
    if (read && (!place || place.source === 'link')) setPlace(read);
  }
  // Where place search looks first: near the other places on this list, or failing that the group's.
  const near = searchHint(others, listId);

  const save = async () => {
    if (!id || !idea || !listId || !title.trim() || busy) return;
    const tidy = tidyLink(link);
    if (!tidy.ok) {
      setError('That link does not look like a web address. Check it, or leave it empty.');
      return;
    }
    setBusy(true);
    setError(null);
    // The picture is only sent when it was changed: a new one is kept first, and one taken off is
    // saved as none. Either way the file it had before is removed once the change is saved.
    const had = ownPicture(idea.picture);
    // The same for a photo found by search. An idea has one or the other: choosing either takes
    // the other off, and taking the picture off leaves the idea with neither.
    const hadPhoto = ideaPhoto(idea.photo);
    const found = picture?.kind === 'found' ? picture.photo : null;
    // The place is only sent when it was changed: another one, a new name for it, or none.
    const replaced = samePlace(place, hadPlace) ? undefined : place;
    let fresh: string | null = null;
    try {
      if (picture?.kind === 'new') fresh = await uploadPicture(id, picture.chosen);
      const repictured = fresh ? fresh : picture?.kind !== 'kept' && had ? null : undefined;
      const rephotoed = found ? (samePhoto(found, hadPhoto) ? undefined : found) : picture?.kind !== 'kept' && hadPhoto ? null : undefined;
      // The tags are only sent when they were changed, so saving anything else leaves them alone.
      const retagged = tags.takes !== (idea.takes ?? null) || tags.setting !== (idea.setting ?? null);
      await updateIdea(idea.id, { title: title.trim(), link: tidy.link, note: note.trim() || null, listId, tags: retagged ? tags : undefined, picture: repictured, photo: rephotoed, place: replaced });
      if (repictured !== undefined && had) void removePicture(had);
      // Unsplash asks to be told when one of its photos is put to use.
      if (rephotoed && picture?.kind === 'found' && picture.found) reportChosen(picture.found);
      // The link's preview picture is looked up afresh in the background on every save, so a
      // picture that has stopped loading is replaced, and a link that had none gets another try.
      // A picture found while typing a new link is used as it is.
      const seen = preview.state === 'found' && preview.link === tidy.link && tidy.link !== idea.link ? preview.picture : null;
      if (tidy.link) void attachPreview(idea.id, tidy.link, seen).then((saved) => saved && lateChange(id));
      markChanged(id);
      back();
    } catch (e) {
      if (fresh) void removePicture(fresh);
      setError(e instanceof Error ? e.message : 'Could not save the idea.');
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!id || !idea || busy) return;
    setBusy(true);
    setError(null);
    try {
      await deleteIdea(idea.id);
      // Its picture goes with it.
      void removePicture(idea.picture);
      markChanged(id);
      back();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove the idea.');
      setBusy(false);
    }
  };

  if (idea === undefined) return <Loading />;
  if (!idea) {
    return (
      <Screen footer={<Button label="Back to the group" kind="soft" onPress={back} />}>
        <TopBar title="Edit idea" backTo={`/group/${id}`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          That idea is no longer in the group.
        </T>
      </Screen>
    );
  }

  return (
    <Screen footer={<Button label="Save changes" onPress={save} disabled={!title.trim() || !listId} busy={busy && !confirming} />}>
      <TopBar title="Edit idea" backTo={`/group/${id}`} />
      <Field label="What's the idea?" value={title} onChangeText={setTitle} maxLength={120} />
      {isHeld(idea) ? (
        <T size={13} color={colors.textMuted}>
          This is an option in a poll, so its list cannot be changed here.
        </T>
      ) : (
        <ListChooser all={lists} lists={lists} chosenId={listId} onChoose={setListId} />
      )}
      {shows.place ? <PlaceBox value={place} onChange={setPlace} near={near} around={toPins(mapIdeas(others).placed, lists, opened)} color={lookFor(lists.find((l) => l.id === listId), Math.max(0, lists.findIndex((l) => l.id === listId))).color} focusSoon={Boolean(forPlace) && !hadPlace} /> : null}
      {shows.link ? (
        <View style={{ gap: 8 }}>
          <Field label="Link (optional)" value={link} onChangeText={setLink} placeholder="A trailer, a map pin, a menu..." kind="link" maxLength={LINK_MAX} />
          {shows.place && !link.trim() ? (
            <T size={13} color={colors.textMuted}>
              Pasted a map link? We read the place from it when we can.
            </T>
          ) : null}
          {/* The idea's own picture is the one its card shows, so the link's is not promised then. */}
          {picture ? null : <LinkPreviewNote preview={preview} label={title.trim()} />}
        </View>
      ) : null}
      {shows.note ? <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="Why it'd be fun" multiline maxLength={NOTE_MAX} /> : null}
      {shows.tags ? <IdeaTagsPicker value={tags} onChange={setTags} /> : null}
      <AddBoxes
        link={!shows.link}
        note={!shows.note}
        place={!shows.place}
        onLink={() => setAdded({ ...added, link: true })}
        onNote={() => setAdded({ ...added, note: true })}
        onPlace={() => setAdded({ ...added, place: true })}
      />
      <IdeaPicture value={picture} onChange={setPicture} name={title} />
      <ErrorNote message={error} />
      {confirming ? (
        <Card style={{ padding: 18, gap: 10 }}>
          <T size={16} weight="extra">
            Remove this idea?
          </T>
          <T size={14} weight="medium" color={colors.textMuted}>
            {isHeld(idea)
              ? 'It disappears for everyone in the group, along with its comments, and is taken out of the poll. Votes for it go with it.'
              : 'It disappears for everyone in the group, along with its reactions and comments.'}
          </T>
          <T size={14} weight="extra" color={colors.danger}>
            This cannot be undone.
          </T>
          <Button label="Remove the idea" kind="danger" small onPress={remove} busy={busy} />
          <Button label="Keep it" kind="ghost" small onPress={() => setConfirming(false)} disabled={busy} />
        </Card>
      ) : (
        <Button label="Remove this idea" kind="ghost" small onPress={() => setConfirming(true)} disabled={busy} />
      )}
    </Screen>
  );
}
