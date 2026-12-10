import { useEffect, useState } from 'react';
import { Keyboard, Pressable, ScrollView, useWindowDimensions, View } from 'react-native';

import { LINK_MAX, NOTE_MAX, siteName, tidyLink } from '@/lib/links';
import type { NewOption } from '@/lib/poll-data';
import { addedLine, linksIn, readLinks } from '@/lib/poll-draft';
import { OPTIONS_MAX } from '@/lib/polls';
import { fetchPreview, nameFromTitle, TITLE_MAX } from '@/lib/preview';
import { useTheme } from '@/lib/theme';

import { FoundThis, LinkPreviewNote, PasteLinkBox, useLinkPreview } from './link-preview';
import { AddBoxes } from './list-chooser';
import { Sheet } from './sheet';
import { Button, ErrorNote, Field, Segmented, T } from './ui';

// The two ways to add an option, the same two the New idea page has. "paste" starts from a link,
// and the page it goes to fills in the picture and the name. "type" is a name, with a link and a
// note if the person wants them.
type Mode = 'paste' | 'type';

const MODES: { key: Mode; label: string }[] = [
  { key: 'paste', label: 'Paste a link' },
  { key: 'type', label: 'Type it' },
];

// Room for every link of a full poll, pasted at once.
const PASTE_MAX = LINK_MAX * 10;

// Roughly how tall the rest of the sheet is: its heading, the switch and the buttons under the form.
const AROUND_FORM = 372;

/**
 * How tall the keyboard is while it is up, so the form can give way to it and the sheet's heading
 * stays on the screen. Always nothing on the website, where the page itself gets shorter.
 */
function useKeyboardHeight(): number {
  const [tall, setTall] = useState(0);
  useEffect(() => {
    const up = Keyboard.addListener('keyboardDidShow', (event) => setTall(event.endCoordinates.height));
    const down = Keyboard.addListener('keyboardDidHide', () => setTall(0));
    return () => {
      up.remove();
      down.remove();
    };
  }, []);
  return tall;
}

/**
 * "Add an option": a sheet for adding options to a poll, one after another, without leaving the
 * page the poll is on.
 *
 * Pasting a link reads its page and offers the page's picture and name under "Found this". The
 * name can be changed. "Add and paste another" adds it and clears the box for the next one, and
 * "Add and finish" adds it and shuts the sheet. Pasting several links at once, one on each line,
 * reads them all: the ones whose pages gave a name are added, and the rest are listed so they
 * can be typed in.
 *
 * `onAdd` is given the options to add and says how many of them it took, which is fewer than it
 * was given when the poll is full. It may save them at once (an open poll) or keep them for
 * later (a poll that has not started), and what it refuses is said here. `room` is how many more
 * options the poll can take.
 *
 * Like any sheet, it has to be placed last in the page's outermost box.
 */
