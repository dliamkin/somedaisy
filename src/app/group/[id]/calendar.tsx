import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { View } from 'react-native';

import { DeleteDoneDialog, DeleteDoneLink } from '@/components/delete-done';
import { MonthGrid } from '@/components/month-grid';
import { RemovePlanDialog } from '@/components/remove-plan';
import { Button, Card, Chip, ErrorNote, FlowerCard, Loading, Screen, T, TopBar } from '@/components/ui';
import { byDay, byDays, dayKey, longDayLabel, monthOf, shiftMonth, type Month } from '@/lib/calendar';
import { fetchDone, fetchGroup, type DoneIdea, type GroupData, type Idea } from '@/lib/data';
import { dayLabel, daysFromToday, lastDayOf, planDays, plannedIdeas, shortSpan, spanLength, timeLabel } from '@/lib/plans';
import { useTheme } from '@/lib/theme';

/** The group's calendar: a month at a time, with its plans and the things it has done on their days. */
export default function GroupCalendar() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [now, setNow] = useState(() => new Date());
  const [month, setMonth] = useState<Month>(() => monthOf(new Date()));
  const [picked, setPicked] = useState<Date>(() => new Date());
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [done, setDone] = useState<DoneIdea[]>([]);
  const [error, setError] = useState<string | null>(null);
  // The finished thing whose "Delete" was tapped, while the app asks to be sure.
  const [deleting, setDeleting] = useState<DoneIdea | null>(null);
  // The plan whose "Delete" was tapped, while the app asks which is meant: its date, or the idea itself.
  const [removing, setRemoving] = useState<Idea | null>(null);

  // Reload whenever the screen comes back into view, for example after changing a date.
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let alive = true;
      Promise.all([fetchGroup(id), fetchDone(id)]).then(
        ([g, d]) => {
          if (!alive) return;
          setGroup(g);
          setDone(d);
          setNow(new Date());
          setError(null);
        },
        (e: Error) => {
          if (!alive) return;
          setError(e.message);
          setGroup((current) => current ?? null);
        },
      );
      return () => {
        alive = false;
      };
    }, [id]),
  );

  if (group === undefined) return <Loading />;
  if (!group) {
    return (
      <Screen footer={<Button label="Back to groups" kind="soft" onPress={() => router.replace('/')} />}>
        <TopBar title="Calendar" backTo={`/group/${id}`} />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          That group is not available.
        </T>
      </Screen>
    );
  }

  // A plan that lasts several days is on every one of them.
  const plansByDay = byDays(plannedIdeas(group.ideas), (i) => planDays(i.planned_for, i.planned_until));
  const doneByDay = byDay(done, (i) => i.done_at);
  const pickedKey = dayKey(picked);
  const plans = plansByDay[pickedKey] ?? [];
  const finished = doneByDay[pickedKey] ?? [];
  const listName = (listId: string) => group.lists.find((l) => l.id === listId)?.name;

  const turn = (by: number) => {
    const next = shiftMonth(month, by);
    setMonth(next);
    // Keep a day picked in the month on show: today if it is this month, otherwise the 1st.
    const today = monthOf(now);
    setPicked(today.year === next.year && today.month === next.month ? now : new Date(next.year, next.month, 1));
  };

  return (
    <View style={{ flex: 1 }}>
      <Screen>
        <TopBar title="Calendar" subtitle={group.name} backTo={`/group/${id}`} />
        <ErrorNote message={error} />

        <Card style={{ padding: 14, gap: 10 }}>
          <MonthGrid
            month={month}
            onTurn={turn}
            picked={picked}
            today={now}
            onPick={setPicked}
            marks={(key) => ({ plans: plansByDay[key]?.length, done: doneByDay[key]?.length })}
          />
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 16 }}>
            <Legend color={colors.button} label="Planned" />
            <Legend color={colors.good} label="Done" />
          </View>
        </Card>

        <T size={16} weight="black">
          {dayLabel(picked, now) === longDayLabel(picked) ? longDayLabel(picked) : `${dayLabel(picked, now)}, ${longDayLabel(picked)}`}
        </T>

        {plans.length === 0 && finished.length === 0 ? (
          <T weight="medium" color={colors.textMuted}>
            Nothing on this day. To plan something, open an idea in the group and pick a date.
          </T>
        ) : null}

        {plans.map((plan) => (
          <FlowerCard key={plan.id}>
            <View style={{ gap: 2 }}>
              <T size={13} weight="extra" color={colors.link}>
                {lastDayOf(plan.planned_for, plan.planned_until)
                  ? `Day ${daysFromToday(picked, new Date(plan.planned_for)) + 1} of ${spanLength(plan.planned_for, plan.planned_until)} · ${shortSpan(plan.planned_for, plan.planned_until, now)}`
                  : timeLabel(new Date(plan.planned_for))}
              </T>
              <T size={17} weight="extra">
                {plan.title}
              </T>
              {listName(plan.list_id) ? (
                <T size={13} color={colors.textMuted}>
                  {listName(plan.list_id)}
                </T>
              ) : null}
            </View>
            {/* A plan can be taken off the calendar here, whether its day has passed or is still to come. */}
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              <Chip outlined label="Change date" accessibilityLabel={`Change the date of ${plan.title}`} onPress={() => router.push(`/group/${id}/plan?idea=${plan.id}` as never)} />
              <DeleteDoneLink title={plan.title} onPress={() => setRemoving(plan)} />
            </View>
          </FlowerCard>
        ))}

        {finished.map((idea) => (
          <Card key={idea.id}>
            <View style={{ gap: 2 }}>
              <T size={13} weight="extra" color={colors.good}>
                Done
              </T>
              <T size={17} weight="extra">
                {idea.title}
              </T>
              {listName(idea.list_id) ? (
                <T size={13} color={colors.textMuted}>
                  {listName(idea.list_id)}
                </T>
              ) : null}
            </View>
            {/* For something the group would rather not keep. It asks to be sure first. */}
            <View style={{ flexDirection: 'row' }}>
              <DeleteDoneLink title={idea.title} onPress={() => setDeleting(idea)} />
            </View>
          </Card>
        ))}
      </Screen>
      {deleting && id ? (
        <DeleteDoneDialog
          groupId={id}
          idea={deleting}
          onClose={() => setDeleting(null)}
          onDeleted={async () => {
            // The days are read afresh first, so the thing is gone from behind the question as it shuts.
            const fresh = await fetchDone(id).catch(() => null);
            if (fresh) setDone(fresh);
            setDeleting(null);
          }}
        />
      ) : null}
      {removing && id ? (
        <RemovePlanDialog
          groupId={id}
          plan={removing}
          onClose={() => setRemoving(null)}
          onGone={async () => {
            // The plans are read afresh first, so this one is gone from behind the question as it shuts.
            const fresh = await fetchGroup(id).catch(() => null);
            if (fresh) setGroup(fresh);
            setRemoving(null);
          }}
        />
      ) : null}
    </View>
  );
}

function Legend({ color, label }: { color: string; label: string }) {
  const { colors } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
      <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color }} />
      <T size={12} color={colors.textMuted}>
        {label}
      </T>
    </View>
  );
}
