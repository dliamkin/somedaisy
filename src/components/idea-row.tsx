import { Image } from 'expo-image';
import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { isChecked } from '@/lib/checklist';
import type { Idea, Member, Reaction } from '@/lib/data';
import { inSays, inWords, rowControl, rowLine, rowSays, thumbSays, tickSays } from '@/lib/idea-view';
import type { ListLook } from '@/lib/looks';
import { cardPicture } from '@/lib/pictures';
import { useTheme } from '@/lib/theme';

import { ActionIcon, IconAction } from './action-icons';
import { CheckIcon } from './daisy';
import { ListTile } from './list-tile';
import { T } from './ui';

// The row is 72 tall: a picture 56 square with 8 above and below it. Its edge is 2 of that 8,
// see-through until the idea is done, so a done row is the same height as the rest.
const PICTURE = 56;
const EDGE = 2;
const PAD = 8 - EDGE;
/** How far apart the rows are, for the page that lists them. */
export const ROW_GAP = 8;
// "I'm in" and the tick are drawn this tall, in a tap area the height of the row.
const BUTTON = 36;

/**
 * One idea as a small row, for a person who chose small rows over big cards
 * (docs/LAYOUT-GROUP-PAGE.md, section 7): the idea's picture, or its list's square when it has
 * none, then its name, then one line with its list, who added it and how many comments it has,
 * and at the right the one thing to tap (`rowControl` in src/lib/idea-view.ts): "I'm in" with
 * its count, thumbs on a list that only keeps things, or a tick on a checklist.
 *
 * A tap anywhere else brings up the idea's whole card on a sheet (`onOpen`), which has "Eh", the
 * emoji, "Plan it", the comments and the "..." menu.
 *
 * The row and the thing at its right are buttons side by side, since a button must not hold
 * another. An idea that is done has the card's green edge, and a tick where its picture was.
 */
export function IdeaRow({
  idea,
  listName,
  look,
  members,
  reactions,
  userId,
  toDo,
  checkable,
  comments,
  onOpen,
  onReact,
  onCheck,
}: {
  idea: Idea;
  /** The list the idea is on, when it is known. */
  listName: string | null;
  look: ListLook;
  members: Member[];
  /** The reactions to this idea only. */
  reactions: Reaction[];
  userId: string;
  /** Something to go and do, which people are in or out on. Otherwise only kept on a list. */
  toDo: boolean;
  /** Whether this idea can be marked as done here: it is on a checklist. */
  checkable?: boolean;
  /** How many comments the idea has. */
  comments: number;
  /** Bring up the idea's whole card. */
  onOpen: () => void;
  onReact: (emoji: string) => void;
  /** Mark the idea as done on its list (true), or take the mark off (false). */
  onCheck: (done: boolean) => void;
}) {
  const { colors, shadow } = useTheme();
  // Remember the picture that failed, so a different one gets its own chance.
  const [broken, setBroken] = useState<string | null>(null);
  const shown = cardPicture(idea);
  const picture = shown && broken !== shown ? shown : null;

  const count = (emoji: string) => reactions.filter((r) => r.emoji === emoji).length;
  const mine = (emoji: string) => reactions.some((r) => r.emoji === emoji && r.user_id === userId);
  const ups = count('👍');
  const downs = count('👎');
  const nameOf = (uid: string | null) => (uid === userId ? 'you' : (members.find((m) => m.user_id === uid)?.name ?? 'someone'));
  const done = isChecked(idea);
  const about = { title: idea.title, listName, addedBy: nameOf(idea.added_by), done, doneBy: idea.checked_by ? nameOf(idea.checked_by) : null, comments };
  const control = rowControl({ toDo, checkable: Boolean(checkable), done, planned: Boolean(idea.planned_for) });
  // The corners of a list's square of this size (`ListTile`), so a picture and a square beside it are the same shape.
  const corner = PICTURE / 3;

  return (
    <View style={[{ flexDirection: 'row', alignItems: 'stretch', borderRadius: 20, borderWidth: EDGE, borderColor: done ? colors.done : 'transparent', backgroundColor: colors.card }, shadow]}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={rowSays(about)}
        onPress={onOpen}
        style={({ pressed }) => ({ flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, padding: PAD, paddingRight: 0, opacity: pressed ? 0.7 : 1 })}>
        {done ? (
          // Once the idea is done, a tick on green takes the picture's place, as on its card.
          <View style={{ width: PICTURE, height: PICTURE, borderRadius: corner, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint }}>
            <CheckIcon color={colors.mintText} size={26} />
          </View>
        ) : picture ? (
          <Image source={{ uri: picture }} style={{ width: PICTURE, height: PICTURE, borderRadius: corner, backgroundColor: colors.background }} contentFit="cover" onError={() => setBroken(picture)} />
        ) : (
          <ListTile icon={look.icon} color={look.color} size={PICTURE} flat />
        )}
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <T size={15} weight="extra" lines={1}>
            {idea.title}
          </T>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
            <T size={12} color={colors.textMuted} lines={1} style={{ flexShrink: 1 }}>
              {rowLine(about)}
            </T>
            {comments > 0 ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3, flexShrink: 0 }}>
                <ActionIcon name="comment" size={13} color={colors.link} />
                <T size={12} weight="extra" color={colors.link}>
                  {comments}
                </T>
              </View>
            ) : null}
          </View>
        </View>
      </Pressable>
      {control === 'thumbs' ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 2, paddingLeft: 6, paddingRight: PAD }}>
          <IconAction tip="end" icon="up" label={thumbSays('up', idea.title, ups)} text={ups ? String(ups) : null} on={mine('👍')} onPress={() => onReact('👍')} />
          <IconAction tip="end" icon="down" label={thumbSays('down', idea.title, downs)} text={downs ? String(downs) : null} on={mine('👎')} onPress={() => onReact('👎')} />
        </View>
      ) : control === 'tick' ? (
        // As tall as the row, so the tap target is taller and wider than the circle drawn in it.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tickSays(idea.title, done)}
          onPress={() => onCheck(!done)}
          style={({ pressed }) => ({ justifyContent: 'center', paddingLeft: 10, paddingRight: 4 + PAD, opacity: pressed ? 0.7 : 1 })}>
          <View style={{ width: BUTTON, height: BUTTON, borderRadius: BUTTON / 2, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: colors.done, backgroundColor: done ? colors.done : 'transparent' }}>
            {done ? <ActionIcon name="tick" size={18} color={colors.onDone} /> : null}
          </View>
        </Pressable>
      ) : (
        // As tall as the row, so the tap target is taller than the button drawn in it.
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={inSays(idea.title, ups)}
          accessibilityState={{ selected: mine('👍') }}
          // Said this way too, because the website leaves the line above out of the page.
          aria-selected={mine('👍')}
          onPress={() => onReact('👍')}
          style={({ pressed }) => ({ justifyContent: 'center', paddingLeft: 8, paddingRight: 2 + PAD, opacity: pressed ? 0.7 : 1 })}>
          {/* The same edge and fill as the vote on a card: a pale edge, and the button colour once chosen. */}
          <View style={{ height: BUTTON, borderRadius: BUTTON / 2, paddingHorizontal: 12, justifyContent: 'center', borderWidth: 2, borderColor: mine('👍') ? colors.button : colors.line, backgroundColor: mine('👍') ? colors.voteOn : colors.card }}>
            <T size={14} weight="extra" lines={1}>
              {inWords(ups)}
            </T>
          </View>
        </Pressable>
      )}
    </View>
  );
}