export function AddOptionSheet({ room, onAdd, onClose }: { room: number; onAdd: (options: NewOption[]) => Promise<number> | number; onClose: () => void }) {
  const { colors } = useTheme();
  const { height } = useWindowDimensions();
  const keyboard = useKeyboardHeight();
  const [mode, setMode] = useState<Mode>('paste');
  const [link, setLink] = useState('');
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  // The boxes of the typed way that the person has asked for.
  const [boxes, setBoxes] = useState({ link: false, note: false });
  // The link whose page was last asked for a name, and the name it gave. A name the person has
  // typed or changed themselves is never replaced.
  const [namedFor, setNamedFor] = useState<string | null>(null);
  const [offered, setOffered] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // What was added last, said in the sheet so the person knows it went in.
  const [said, setSaid] = useState<string | null>(null);
  // Several links at once: how far the reading has got, and the links that gave no name.
  const [reading, setReading] = useState<{ done: number; of: number } | null>(null);
  const [unread, setUnread] = useState<string[]>([]);

  const full = room <= 0;
  const pasted = linksIn(link);
  // More than one link in the box: they are read together, and the box for one name is not shown.
  const several = mode === 'paste' && pasted.links.length > 1;
  const usesLink = mode === 'paste' || boxes.link;
  const preview = useLinkPreview(usesLink && !several ? link : '');
  const settled = preview.state === 'found' || preview.state === 'missing' ? preview : null;

  // When a pasted link's page has been read, its title becomes the option's name, unless the
  // person has already written one of their own.
  if (mode === 'paste' && settled && settled.link !== namedFor) {
    setNamedFor(settled.link);
    const name = settled.title ? nameFromTitle(settled.title) : null;
    if (name && (!title.trim() || title === offered)) {
      setTitle(name);
      setOffered(name);
    }
  }

  const tidy = tidyLink(usesLink && !several ? link : '');
  const ready = !full && Boolean(title.trim()) && tidy.ok && (mode === 'type' || tidy.link !== null);

  const clear = () => {
    setLink('');
    setTitle('');
    setNote('');
    setBoxes({ link: false, note: false });
    setNamedFor(null);
    setOffered(null);
  };

  const changeMode = (next: Mode) => {
    setMode(next);
    setError(null);
    // A link in the box stays for the typed way, in its own box.
    if (next === 'type' && link.trim()) setBoxes((b) => ({ ...b, link: true }));
  };

  // Add the one option in the form. `more` keeps the sheet open, cleared for the next.
  const add = async (more: boolean) => {
    if (busy || !title.trim()) return;
    if (!tidy.ok) {
      setError(mode === 'paste' ? 'That link does not look like a web address. Check it and try again.' : 'That link does not look like a web address. Check it, or leave it empty.');
      return;
    }
    if (mode === 'paste' && !tidy.link) return;
    setBusy(true);
    setError(null);
    try {
      const picture = preview.state === 'found' && preview.link === tidy.link ? preview.picture : null;
      const took = await onAdd([{ title: title.trim(), link: tidy.link, note: mode === 'type' && boxes.note ? note.trim() || null : null, image_url: picture }]);
      if (took < 1) {
        setError(`A poll can have ${OPTIONS_MAX} options at most.`);
      } else if (more) {
        setSaid(`Added ${title.trim()}.`);
        clear();
      } else {
        onClose();
        return;
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add the option. Try again.');
    }
    setBusy(false);
  };

  // Read every link in the box and add the ones whose pages gave a name.
  const addAll = async () => {
    if (busy || !several) return;
    setBusy(true);
    setError(null);
    setSaid(null);
    const links = pasted.links;
    setReading({ done: 0, of: links.length });
    try {
      const read = await readLinks(links, fetchPreview, (done, of) => setReading({ done, of }));
      const took = read.options.length > 0 ? await onAdd(read.options) : 0;
      const left = read.options.length - took;
      setSaid([took > 0 ? addedLine(took) : null, left > 0 ? `${left} did not fit. A poll can have ${OPTIONS_MAX} options at most.` : null].filter(Boolean).join(' ') || null);
      setUnread(read.unread);
      clear();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add the options. Try again.');
    }
    setReading(null);
    setBusy(false);
  };

  // A link that gave no name: put it in the typed way's link box, ready for a name.
  const typeIn = (address: string) => {
    setUnread((links) => links.filter((l) => l !== address));
    setMode('type');
    setLink(address);
    setTitle('');
    setNote('');
    setBoxes({ link: true, note: false });
    setError(null);
  };

  return (
    <Sheet title="Add an option" onClose={onClose}>
      <Segmented label="How to add the option" options={MODES} value={mode} onChange={changeMode} flat />
      {/* The form scrolls inside the sheet, so the buttons under it stay on the screen with the keyboard up. */}
      <ScrollView keyboardShouldPersistTaps="handled" style={{ maxHeight: Math.max(132, Math.min(height * 0.42, height - keyboard - AROUND_FORM)) }} contentContainerStyle={{ gap: 12, paddingBottom: 2 }}>
        {full ? (
          <T size={14} weight="medium" color={colors.textMuted}>
            {`This poll has ${OPTIONS_MAX} options, which is the most it can have.`}
          </T>
        ) : mode === 'paste' ? (
          <>
            <PasteLinkBox label="Paste a link and we will fill in the rest" value={link} onChange={setLink} placeholder="A place to stay, a menu, a trailer..." max={PASTE_MAX} />
            {several ? (
              <T size={14} weight="medium">
                {reading ? `Reading ${Math.min(reading.done + 1, reading.of)} of ${reading.of}...` : `${pasted.links.length} links. Each one becomes an option, named after its page.`}
              </T>
            ) : (
              <FoundThis preview={preview} name={title} onName={setTitle} what="Option" />
            )}
            {!several && !link.trim() ? (
              <T size={13} color={colors.textMuted}>
                Have a few? Paste several links at once, one on each line.
              </T>
            ) : null}
          </>
        ) : (
          <>
            <Field label="What is the option?" value={title} onChangeText={setTitle} placeholder="Loft by the beach" maxLength={TITLE_MAX} />
            {boxes.link ? (
              <View style={{ gap: 8 }}>
                <Field label="Link (optional)" value={link} onChangeText={setLink} placeholder="Where it can be looked at" kind="link" maxLength={LINK_MAX} />
                <LinkPreviewNote preview={preview} label={title.trim()} />
              </View>
            ) : null}
            {boxes.note ? <Field label="Note (optional)" value={note} onChangeText={setNote} placeholder="Why it is a good one" multiline maxHeight={96} maxLength={NOTE_MAX} /> : null}
            <AddBoxes link={!boxes.link} note={!boxes.note} onLink={() => setBoxes({ ...boxes, link: true })} onNote={() => setBoxes({ ...boxes, note: true })} />
          </>
        )}
        {said ? (
          <T size={14} weight="extra" color={colors.good}>
            {said}
          </T>
        ) : null}
        {/* The links whose pages gave no name, each with a way to type it in. */}
        {unread.length > 0 ? (
          <View style={{ gap: 6 }}>
            <T size={14} weight="medium">
              {unread.length === 1 ? 'We could not read this one. Tap it to type its name.' : 'We could not read these. Tap one to type its name.'}
            </T>
            {unread.map((address) => (
              <Pressable
                key={address}
                accessibilityRole="button"
                accessibilityLabel={`Type a name for ${siteName(address)}`}
                onPress={() => typeIn(address)}
                style={({ pressed }) => ({ minHeight: 44, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 14, backgroundColor: colors.background, opacity: pressed ? 0.7 : 1 })}>
                <T size={13} weight="extra" color={colors.link} lines={1}>
                  {address.replace(/^https?:\/\//i, '')}
                </T>
              </Pressable>
            ))}
          </View>
        ) : null}
        <ErrorNote message={error} />
      </ScrollView>
      {full ? (
        <Button label="Done" kind="outline" onPress={onClose} />
      ) : several ? (
        <>
          <Button label={`Add all ${pasted.links.length}`} onPress={() => void addAll()} busy={busy} />
          <Button label="Done" kind="outline" small onPress={onClose} disabled={busy} />
        </>
      ) : (
        <>
          <Button label={mode === 'paste' ? 'Add and paste another' : 'Add and type another'} onPress={() => void add(true)} disabled={!ready} busy={busy} />
          <Button label={ready ? 'Add and finish' : 'Done'} kind="outline" small onPress={() => (ready ? void add(false) : onClose())} disabled={busy} />
        </>
      )}
    </Sheet>
  );
}
