import { View } from 'react-native';

import { shortcutsFor } from '@/lib/shortcuts';
import { useTheme } from '@/lib/theme';
import { PRACTICE_ME, practiceLook } from '@/lib/tour';
import { MAP_IDEA, MAP_SEARCH, PRACTICE_PLACES, practiceMapIdea, type MapMove, type MapPractice } from '@/lib/tour-map';

import { FoundPlaces, PLACE_LABEL } from './found-places';
import { IdeaCard } from './idea-card';
import { IdeasHeading } from './ideas-heading';
import { ListTile } from './list-tile';
import { Shortcuts } from './shortcuts';
import { Glow, nothing, TypedBox, type Person } from './tour-bits';
import { Card, T } from './ui';

// The practice map's first two steps, drawn (the rules are src/lib/tour-map.ts): choosing a place
// for an idea, and the shortcut that opens a group's map. The pieces are the app's own, handed the
// pretend group: the card of places a search finds, the shortcuts at the top of a group's page
// with the map among them, and an idea's card with the line that says where it is.
//
// The map itself is src/components/tour-map-view.tsx, which is fetched only when the round
// reaches it.

/** What is on the page at the first two steps of the practice map. Nothing after them: the map fills the round, and the round draws its own last page. */
export function MapScene({
  practice,
  people,
  now,
  compact,
  onMove,
}: {
  practice: MapPractice;
  /** The pretend group: the newcomer first, then the two friends. */
  people: Person[];
  now: Date;
  /** Tighter cards, for a short screen. */
  compact: boolean;
  onMove: (tap: MapMove) => void;
}) {
  const { colors } = useTheme();
  const look = practiceLook(MAP_IDEA);

  if (practice.at === 'place') {
    return (
      <>
        {/* The idea the place is for, as the first round's ideas are drawn. */}
        <Card style={{ flexDirection: 'row', alignItems: 'center', padding: compact ? 10 : 14 }}>
          <ListTile icon={look.icon} color={look.color} size={compact ? 40 : 48} />
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            <T size={17} weight="extra" lines={1}>
              {MAP_IDEA.title}
            </T>
            <T size={13} color={colors.textMuted} lines={1}>
              {MAP_IDEA.list}
            </T>
          </View>
        </Card>
        <View style={{ gap: 8 }}>
          {/* The search as the form shows it, typed in already. */}
          <TypedBox label={PLACE_LABEL} value={MAP_SEARCH} />
          {/* Any of them will do, so each wears the ring. */}
          <FoundPlaces places={PRACTICE_PLACES.map((found) => ({ ...found.place, key: found.key }))} onChoose={(place) => onMove({ do: 'place', place: place.key })} ring={(drawn) => <Glow>{drawn}</Glow>} />
        </View>
      </>
    );
  }

  if (practice.at === 'open') {
    const friends = people.slice(1);
    const idea = practiceMapIdea(practice, now, [people[1].user_id, people[2].user_id]);
    const open = () => onMove({ do: 'open' });
    return (
      <>
        {/* The top of a group's page once an idea has a place: the map is among its shortcuts. The
            others are a real group's too, and do nothing here. */}
        <Shortcuts items={MAP_SHORTCUTS} onOpen={(key) => (key === 'map' ? open() : undefined)} ring={{ key: 'map', mark: (drawn) => <Glow>{drawn}</Glow> }} />
        <IdeasHeading find="" searchLabel="Search ideas" />
        {/* The words say "Map" on the card opens it too, so it does, though only the shortcut glows. */}
        <IdeaCard
          idea={idea}
          listName={MAP_IDEA.list}
          look={look}
          members={people}
          reactions={friends.map((friend) => ({ idea_id: idea.id, user_id: friend.user_id, emoji: '👍' }))}
          userId={PRACTICE_ME}
          now={now}
          toDo
          // One thing at a time: planning was the first round's.
          canDate={false}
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
          onMap={open}
        />
      </>
    );
  }

  return null;
}

// What the pretend group's page has for shortcuts once an idea has a place: every one of them.
const MAP_SHORTCUTS = shortcutsFor({ ideas: true, places: true, polls: true });
