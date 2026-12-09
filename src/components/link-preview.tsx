import * as Clipboard from 'expo-clipboard';
import { Image } from 'expo-image';
import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';

import { LINK_MAX, siteName, tidyLink } from '@/lib/links';
import { fetchPreview, previewState, TITLE_MAX, type LinkPreview, type Looked } from '@/lib/preview';
import { useTheme } from '@/lib/theme';

import { PreviewPicture } from './preview-picture';
import { Button, Card, Field, T } from './ui';

// How long the typing has to pause before the picture is looked up, so a link is not looked up
// once for every letter.
const WAIT = 800;

/**
 * The picture for the link being typed into a form, looked up once the typing pauses.
 * `known` is a link whose picture is already saved (the idea being edited), which needs no lookup.
 */
export function useLinkPreview(typed: string, known?: Looked | null): LinkPreview {
  const tidy = tidyLink(typed);
  const link = tidy.ok ? tidy.link : null;
  const [looked, setLooked] = useState<Looked | null>(null);
  const settled = known && known.picture && known.link === link ? known : looked;
  const waiting = link !== null && settled?.link !== link;

  useEffect(() => {
    if (!link || !waiting) return;
    let alive = true;
    const timer = setTimeout(() => {
      void fetchPreview(link).then(({ picture, title, at }) => {
        // An answer for a link that has since been changed is dropped.
        if (alive) setLooked({ link, picture, title, at });
      });
    }, WAIT);
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [link, waiting]);

  return previewState(link, settled);
}

/** Under a form's link box: the picture the idea will get, or a line saying there is none. */
export function LinkPreviewNote({ preview, label }: { preview: LinkPreview; label: string }) {
  const { colors } = useTheme();
  // The picture's address was found but the picture itself would not load.
  const [broken, setBroken] = useState<string | null>(null);
  if (preview.state === 'none') return null;
  if (preview.state === 'looking') {
    return (
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <ActivityIndicator size="small" color={colors.button} />
        <T size={14} color={colors.textMuted}>
          Looking for a picture...
        </T>
      </View>
    );
  }
  if (preview.state === 'found' && broken !== preview.picture) {
    return (
      <View style={{ gap: 6 }}>
        <PreviewPicture uri={preview.picture} label={label || 'this idea'} onBroken={() => setBroken(preview.picture)} />
        <T size={14} color={colors.textMuted}>
          This picture will show on the idea.
        </T>
      </View>
    );
  }
  return (
    <T size={14} color={colors.textMuted}>
      No picture found for this link. The idea will show its list&apos;s icon, and the link still works.
    </T>
  );
}

/**
 * The box a link is pasted into, on a form that starts from one, with a "Paste" button beside it
 * that fills it in from what was last copied. What the button could not do is said under the box.
 * `max` is the most letters the box takes: one link's worth, unless the form reads several.
 */
export function PasteLinkBox({ label, value, onChange, placeholder, max = LINK_MAX }: { label: string; value: string; onChange: (link: string) => void; placeholder?: string; max?: number }) {
  const { colors } = useTheme();
  const [note, setNote] = useState<string | null>(null);

  const paste = async () => {
    try {
      const copied = (await Clipboard.getStringAsync()).trim();
      if (copied) {
        onChange(copied.slice(0, max));
        setNote(null);
      } else {
        setNote('There is nothing to paste yet. Copy a link first, or type it in the box.');
      }
    } catch {
      setNote('Could not read what you copied. Paste it into the box yourself.');
    }
  };

  return (
    <View style={{ gap: 6 }}>
      <Field
        label={label}
        value={value}
        onChangeText={(v) => {
          onChange(v);
          setNote(null);
        }}
        placeholder={placeholder}
        kind="link"
        maxLength={max}
        after={<Button label="Paste" kind="outline" small onPress={() => void paste()} style={{ height: 52, borderRadius: 26, paddingHorizontal: 16 }} />}
      />
      {note ? (
        <T size={14} color={colors.textMuted}>
          {note}
        </T>
      ) : null}
    </View>
  );
}

/**
 * What a pasted link's page gave, on a form that starts from a link: a line while the page is
 * being read, then "Found this" with the page's picture, title and site, over a box for the name,
 * which the person can change. A page that gave nothing says so, and the name is theirs to type.
 * `what` is the thing being named: "Idea" or "Option".
 */
export function FoundThis({ preview, name, onName, what = 'Idea' }: { preview: LinkPreview; name: string; onName: (name: string) => void; what?: string }) {
  const { colors, dark } = useTheme();
  // The picture found for the link would not load.
  const [broken, setBroken] = useState<string | null>(null);

  if (preview.state === 'none') return null;
  if (preview.state === 'looking') {
    return (
      <View accessibilityLiveRegion="polite" style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <ActivityIndicator size="small" color={colors.button} />
        <T size={14} color={colors.textMuted}>
          Reading the page...
        </T>
      </View>
    );
  }

  const picture = preview.state === 'found' && preview.picture !== broken ? preview.picture : null;
  // Nothing at all came back for the link: no picture and no name.
  const unread = preview.state === 'missing' && !preview.title;
  const lower = what.toLowerCase();
  return (
    <Card>
      {unread ? (
        <T size={14} color={colors.textMuted}>
          {`We couldn't read that page. You can still name the ${lower} yourself.`}
        </T>
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {picture ? (
            <Image
              source={{ uri: picture }}
              style={{ width: 96, height: 72, borderRadius: 12, backgroundColor: colors.background, borderWidth: dark ? 1 : 0, borderColor: colors.line }}
              contentFit="cover"
              accessibilityLabel="The picture from the page"
              onError={() => setBroken(picture)}
            />
          ) : null}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T size={12} color={colors.textMuted}>
              Found this
            </T>
            <T size={16} weight="extra" lines={3}>
              {preview.title ?? siteName(preview.link)}
            </T>
            {preview.title ? (
              <T size={12} color={colors.textMuted} lines={1}>
                {siteName(preview.link)}
              </T>
            ) : null}
          </View>
        </View>
      )}
      <Field label={unread ? `${what} name` : `${what} name (edit if you like)`} value={name} onChangeText={onName} maxLength={TITLE_MAX} />
    </Card>
  );
}
