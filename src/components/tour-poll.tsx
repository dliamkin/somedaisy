import { View } from 'react-native';

import type { Idea } from '@/lib/data';
import { HELP_TITLE, HELP_WAYS } from '@/lib/help-pick';
import { cardPicture } from '@/lib/pictures';
import { soFar } from '@/lib/poll-draft';
import { askedLine, closedLine, optionAbout, viewPoll } from '@/lib/poll-page';
import { ruleWords, UNDO_MINUTES, votedLine } from '@/lib/polls';
import { useTheme } from '@/lib/theme';
import { KEEP_GOING, PRACTICE_ME, practiceLook } from '@/lib/tour';
import { POLL_BUTTONS, POLL_OPTIONS, PRACTICE_POLL, PRACTICE_QUESTION, practicePollGroup, practiceUndecided, type PollMove, type PollPractice, type PollStage } from '@/lib/tour-poll';

import { GroupFoot } from './group-foot';
import { HelpWays, WAY_ROUND } from './help-pick';
import { IdeaCard } from './idea-card';
import { IdeasHeading } from './ideas-heading';
import { OptionPicture, OptionRow, PollFootPair, PollHead, Standings, TapHint, VoteRow } from './poll-bits';
import { ClosedPoll } from './poll-closed';
import { Glow, nothing, RING_OFF, TypedBox, type Person } from './tour-bits';
import { Button, T } from './ui';

// The practice poll, drawn (the rules are src/lib/tour-poll.ts). Every piece here is the app's
// own, handed the pretend group: the buttons at the foot of a group's page, the ways to decide
// that "Help us pick" lists, the rows to vote on, how a poll stands and how it looks closed. So
// the practice shows a poll as a group sees it, and changes whenever a real one does.
//
// It is in two parts, as a real poll's page is: what scrolls (`PollScene`), and what is pinned
// to the foot of the screen (`PollFoot`), which is where most of a poll's buttons are.

type Props = {
  practice: PollPractice;
  /** The pretend group: the newcomer first, then the two friends. */
  people: Person[];
  now: Date;
  onMove: (tap: PollMove) => void;
};

/** Whether this step has something pinned to the foot of the screen. The rest have their button on the page. */
export function pollHasFoot(at: PollStage): boolean {
  return at !== 'ask' && at !== 'end';
}

/** What scrolls at each step of the practice poll. Nothing on the last page, which the round draws itself. */
export function PollScene({ practice, people, now, compact, onMove }: Props & { /** Smaller pictures, for a short screen. */ compact: boolean }) {
  const { colors } = useTheme();
  const { at } = practice;
  if (at === 'end') return null;
  if (at === 'pick') return <Undecided people={people} now={now} />;
  if (at === 'ask') {
    return (
      // What "Help us pick" opens in a group, with every way on it. There it is a sheet over the
      // page. The practice is drawn over every page and opens no sheets, so here it is a card
      // with the sheet's title, and the rows are the sheet's own. Only "Ask everyone" does anything.
      <View style={{ backgroundColor: colors.card, borderRadius: 30, padding: 16, gap: 10 }}>
        <T size={20} weight="black" style={{ paddingHorizontal: 4 }}>
          {HELP_TITLE}
        </T>
        <HelpWays ways={HELP_WAYS} onWay={(way) => (way === 'poll' ? onMove({ do: 'ask' }) : undefined)} ring={{ way: 'poll', mark: (row) => <Glow round={WAY_ROUND}>{row}</Glow> }} />
      </View>
    );
  }

  const group = practicePollGroup(practice, people, now);
  const view = viewPoll(group, PRACTICE_POLL, PRACTICE_ME);
  if (!view) return null;
  const listOf = (idea: Idea) => group.lists.find((l) => l.id === idea.list_id);
  const nameOf = (uid: string | null) => (uid === PRACTICE_ME ? 'you' : (people.find((m) => m.user_id === uid)?.name ?? 'someone'));

  if (at === 'start') {
    return (
      <>
        {/* The question as the form shows it, typed in already. */}
        <TypedBox label="What are you deciding?" value={PRACTICE_QUESTION} />
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' }}>
            <T size={16} weight="extra">
              Options
            </T>
            <T size={13} weight="medium" color={colors.textMuted}>
              {soFar(view.options.length)}
            </T>
          </View>
          {view.options.map((idea) => (
            <OptionRow key={idea.id} picture={<OptionPicture picture={cardPicture(idea)} list={listOf(idea)} all={group.lists} />} name={idea.title} about={`Added by ${nameOf(idea.added_by)}`} />
          ))}
        </View>
      </>
    );
  }

  if (at === 'vote' || at === 'save') {
    return (
      <>
        <PollHead question={view.poll.question} line={askedLine(nameOf(view.poll.started_by), view.votedCount, view.of)} />
        <TapHint each={view.each} />
        <View style={{ gap: 8 }}>
          {view.options.map((idea) => (
            <VoteRow
              key={idea.id}
              picture={<OptionPicture picture={cardPicture(idea)} list={listOf(idea)} all={group.lists} size={compact ? 56 : 72} round={18} />}
              name={idea.title}
              about={optionAbout(idea)}
              mark={practice.choice === idea.id ? 1 : null}
              each={view.each}
              onTap={() => onMove({ do: 'vote', idea: idea.id })}
              onOpen={nothing}
              // Any of them will do, so each wears the ring until one is marked.
              ring={at === 'vote' ? (drawn) => <Glow>{drawn}</Glow> : undefined}
            />
          ))}
        </View>
      </>
    );
  }

  if (at === 'close') {
    return (
      <>
        <PollHead question={view.poll.question} line={`${ruleWords(view.each)} · ${votedLine(view.votedCount, view.of)}`} />
        <Standings view={view} group={group} unfolded onUnfold={nothing} onOpen={nothing} />
      </>
    );
  }

  return (
    <>
      <PollHead question={view.poll.question} line={closedLine(nameOf(view.poll.closed_by), view.votedCount, view.of)} />
      {/* Undoing is there to be seen, as it is for ten minutes in a real group. Here it does nothing. */}
      <ClosedPoll view={view} group={group} onOpen={nothing} undo={{ minutes: UNDO_MINUTES, busy: false, onUndo: nothing }} />
    </>
  );
}

