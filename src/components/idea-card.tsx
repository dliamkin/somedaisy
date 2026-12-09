import { Image } from 'expo-image';
import { useState, type ReactNode } from 'react';
import { Platform, Pressable, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { doneWords, isChecked } from '@/lib/checklist';
import type { Comment } from '@/lib/comments';
import type { Idea, Member, Reaction } from '@/lib/data';
import { answeredLine, type AskSummary } from '@/lib/free-days';
import { siteName } from '@/lib/links';
import type { ListLook } from '@/lib/looks';
import { PICTURE_SHAPE } from '@/lib/picture-crop';
import { cardCredit, cardPicture } from '@/lib/pictures';
import { placeOf } from '@/lib/places';
import { finishable, planPill, shortSpan } from '@/lib/plans';
import { somedayLabel } from '@/lib/someday';
import { MORE_REACTIONS, useTheme } from '@/lib/theme';

import { ActionIcon, IconAction } from './action-icons';
import { DateTile, DoneButtons, DoneNote, FinishChip } from './coming-up';
import { PhotoCredit } from './cover-credit';
import { CheckIcon } from './daisy';
import { Emoji } from './emoji';
import { FlowerField } from './flower-outlines';
import { ListBadge, ListBanner, ListIcon, ListTile } from './list-tile';
import { PlaceLine } from './place-card';
import { GroupPickLabel } from './poll-bits';
import { Avatar, Button, Card, Chip, T } from './ui';

// The card's corners.
const RADIUS = 26;
// The space between the side of a card and what is on it.
const SIDE = 14;
// How wide the outline round a plan's card is, under "Coming up".
const OUTLINE = 2;
// What takes up whatever room is left over in the box it is in.
const FILL = { flexGrow: 1 } as const;
// How tall the line that says when a plan is. Words that do not fit on it are cut off under it.
const WHEN_LINE = 18;

/** The buttons of a card that the practice round can put its mark round (see `ring`). */
export type CardButton = 'in' | 'plan' | 'finish';

/**
 * One idea on a group's page.
 *
 * An idea with a picture (its own, or the one from the page it links to) gets a picture card: the
 * picture across the top with the name over it, and its list's badge at the top left, in the
 * list's own colour. An idea without one, or whose picture will not load, gets a compact card:
 * its list's icon, then the name. Both end the same way: the votes and
 * "Plan it", then a row that opens the comments and shows the latest one.
 *
 * Tapping anywhere on a card that is not a button of its own opens the idea's page, with its
 * details and its comments: the name, the note, the space round the buttons. A picture that
 * leads to a link still opens the link.
 *
 * A picture that is a photo found by search has who took it under it, as Unsplash asks.
 *
 * Sharing and editing are behind the "..." button, to leave room for that comment row.
 *
 * While the group is finding a day for the idea (`ask`), a line under the votes says how many
 * people have marked their days, with the way to the calendar where they do.
 *
 * On a checklist (`checkable`) the button beside the votes is "Mark as done". An idea that is
 * marked has a green edge, a tick where its list's icon was, who marked it in place of who added
 * it, and "Undo" where the button was. It keeps all of that on any list, so a mark made before a
 * list changed its kind can still be seen and taken off.
 *
 * An idea with a date is shown once, under "Coming up" at the top of the page, and there this same
 * card is drawn with `comingUp`. Three things mark it: an outline in the button colour round the
 * whole card, the faint flowers behind everything below the picture, and the date. The day is in
 * a box at the foot of the picture, beside the name. "Did it early" is where "Plan it" was, and a
 * line under the votes says when it is and how long there is to go, with "Change date" at its
 * right. A plan without a picture has its list's colour and icon where the picture would be, the
 * same shape, so every plan's card is built the same way. In the row of several plans the cards
 * are all as tall as the tallest: the room left over goes above the votes, so the votes, the date
 * and the comments line up along the foot of every card.
 */
export function IdeaCard({
  idea,
  listName,
  look,
  members,
  reactions,
  userId,
  now,
  toDo,
  canDate,
  checkable,
  comingUp,
  allIn,
  comments,
  latest,
  pickerOpen,
  confirming,
  ask,
  onWhen,
  board,
  onBoard,
  onCheck,
  onReact,
  onPickEmoji,
  onPlan,
  onComments,
  onAddComment,
  onMore,
  onOpenLink,
  onAskDone,
  onDone,
  onNotYet,
  onMap,
  groupPick,
  onGroupPick,
  ring,
}: {
  idea: Idea;
  /** The list the idea is on, when it is known. */
  listName: string | null;
  look: ListLook;
  members: Member[];
  /** The reactions to this idea only. */
  reactions: Reaction[];
  userId: string;
  now: Date;
  /** Something to go and do, which people are in or out on and can plan. Otherwise only kept on a list. */
  toDo: boolean;
  /** Whether ideas on this list can be given a date. */
  canDate: boolean;
  /** Whether this idea can be marked as done here: it is on a checklist. One that is already marked can always be unmarked. */
  checkable?: boolean;
  /** Drawn as a plan under "Coming up" (see above). Only an idea with a date is. */
  comingUp?: boolean;
  /** Mark the idea as done on its list (true), or take the mark off (false). */
  onCheck?: (done: boolean) => void;
  /** Every member has said yes. */
  allIn: boolean;
  /** How many comments the idea has, and the newest of them. */
  comments: number;
  latest: Comment | null;
  /** Whether the grid of emoji to react with is open on this card. */
  pickerOpen: boolean;
  /** True once "We did it!" or "Did it early" has been tapped on this card, while the app asks to be sure. */
  confirming: boolean;
  /** How far the group has got with finding a day for this idea, when it is. */
  ask?: AskSummary | null;
  /** Open the calendar where everyone marks the days they are free. */
  onWhen?: () => void;
  /**
   * The idea's daily board, when it has one (see `src/lib/board.ts`): where it stands in a line,
   * whether the person looking still has today's entry to add, and who has been named the winner.
   */
  board?: { line: string; todo: boolean; winner: string | null } | null;
  /** Open that board. */
  onBoard?: () => void;
  onReact: (emoji: string) => void;
  onPickEmoji: () => void;
  onPlan: () => void;
  onComments: () => void;
  /** "Add a comment", on an idea that has none: opens the idea's page ready to type one. */
  onAddComment: () => void;
  onMore: () => void;
  onOpenLink: () => void;
  onAskDone: () => void;
  onDone: () => void;
  onNotYet: () => void;
  /** Open the group's map on this idea. Only for an idea that has a place. */
  onMap?: () => void;
  /** The idea won a poll: it has the "Group pick" label, and its by-line says so. */
  groupPick?: boolean;
  /** Open the poll it won, from the label. Absent when that poll has since been deleted. */
  onGroupPick?: () => void;
  /**
   * For the practice round only (src/components/tour.tsx), which draws this very card and marks
   * the one button to tap: it is handed "I'm in", "Plan it" or the button that finishes a plan,
   * and gives back that button with its mark round it. A group's page never passes it.
   */
  ring?: (button: CardButton, drawn: ReactNode) => ReactNode;
}) {
  const { colors } = useTheme();
  const marked = (button: CardButton, drawn: ReactNode) => (ring ? ring(button, drawn) : drawn);
  // Remember the picture that failed, so a different one gets its own chance.
  const [broken, setBroken] = useState<string | null>(null);
  const shown = cardPicture(idea);
  const picture = shown && broken !== shown ? shown : null;
  // Who to credit, when the picture on show is a photo found by search.
  const credit = picture ? cardCredit(idea) : null;
  // Where the idea is, when it has a place.
  const place = placeOf(idea.place);

  const count = (emoji: string) => reactions.filter((r) => r.emoji === emoji).length;
  const mine = (emoji: string) => reactions.some((r) => r.emoji === emoji && r.user_id === userId);
  const ups = count('👍');
  const downs = count('👎');
  // Every other emoji someone has used on this idea, in the order they were first used.
  const extras = [...new Set(reactions.map((r) => r.emoji))].filter((e) => e !== '👍' && e !== '👎');
  const waiting = members.filter((m) => !reactions.some((r) => r.user_id === m.user_id && (r.emoji === '👍' || r.emoji === '👎')));
  const nameOf = (uid: string | null) => (uid === userId ? 'you' : (members.find((m) => m.user_id === uid)?.name ?? 'someone'));
  // Marked as done on its list. Then who did that, and when, is said in place of who added it.
  const done = isChecked(idea);
  // The clock stops once the idea has a date, or is done.
  const clock = idea.planned_for || done ? null : somedayLabel(idea.created_at, now);
  const about = idea.checked_at
    ? doneWords(idea.checked_at, idea.checked_by ? nameOf(idea.checked_by) : null, now)
    : // The winner of a poll says how it got here, where another idea says how long it has waited.
      `Added by ${nameOf(idea.added_by)}${groupPick ? ' · Picked in a poll' : clock ? ` · ${clock}` : ''}`;
  const pickLabel = groupPick ? <GroupPickLabel onPress={onGroupPick} /> : null;
  const agreed = allIn && toDo ? (members.length === 2 ? 'Both in' : "Everyone's in") : null;
  const planned = idea.planned_for ? shortSpan(idea.planned_for, idea.planned_until, now) : null;
  // The plan this card is drawn as, under "Coming up": its day, and how long there is to go.
  const plan = comingUp && idea.planned_for ? { day: new Date(idea.planned_for), pill: planPill(idea.planned_for, idea.planned_until, now), started: finishable(idea.planned_for, idea.planned_until, now) } : null;
  const commenter = latest ? members.find((m) => m.user_id === latest.user_id) : null;

  const more = (onPicture: boolean) => (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`More for ${idea.title}: share, edit`}
      onPress={onMore}
      hitSlop={6}
      style={({ pressed }) => [
        { alignItems: 'center', justifyContent: 'center', opacity: pressed ? 0.7 : 1 },
        onPicture
          ? { position: 'absolute', right: 10, top: 10, width: 36, height: 36, borderRadius: 18, backgroundColor: colors.white, boxShadow: `0 4px 10px ${colors.shadow}` }
          : { width: 40, height: 40, borderRadius: 20 },
      ]}>
      <ActionIcon name="more" size={onPicture ? 20 : 22} color={onPicture ? colors.ink : colors.textMuted} />
    </Pressable>
  );

  // The date button: the main thing to do with an idea, so it alone has its name on show. A date
  // already set always shows, and can be changed or taken off, even on a list that no longer has dates.
  // It is not beside the votes: there it was pushed onto a line of its own as soon as the votes
  // took more than half the card, with the button that finishes the plan on another line under it.
  // The two share one row, under the votes: when it is, at the left, and finishing it at the right.
  const planDate = planned ? <IconAction tip="start" icon="date" strong label={`Planned for ${planned}. Change date`} text={planned} onPress={onPlan} /> : null;
  const planIt = !planned && canDate ? marked('plan', <Button label="Plan it" small onPress={onPlan} style={{ height: 40, paddingHorizontal: 16 }} />) : null;
  // On a checklist the same place has "Mark as done", and "Undo" once it is. An idea with a date is
  // finished with "We did it!" further down instead, so it is not offered a second way.
  const tickIt = !onCheck ? null : done ? (
    <TickButton done title={idea.title} onPress={() => onCheck(false)} />
  ) : checkable && !planned ? (
    <TickButton title={idea.title} onPress={() => onCheck(true)} />
  ) : null;
  // The green edge is drawn inside the card's own, so what is cut to the card's corners turns a little tighter.
  const edge = done ? 2 : 0;
  // What is across the top of the card: the idea's picture, or on a plan without one its list's colour.
  const headed = Boolean(picture) || Boolean(plan);
  // A plan's card has room of its own above and below each of these, so they bring less.
  const extra = plan ? { paddingTop: 10, paddingBottom: 0 } : null;
  const names = (
    <>
      <T size={20} weight="black" color={colors.white} lines={3} style={{ lineHeight: 23, letterSpacing: -0.3 }}>
        {idea.title}
      </T>
      <T size={13} color={colors.white} lines={1} style={{ opacity: 0.95 }}>
        {about}
      </T>
    </>
  );

  return (
    // The whole card can be tapped. It is left out of what a keyboard and a screen reader step
    // through, since the row at its foot is the button that says where a tap leads, and a button
    // must not hold other buttons.
    // A plan's card fills whatever height it is given: in the row of plans, that of the tallest card.
    <Pressable accessible={false} focusable={false} tabIndex={-1} onPress={onComments} style={[Platform.OS === 'web' ? ({ cursor: 'pointer' } as object) : null, plan ? FILL : null]}>
    <Card style={[{ padding: 0, gap: 0, borderRadius: RADIUS }, done ? { borderWidth: edge, borderColor: colors.done } : null, plan ? FILL : null]}>
      {/* A plan's outline goes round the outside of the card, so the card keeps its size and nothing on it moves. */}
      {plan ? <View pointerEvents="none" style={{ position: 'absolute', top: -OUTLINE, left: -OUTLINE, right: -OUTLINE, bottom: -OUTLINE, borderRadius: RADIUS + OUTLINE, borderWidth: OUTLINE, borderColor: colors.button }} /> : null}
      {headed ? (
        // Only the picture is cut to the card's top corners. The rest of the card is left open, so the
        // words that appear over an icon on a computer are not cut off at its edge.
        // The picture is always the same shape, twice as wide as tall, whatever the width of the screen: it is the
        // shape someone adding a photo of their own chose a part of it for (src/components/picture-crop.tsx).
        <View style={{ aspectRatio: PICTURE_SHAPE, borderTopLeftRadius: RADIUS - edge, borderTopRightRadius: RADIUS - edge, overflow: 'hidden', backgroundColor: colors.background }}>
          <Pressable
            accessibilityRole={idea.link && picture ? 'link' : 'image'}
            accessibilityLabel={idea.link && picture ? `${idea.title}. ${about}. Open the link` : `${idea.title}. ${about}`}
            // A picture that came with a link opens the link. Any other opens the idea, like the rest of the card,
            // and so does the colour that stands in for a picture: the link then has a line of its own lower down.
            onPress={idea.link && picture ? onOpenLink : onComments}
            style={{ flex: 1 }}>
            {picture ? (
              <Image source={{ uri: picture }} style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }} contentFit="cover" onError={() => setBroken(picture)} />
            ) : (
              <ListBanner icon={look.icon} color={look.color} />
            )}
            {/* The name is in white over the foot of the picture, which is darkened behind it. The same in both modes. */}
            {plan ? (
              // A plan has its day in a box at the foot of the picture, and the name beside that. The name
              // can then run to three lines up the picture, so the whole picture is darkened, more so lower down.
              <>
                <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
                  <Defs>
                    <LinearGradient id="idea-fade-plan" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={colors.ink} stopOpacity={0.05} />
                      <Stop offset="0.58" stopColor={colors.ink} stopOpacity={0.8} />
                      <Stop offset="1" stopColor={colors.ink} stopOpacity={0.92} />
                    </LinearGradient>
                  </Defs>
                  <Rect width={1} height={1} fill="url(#idea-fade-plan)" />
                </Svg>
                <View style={{ position: 'absolute', left: 12, right: SIDE, bottom: 12, flexDirection: 'row', alignItems: 'flex-end', gap: 11 }}>
                  <DateTile when={plan.day} />
                  <View style={{ flex: 1, minWidth: 0 }}>{names}</View>
                </View>
              </>
            ) : (
              <View style={{ position: 'absolute', left: 0, right: 0, bottom: 0, paddingTop: 34, paddingHorizontal: SIDE, paddingBottom: 12 }}>
                <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 1 1" preserveAspectRatio="none" style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0 }}>
                  <Defs>
                    <LinearGradient id="idea-fade" x1="0" y1="0" x2="0" y2="1">
                      <Stop offset="0" stopColor={colors.ink} stopOpacity={0} />
                      <Stop offset="1" stopColor={colors.ink} stopOpacity={0.82} />
                    </LinearGradient>
                  </Defs>
                  <Rect width={1} height={1} fill="url(#idea-fade)" />
                </Svg>
                {names}
              </View>
            )}
          </Pressable>
          {/* The labels sit over the picture, beside it and not inside it, since a button must not hold another:
              "Group pick" is one, and opens the poll the idea won. A tap on any other label goes through to the picture. */}
          <View pointerEvents="box-none" style={{ position: 'absolute', left: 12, top: 12, right: 56, flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
            {listName ? (
              <View pointerEvents="none" style={{ maxWidth: '100%' }}>
                <ListBadge name={listName} icon={look.icon} color={look.color} />
              </View>
            ) : null}
            {pickLabel}
            <View pointerEvents="none" style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
              {done ? <Tag label="Done" background={colors.mint} ink={colors.mintText} tick /> : null}
              {planned && !plan ? <Tag label={planned} background={colors.button} ink={colors.onButton} /> : null}
              {agreed ? <Tag label={agreed} background={colors.mint} ink={colors.mintText} /> : null}
            </View>
          </View>
          {more(true)}
        </View>
      ) : null}

      {/* Everything under the picture, or the whole of a card without one. */}
      <View style={plan ? FILL : null}>
      {/* Behind all of it on a plan's card, the faint flowers. They are cut to the card's corners in a box
          of their own, so nothing else is: the words that appear over an icon on a computer still show past the edge. */}
      {plan ? (
        <View
          pointerEvents="none"
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            overflow: 'hidden',
            borderTopLeftRadius: headed ? 0 : RADIUS - edge,
            borderTopRightRadius: headed ? 0 : RADIUS - edge,
            borderBottomLeftRadius: RADIUS - edge,
            borderBottomRightRadius: RADIUS - edge,
          }}>
          <FlowerField shift={21} />
        </View>
      ) : null}

      {headed ? null : (
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingTop: 14, paddingLeft: SIDE, paddingRight: 10, paddingBottom: 2 }}>
          {/* An idea with no picture still gets one, so no card is bare: its list's icon on the list's colour.
              Once the idea is done, a tick on green takes that place. */}
          {done ? (
            <View
              accessibilityElementsHidden
              importantForAccessibility="no-hide-descendants"
              style={{ width: 48, height: 48, borderRadius: 16, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.mint }}>
              <CheckIcon color={colors.mintText} size={24} />
            </View>
          ) : (
            <ListTile icon={look.icon} color={look.color} />
          )}
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T size={17} weight="extra" style={{ lineHeight: 21 }}>
              {idea.title}
            </T>
            <T size={13} color={colors.textMuted}>
              {listName ? `${listName} · ` : ''}
              {about}
            </T>
            {agreed || pickLabel ? (
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 6, paddingTop: 4 }}>
                {pickLabel}
                {agreed ? <Tag label={agreed} background={colors.mint} ink={colors.mintText} /> : null}
              </View>
            ) : null}
          </View>
          {more(false)}
        </View>
      )}

      {credit ? <PhotoCredit photo={credit} size={11} lines={1} style={{ paddingHorizontal: SIDE, paddingTop: 6 }} /> : null}

      {idea.note || (idea.link && !picture) ? (
        <View style={{ paddingHorizontal: SIDE, paddingTop: 10, gap: 6 }}>
          {idea.note ? (
            <T size={14} weight="medium">
              {idea.note}
            </T>
          ) : null}
          {/* On a picture card, tapping the picture opens the link. Without a picture, the link needs somewhere to be tapped. */}
          {idea.link && !picture ? (
            <Pressable accessibilityRole="link" accessibilityLabel={`Open the link for ${idea.title}`} onPress={onOpenLink} hitSlop={8} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <ActionIcon name="link" size={16} />
              <T size={14} color={colors.link} lines={1} style={{ flexShrink: 1, textDecorationLine: 'underline' }}>
                {siteName(idea.link)}
              </T>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      {/* In the row of plans a card may be taller than it needs. The room left over goes here, so what follows sits at the foot of the card. */}
      {plan ? <View style={FILL} /> : null}

      {/* Where it is, in one line just above the votes. */}
      {place ? (
        <View style={{ paddingHorizontal: SIDE, paddingTop: 10 }}>
          <PlaceLine place={place} title={idea.title} onMap={onMap} />
        </View>
      ) : null}

      {/* The votes, and at the right "Plan it" until the idea has a date, or on a checklist "Mark as done". A plan under
          "Coming up" has the button that finishes it there. A list that is only for keeping things has thumbs in place of "I'm in" and "Eh". */}
      <View style={[{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: toDo ? 6 : 2, paddingHorizontal: 12, paddingVertical: 10 }, plan ? { paddingBottom: 0 } : null]}>
        {toDo ? (
          <>
            {marked('in', <Chip soft small label={ups ? `I'm in · ${ups}` : "I'm in"} accessibilityLabel={`I'm in, ${ups}`} selected={mine('👍')} onPress={() => onReact('👍')} />)}
            <Chip soft small label={downs ? `Eh · ${downs}` : 'Eh'} accessibilityLabel={`Eh, ${downs}`} selected={mine('👎')} onPress={() => onReact('👎')} />
            {extras.map((e) => (
              <Chip soft small key={e} before={<Emoji char={e} size={18} />} label={String(count(e))} accessibilityLabel={`${e}, ${count(e)}`} selected={mine(e)} onPress={() => onReact(e)} />
            ))}
            <Chip soft small label="+ emoji" accessibilityLabel="Add a reaction" onPress={onPickEmoji} />
          </>
        ) : (
          <>
            <IconAction tip="start" icon="up" label={ups === 0 ? 'Thumbs up' : ups === 1 ? 'Thumbs up, 1 person' : `Thumbs up, ${ups} people`} text={ups ? String(ups) : null} on={mine('👍')} onPress={() => onReact('👍')} />
            <IconAction tip="start" icon="down" label={downs === 0 ? 'Thumbs down' : downs === 1 ? 'Thumbs down, 1 person' : `Thumbs down, ${downs} people`} text={downs ? String(downs) : null} on={mine('👎')} onPress={() => onReact('👎')} />
            {extras.map((e) => (
              <IconAction
                key={e}
                noTip
                icon="emoji"
                picture={<Emoji char={e} size={22} />}
                label={count(e) === 1 ? `${e}, 1 person` : `${e}, ${count(e)} people`}
                text={String(count(e))}
                on={mine(e)}
                onPress={() => onReact(e)}
              />
            ))}
            <IconAction tip="start" icon="emoji" label="Add a reaction" onPress={onPickEmoji} />
          </>
        )}
        {plan || planIt || tickIt ? (
          <View style={{ marginLeft: 'auto', flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {tickIt}
            {plan ? marked('finish', <FinishChip started={plan.started} confirming={confirming} onAskDone={onAskDone} onDone={onDone} />) : planIt}
          </View>
        ) : null}
      </View>

      {pickerOpen ? (
        <View style={[{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, paddingHorizontal: 12, paddingBottom: 10 }, extra]}>
          {MORE_REACTIONS.map((e) => (
            <Pressable
              key={e}
              accessibilityRole="button"
              accessibilityLabel={`React with ${e}`}
              accessibilityState={{ selected: mine(e) }}
              onPress={() => onReact(e)}
              style={{
                width: 44,
                height: 44,
                borderRadius: 22,
                alignItems: 'center',
                justifyContent: 'center',
                borderWidth: 2,
                borderColor: mine(e) ? colors.button : 'transparent',
                backgroundColor: mine(e) ? colors.voteOn : colors.background,
              }}>
              <Emoji char={e} size={26} />
            </Pressable>
          ))}
        </View>
      ) : null}

      {/* The group is finding a day for this idea. Whoever has not marked their days yet gets the filled
          button, since they are the ones being waited for. */}
      {ask && onWhen ? (
        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: SIDE, paddingBottom: 10 }, extra]}>
          <ListIcon name="calendar" size={20} color={colors.link} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={14} weight="extra" lines={1}>
              Finding a day
            </T>
            <T size={13} color={colors.textMuted} lines={1}>
              {answeredLine(ask.answered, ask.of)}
            </T>
          </View>
          {ask.mine ? (
            <Chip soft small label="See the days" accessibilityLabel={`See the days people are free for ${idea.title}`} onPress={onWhen} />
          ) : (
            <Button label="Add your days" small onPress={onWhen} style={{ height: 40, paddingHorizontal: 16 }} />
          )}
        </View>
      ) : null}

      {/* A plan that lasts several days and asks for something each day: where its board stands, and
          the way to it. Whoever has not added today's yet gets the filled button. */}
      {board && onBoard ? (
        <View style={[{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: SIDE, paddingBottom: 10 }, extra]}>
          <ListIcon name="trophy" size={20} color={colors.link} />
          <View style={{ flex: 1, minWidth: 0 }}>
            <T size={14} weight="extra" lines={1}>
              {board.winner ? `Winner: ${board.winner}` : 'Daily challenge'}
            </T>
            <T size={13} color={colors.textMuted} lines={2}>
              {board.line}
            </T>
          </View>
          {board.todo ? (
            <Button label="Add today's" small onPress={onBoard} style={{ height: 40, paddingHorizontal: 16 }} />
          ) : (
            <Chip soft small label="Scoreboard" accessibilityLabel={`See the scoreboard for ${idea.title}`} onPress={onBoard} />
          )}
        </View>
      ) : null}

      {/* Under "Coming up": when the plan is and how long there is to go, and the way to change its date. Where
          the two will not fit on one line, how long there is to go is left out: it drops to a second line, which is cut off. */}
      {plan ? (
        <>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7, minHeight: 44, marginTop: 2, paddingLeft: SIDE, paddingRight: 12 }}>
            <ListIcon name="calendar" size={18} color={colors.accentText} />
            <View style={{ flex: 1, minWidth: 0, height: WHEN_LINE, flexDirection: 'row', flexWrap: 'wrap', overflow: 'hidden' }}>
              <T size={13} weight="extra" color={colors.accentText} lines={1} style={{ lineHeight: WHEN_LINE, maxWidth: '100%' }}>
                {planned}
              </T>
              <T size={13} weight="extra" color={colors.accentText} lines={1} style={{ lineHeight: WHEN_LINE }}>
                {/* A space that is kept at the start of a line, which an ordinary one is not. */}
                {'\u00A0· '}
                {plan.pill.words}
              </T>
            </View>
            {/* The way out of the confirmation the rest of the time, as on the buttons that finish a plan elsewhere. */}
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={confirming ? 'Not yet' : `Change the date of ${idea.title}`}
              onPress={confirming ? onNotYet : onPlan}
              style={({ pressed }) => ({ height: 44, paddingHorizontal: 4, justifyContent: 'center', opacity: pressed ? 0.7 : 1 })}>
              <T size={14} weight="extra" color={colors.link} lines={1}>
                {confirming ? 'Not yet' : 'Change date'}
              </T>
            </Pressable>
          </View>
          {confirming ? (
            <View style={{ paddingHorizontal: SIDE, paddingBottom: 8 }}>
              <DoneNote />
            </View>
          ) : (
            <View style={{ height: 2 }} />
          )}
        </>
      ) : null}

      {/* A plan found by a search is on a card in the list as well, and can be finished from there too. */}
      {idea.planned_for && !plan ? (
        <View style={{ paddingHorizontal: SIDE, paddingBottom: 10, gap: 8 }}>
          <DoneButtons started={finishable(idea.planned_for, idea.planned_until, now)} confirming={confirming} onAskDone={onAskDone} onDone={onDone} onNotYet={onNotYet} lead={planDate} />
        </View>
      ) : null}

      {/* Not on a plan: it has a date already, whoever has still to answer. */}
      {!plan && toDo && !allIn && waiting.length > 0 && members.length > 1 ? (
        <T size={13} color={colors.textMuted} style={{ paddingHorizontal: SIDE, paddingBottom: 10 }}>
          Waiting on {waiting.map((m) => (m.user_id === userId ? 'you' : m.name)).join(', ')}
        </T>
      ) : null}

      {/* Always there, on every card: the newest comment, or the way to write the first. One tap opens the
          comments. "Add a comment" opens them with the box to type in ready, and the keyboard up on a phone. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={comments === 0 ? `Add a comment on ${idea.title}` : comments === 1 ? 'Open the comment' : `Open all ${comments} comments`}
        onPress={latest ? onComments : onAddComment}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: 8,
          // A row with a comment on it is this tall. On a plan the row that only offers one is as well, so the rows above it line up from card to card.
          minHeight: plan ? 48 : 44,
          paddingHorizontal: SIDE,
          paddingVertical: 10,
          borderTopWidth: 2,
          borderColor: colors.background,
          opacity: pressed ? 0.6 : 1,
        })}>
        {latest ? (
          <>
            <Avatar name={commenter?.name ?? 'Someone'} color={commenter?.color ?? colors.sky} photo={commenter?.photo} size={26} />
            <T size={14} lines={1} style={{ flex: 1, minWidth: 0 }}>
              <T size={14} weight="extra">
                {latest.user_id === userId ? 'You' : (commenter?.name ?? 'Someone')}:{' '}
              </T>
              {latest.body.replace(/\s+/g, ' ')}
            </T>
            <ActionIcon name="comment" size={18} />
            <T size={14} weight="extra" color={colors.link}>
              {comments}
            </T>
          </>
        ) : (
          <>
            <ActionIcon name="comment" size={20} />
            <T size={14} color={colors.textMuted}>
              Add a comment
            </T>
          </>
        )}
      </Pressable>
      </View>
    </Card>
    </Pressable>
  );
}

/** A small label over a picture, or under a name: the date, that everyone is in, or with a `tick` that it is done. The list has a badge of its own (`ListBadge`). */
function Tag({ label, background, ink, tick }: { label: string; background: string; ink: string; tick?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 10, paddingVertical: 4, borderRadius: 12, backgroundColor: background, maxWidth: '100%' }}>
      {tick ? <CheckIcon color={ink} size={11} /> : null}
      <T size={12} weight="extra" color={ink} lines={1}>
        {label}
      </T>
    </View>
  );
}

/**
 * The button on a checklist's idea. Until the idea is done it is a filled green "Mark as done"
 * with a tick. Once it is (`done`), it is a quiet "Undo" in the same place, which takes the mark
 * off. One tap does either, with nothing to confirm, since the other button undoes it.
 */
function TickButton({ done, title, onPress }: { done?: boolean; title: string; onPress: () => void }) {
  const { colors } = useTheme();
  const ink = done ? colors.link : colors.onDone;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={done ? `Undo: ${title} is not done` : `Mark ${title} as done`}
      onPress={onPress}
      hitSlop={{ top: 4, bottom: 4 }}
      style={({ pressed }) => ({
        height: 40,
        borderRadius: 20,
        paddingLeft: 12,
        paddingRight: 16,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 6,
        borderWidth: 2,
        borderColor: done ? colors.line : colors.done,
        backgroundColor: done ? colors.card : colors.done,
        opacity: pressed ? 0.85 : 1,
      })}>
      <ActionIcon name={done ? 'undo' : 'tick'} size={18} color={ink} />
      <T size={15} weight="extra" color={ink} lines={1}>
        {done ? 'Undo' : 'Mark as done'}
      </T>
    </Pressable>
  );
}
