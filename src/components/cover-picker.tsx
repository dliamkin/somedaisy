import { useState } from 'react';
import { useWindowDimensions, View } from 'react-native';

import { COVER_SHAPE, nextVersion, uploadedPhoto } from '@/lib/cover-photos';
import type { Cover as CoverData } from '@/lib/covers';
import { searchedCover, searchedPhoto, type FoundPhoto } from '@/lib/photo-search';
import type { CropRect, CropView } from '@/lib/picture-crop';
import { cropCover, pickPhoto, type ChosenPicture, type PickedPhoto } from '@/lib/picture-files';
import { useTheme } from '@/lib/theme';

import { COVER } from './cover';
import { CoverColors } from './cover-colors';
import { PhotoSearch } from './photo-search';
import { PictureCrop } from './picture-crop';
import { Button, Segmented, T } from './ui';

/** The two halves of the picker. */
export type CoverHalf = 'colors' | 'photo';

const HALVES: { key: CoverHalf; label: string }[] = [
  { key: 'colors', label: 'Colors' },
  { key: 'photo', label: 'Photo' },
];

/** A photo chosen in the picker and cut to shape, not yet sent, with the version the cover that shows it carries. */
export type FreshPhoto = { picture: ChosenPicture; version: number };

/**
 * What a group's cover is made of, to choose from: colours, or a photo. It is the part of the
 * cover picker under the preview, and the form that makes a group has the same one, so a cover
 * can be anything from the start.
 *
 * It keeps none of what is chosen: `cover` is the cover as it stands and every choice is handed
 * back through `onChange`, for the page to show in its preview and save when asked. A photo of
 * the group's own is chosen here and then the part of it to keep, on the same screen a picture
 * for an idea uses: a cover is a wide shape and a photo rarely is. That part is made small and
 * handed to `onFresh`. It is the page that sends it, when the cover is saved. Until then "Adjust
 * this photo" goes back to the same photo for a different part. A photo found by search is never
 * copied or cut: the cover keeps its web address and who took it, and `onFound` says which it was.
 */
export function CoverPicker({
  cover,
  onChange,
  path,
  half = 'colors',
  own = true,
  kept,
  pending,
  busy,
  onFresh,
  onFound,
  onChoosing,
  onError,
}: {
  cover: CoverData;
  onChange: (cover: CoverData) => void;
  /** Where the group's uploaded photo is kept, which the cover then points at (`coverPath`). */
  path: string;
  /** The half on show to begin with. */
  half?: CoverHalf;
  /** Whether the three colours of the group's own are offered (see `CoverColors`). */
  own?: boolean;
  /** True when the group already has a photo saved, which choosing a colour would remove. */
  kept?: boolean;
  /** True while the cover on show is a photo chosen here and not yet sent. */
  pending: boolean;
  /** True while the page is saving. */
  busy?: boolean;
  onFresh: (fresh: FreshPhoto) => void;
  onFound: (photo: FoundPhoto) => void;
  /** Told true while the phone's own photo chooser is open, so the page can hold its save button. */
  onChoosing?: (choosing: boolean) => void;
  /** Why a photo could not be used, or null to clear what was said before. */
  onError: (message: string | null) => void;
}) {
  const { colors } = useTheme();
  const window = useWindowDimensions();
  const [onShow, setOnShow] = useState<CoverHalf>(half);
  // The photo whose part is being chosen: the frame is open while `open` is true. The photo and
  // where it was left are kept afterwards, so "Adjust this photo" can go back to the same photo.
  const [source, setSource] = useState<{ photo: PickedPhoto; view: CropView | null; open: boolean } | null>(null);
  const [cutting, setCutting] = useState(false);
  const [choosing, setChoosing] = useState(false);

  const say = (on: boolean) => {
    setChoosing(on);
    onChoosing?.(on);
  };

  const pick = async () => {
    if (choosing || busy) return;
    say(true);
    onError(null);
    try {
      // Nothing is the cover yet: the person still says which part of the photo to keep.
      const picked = await pickPhoto();
      if (picked) setSource({ photo: picked, view: null, open: true });
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not open that photo. Try another one.');
    } finally {
      say(false);
    }
  };

  // The part inside the frame is cut out and made small. Only then is it the cover on show.
  const use = async (part: CropRect, view: CropView, down?: number) => {
    if (!source || cutting) return;
    setCutting(true);
    onError(null);
    try {
      const picture = await cropCover(source.photo, part);
      const version = nextVersion();
      onFresh({ picture, version });
      // The colour under the photo stays whatever the cover had: it shows while the photo loads.
      // `down` is where the strip Home shows sits in the part kept, when that is not its middle.
      onChange({ kind: 'photo', background: cover.background, pattern: cover.pattern, photo: { source: 'upload', path, version, down } });
      setSource({ photo: source.photo, view, open: false });
    } catch (e) {
      setSource({ ...source, open: false });
      onError(e instanceof Error && e.message ? e.message : 'Could not use that photo. Try another one.');
    } finally {
      setCutting(false);
    }
  };

  // Only a photo chosen on this visit can be adjusted, and only while it is the cover on show: the photo it was cut from is still at hand.
  const canAdjust = pending && source !== null;
  // A card on Home is as wide as the frame for choosing, and shows a strip across the photo's middle.
  const onHome = (Math.min(window.width, 480) - 32) / COVER.card.height;

  return (
    <>
      <Segmented label="What the cover is made of" options={HALVES} value={onShow} onChange={setOnShow} />
      {onShow === 'colors' ? (
        <>
          {cover.kind === 'photo' ? (
            <T size={14} color={colors.textMuted}>
              Pick a colour to use it in place of the photo.{kept ? ' The photo is removed when you save.' : ''}
            </T>
          ) : null}
          <CoverColors value={cover} onChange={onChange} own={own} />
        </>
      ) : (
        <View style={{ gap: 12 }}>
          <View style={{ gap: 10 }}>
            {canAdjust ? <Button label="Adjust this photo" kind="outline" onPress={() => source && setSource({ ...source, open: true })} disabled={busy || choosing} /> : null}
            <Button label={uploadedPhoto(cover) ? 'Upload a different photo' : 'Upload a photo'} kind="outline" onPress={() => void pick()} busy={choosing} disabled={busy} />
            <T size={13} color={colors.textMuted} style={{ lineHeight: 18 }}>
              One photo per group. You choose the part of it to show, we shrink it before saving, and a new one replaces the old one.
            </T>
            <T size={13} color={colors.textMuted} style={{ lineHeight: 18 }}>
              Only people in the group can see it.
            </T>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <View style={{ flex: 1, height: 2, backgroundColor: colors.line }} />
            <T size={13} color={colors.textMuted}>
              or
            </T>
            <View style={{ flex: 1, height: 2, backgroundColor: colors.line }} />
          </View>
          <PhotoSearch
            chosen={searchedPhoto(cover)?.url ?? null}
            disabled={busy || choosing}
            onPick={(photo) => {
              onError(null);
              onFound(photo);
              onChange(searchedCover(cover, photo));
            }}
          />
        </View>
      )}
      {source?.open ? (
        <PictureCrop
          photo={source.photo}
          start={source.view}
          busy={cutting}
          shape={COVER_SHAPE}
          shows="the top of the group's page shows"
          strip={{ shape: onHome, shows: "the group's card on Home shows" }}
          onUse={(part, view, down) => void use(part, view, down)}
          onCancel={() => setSource({ ...source, open: false })}
        />
      ) : null}
    </>
  );
}