/**
 * What is pinned to the foot of the screen at each step: the app's own buttons, where a real
 * group has them, with the ring round the one to tap. The other button of a pair is there, as it
 * is in a group, and does nothing here.
 */
export function PollFoot({ practice, onMove }: Pick<Props, 'practice' | 'onMove'>) {
  const { colors } = useTheme();
  const { at } = practice;
  if (at === 'pick') {
    return (
      <View style={{ paddingVertical: RING_OFF }}>
        <GroupFoot pick={POLL_BUTTONS.pick} onPick={() => onMove({ do: 'pick' })} onAdd={nothing} ring={(drawn) => <Glow>{drawn}</Glow>} />
      </View>
    );
  }
  if (at === 'start') {
    return (
      <>
        <View style={{ padding: RING_OFF }}>
          <Glow>
            <Button label={POLL_BUTTONS.start} onPress={() => onMove({ do: 'start' })} />
          </Glow>
        </View>
        <T size={13} color={colors.textMuted} center>
          Everyone in the group is told.
        </T>
      </>
    );
  }
  if (at === 'vote' || at === 'save') {
    return (
      <>
        <View style={{ padding: RING_OFF }}>
          {/* As in a real poll, there is nothing to save until an option is marked. */}
          <Glow on={at === 'save'}>
            <Button label={POLL_BUTTONS.save} onPress={() => onMove({ do: 'save' })} disabled={at === 'vote'} />
          </Glow>
        </View>
        <T size={12} color={colors.textMuted} center>
          You can change it until the poll closes.
        </T>
      </>
    );
  }
  if (at === 'close') {
    return (
      <View style={{ paddingVertical: RING_OFF }}>
        <PollFootPair
          onChange={nothing}
          onClosePoll={() => onMove({ do: 'close' })}
          ring={(drawn) => (
            <View style={{ marginLeft: RING_OFF }}>
              <Glow>{drawn}</Glow>
            </View>
          )}
        />
      </View>
    );
  }
  if (at === 'won') {
    return (
      <View style={{ padding: RING_OFF }}>
        <Glow>
          <Button label={KEEP_GOING} onPress={() => onMove({ do: 'seen' })} />
        </Glow>
      </View>
    );
  }
  return null;
}

/**
 * The pretend group's page before there is a poll: "Ideas" and the three ideas on the app's own
 * cards, each with one person in on it. Nothing on them is asked for at this step, so nothing on
 * them does anything: the button to tap is at the foot of the screen, as it is in a group.
 */
function Undecided({ people, now }: Pick<Props, 'people' | 'now'>) {
  const { ideas, reactions } = practiceUndecided(people, now);
  return (
    <>
      <IdeasHeading find="" searchLabel="Search ideas" />
      {ideas.map((idea, i) => {
        const from = POLL_OPTIONS[i];
        return (
          <IdeaCard
            key={idea.id}
            idea={idea}
            listName={from.list}
            look={practiceLook(from)}
            members={people}
            reactions={reactions.filter((r) => r.idea_id === idea.id)}
            userId={PRACTICE_ME}
            now={now}
            toDo
            canDate
            allIn={false}
            comments={0}
            latest={null}
            pickerOpen={false}
            confirming={false}
            onReact={nothing}
            onPickEmoji={nothing}
            onPlan={nothing}
            onComments={nothing}
            onAddComment={nothing}
            onMore={nothing}
            onOpenLink={nothing}
            onAskDone={nothing}
            onDone={nothing}
            onNotYet={nothing}
          />
        );
      })}
    </>
  );
}
