import { useEffect, useRef } from 'react';
import { Pressable, ScrollView, View } from 'react-native';

import { mutedLast } from '@/lib/list-mutes';
import { useTheme } from '@/lib/theme';

import { ActionIcon } from './action-icons';
import { afterHold } from './comment-reactions';
import { SidewaysEdge, useFinger, useSidewaysRow, type Scroller, type Span } from './sideways-row';
import { Chip, GUTTER } from './ui';

const NEWEST = 'newest';
// How much of the next tab stays in view when the row moves to show one.
const PEEK = 24;
// How tall the row of tabs is. The button at its start is a circle of the same size.
const ROW = 44;
// The space between two tabs, and between the button at the start and the tabs.
const BETWEEN = 8;
// How long a finger is held on a list's tab before its menu comes up, in milliseconds.
const HOLD_MS = 450;

/** Move the row, if it has to, so that a tab is wholly in view. */
function bringIntoView(scroller: Scroller | null, tab: Span | undefined, view: Span) {
  if (!scroller || !tab || view.width === 0) return;
  if (tab.x < view.x) scroller.scrollTo({ x: Math.max(0, tab.x - PEEK), animated: true });
  else if (tab.x + tab.width > view.x + view.width) scroller.scrollTo({ x: tab.x + tab.width - view.width + PEEK, animated: true });
}

/**
 * The row of list tabs on a group's page. At its start is a round button for the page of every
 * list, which stays put. After it come "Newest" and each list with how many ideas it holds, then
 * a dashed tab that makes a new list. The tabs slide sideways, past the button and not under it,
 * so the row never takes more height however many lists there are.
 *
 * A row that slides has to say so, or a tab cut off at its edge only looks broken. So wherever
 * there are more tabs out of view, at the left, the right or both, the tabs fade into the page
 * there and a small arrow points that way (see src/components/sideways-row.tsx, which the
 * shortcuts over this row share). At an end of the row that side has neither. With a finger the
 * arrows only point. With a mouse they can be clicked to move the row along, and the wheel
 * slides it. There is no scrollbar under the row. The row also moves by itself to show the list
 * that is picked.
 *
 * A list's own menu (edit it, remove it) is on its tab, so it takes no room of its own: the tab of
 * the list on show has three small dots and opens the menu when tapped again, and holding a
 * finger on any list's tab opens that list's menu. "Newest" is not a list and has no menu.
 *
 * A list the person has muted (`muted`, see `src/lib/list-mutes.ts`) keeps its tab, so it can be
 * opened and unmuted. Its tab comes after the lists they follow, fainter, with a bell with a line
 * through it where the count was.
 */
export function ListStrip({
  lists,
  counts,
  total,
  activeId,
  muted,
  onPick,
  onNew,
  onMenu,
  listsLabel,
  onLists,
}: {
  lists: { id: string; name: string }[];
  /** How many ideas each list holds, by list id. */
  counts: Record<string, number>;
  /** How many ideas "Newest" shows, for its tab to say. */
  total: number;
  /** The lists the person looking has muted. */
  muted?: ReadonlySet<string>;
  /** The list on show. Null is "Newest". */
  activeId: string | null;
  onPick: (listId: string | null) => void;
  /** Make a new list. */
  onNew: () => void;
  /** Open the menu of things to do with a list. */
  onMenu: (listId: string) => void;
  /** What the button for the page of every list says to a screen reader. */
  listsLabel: string;
  /** Open the page of every list. */
  onLists: () => void;
}) {
  const { colors } = useTheme();
  const finger = useFinger();
  const { scroll, scroller, view, more, along } = useSidewaysRow();
  // Where each tab sits in the row.
  const tabs = useRef(new Map<string, Span>());
  const active = activeId ?? NEWEST;

  // A list picked somewhere else, such as on the page of every list, may be out of view here.
  useEffect(() => {
    bringIntoView(scroller.current, tabs.current.get(active), view.current);
  }, [active, scroller, view]);

  if (lists.length === 0) return null;

  const none: ReadonlySet<string> = muted ?? new Set<string>();
  const all = [
    { key: NEWEST, label: 'Newest', id: null as string | null, count: undefined as number | undefined, muted: false },
    ...mutedLast(lists, none).map((l) => ({ key: l.id, label: l.name, id: l.id as string | null, count: counts[l.id] ?? 0, muted: none.has(l.id) })),
  ];

  return (
    <View style={{ flexDirection: 'row', gap: BETWEEN }}>
      {/* Outside the row that slides, so it is always there to tap. */}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={listsLabel}
        onPress={onLists}
        style={({ pressed }) => ({ width: ROW, height: ROW, borderRadius: ROW / 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.card, opacity: pressed ? 0.7 : 1 })}>
        <ActionIcon name="lists" size={20} color={colors.link} />
      </Pressable>
      {/* The tabs run to the edge of the screen, so a tab slides off the edge and not off an invisible line. */}
      <View style={{ flex: 1, minWidth: 0, marginRight: -GUTTER }}>
        <ScrollView {...scroll} contentContainerStyle={{ gap: BETWEEN, paddingRight: GUTTER }}>
          {all.map((tab) => {
            const on = tab.key === active;
            const listId = tab.id;
            const ideas = tab.count === 1 ? '1 idea' : `${tab.count} ideas`;
            return (
              <View
                key={tab.key}
                onLayout={(event) => {
                  const { x, width } = event.nativeEvent.layout;
                  tabs.current.set(tab.key, { x, width });
                  // A list that was only just made gets its tab after it was picked.
                  if (on) bringIntoView(scroller.current, { x, width }, view.current);
                }}>
                <Chip
                  label={tab.label}
                  // A muted list says so where its count would be.
                  count={tab.muted ? undefined : tab.count}
                  before={tab.muted ? <ActionIcon name="muted" size={16} color={on ? colors.onTabOn : colors.textMuted} /> : undefined}
                  quiet={tab.muted}
                  dark
                  selected={on}
                  // Three dots on the tab of the list on show: tapping it again opens the list's menu.
                  after={on && listId ? <ActionIcon name="more" size={18} color={colors.onTabOn} /> : undefined}
                  accessibilityLabel={
                    listId === null
                      ? `${tab.label}, all ${total} ideas`
                      : tab.muted
                        ? on
                          ? `${tab.label}, muted, ${ideas}. Open this list's menu: unmute, edit, remove`
                          : `${tab.label}, muted, ${ideas}`
                        : on
                          ? `${tab.label}, ${ideas}. Open this list's menu: edit, remove`
                          : `${tab.label}, ${ideas}`
                  }
                  onPress={() => (on && listId ? onMenu(listId) : onPick(listId))}
                  holdFor={HOLD_MS}
                  onLongPress={
                    listId
                      ? () => {
                          afterHold();
                          onMenu(listId);
                        }
                      : undefined
                  }
                />
              </View>
            );
          })}
          <Chip label="+ Add a list" dashed accessibilityLabel="Add a list" onPress={onNew} />
        </ScrollView>
        <SidewaysEdge name="list-row" side="left" on={more.before} height={ROW} onPress={finger ? undefined : () => along(-1)} />
        <SidewaysEdge name="list-row" side="right" on={more.after} height={ROW} onPress={finger ? undefined : () => along(1)} />
      </View>
    </View>
  );
}
