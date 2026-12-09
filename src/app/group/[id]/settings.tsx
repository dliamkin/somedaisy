import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Switch, View } from 'react-native';

import { ActionIcon, IconAction } from '@/components/action-icons';
import { BlockConfirm } from '@/components/block-sheet';
import { Cover } from '@/components/cover';
import { CoverCredit } from '@/components/cover-credit';
import { ReportSheet } from '@/components/report-sheet';
import { Sheet, SheetRow } from '@/components/sheet';
import { Avatar, Button, Card, Chip, ErrorNote, Field, Loading, Screen, T, TopBar } from '@/components/ui';
import { blockAfterReport, blockedIds, blockedNote, blockLabel, blockTitle, canBlock, setBlocked } from '@/lib/blocks';
import {
  fetchGroup,
  fetchMuted,
  leaveGroup,
  markChanged,
  removeMember,
  resetInviteCode,
  setGroupMuted,
  updateGroup,
  type GroupData,
  type Member,
} from '@/lib/data';
import { removeGroupPictures } from '@/lib/group-files';
import { useSession } from '@/lib/session';
import { useCoverPhotos } from '@/lib/cover-addresses';
import { uploadedPhoto } from '@/lib/cover-photos';
import { coverOf, NAME_MAX } from '@/lib/covers';
import { nameInList } from '@/lib/people-card';
import { removeCover } from '@/lib/picture-files';
import { levelFor, TITLES } from '@/lib/points';
import { canReport } from '@/lib/reports';
import { useTheme } from '@/lib/theme';
import { REDO_TOUR, useTour } from '@/lib/tour';

// The one thing waiting for a "yes, really" at a time.
type Confirm = { kind: 'leave' } | { kind: 'link' } | { kind: 'member'; member: Member } | null;

/**
 * Rename the group, tidy its lists, see who is in it, and leave. The owner can also remove people
 * and replace the invite link.
 *
 * Each other person in the group has three dots beside their name. They open what can be done
 * about that person: report them to the people who run SomeDaisy, block or unblock them, which
 * is for the person tapping alone (src/lib/blocks.ts), and for the owner, remove them from the
 * group. Someone blocked has "Blocked" under their name, which only the person who blocked them sees.
 */
export default function GroupSettings() {
  const { colors } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { userId } = useSession();
  const { open: showTour } = useTour();
  const [group, setGroup] = useState<GroupData | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [confirm, setConfirm] = useState<Confirm>(null);
  // The person whose three dots were tapped, and whether their menu has turned into "Block Sam?".
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  // The person being reported to the people who run SomeDaisy, from that menu.
  const [reporting, setReporting] = useState<Member | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  // Whether this person has muted the group. Null while unknown, or when muting is not available.
  const [muted, setMuted] = useState<boolean | null>(null);

  useEffect(() => {
    if (!id || !userId) return;
    let alive = true;
    fetchMuted(id, userId).then(
      (m) => alive && setMuted(m),
      () => {},
    );
    return () => {
      alive = false;
    };
  }, [id, userId]);

  const show = useCallback((g: GroupData | null) => {
    setGroup(g);
    if (g) setName(g.name);
  }, []);

  useEffect(() => {
    if (!id) return;
    fetchGroup(id).then(show, (e: Error) => {
      setError(e.message);
      setGroup(null);
    });
  }, [id, show]);

  // The cover is changed on a page of its own. Coming back from it, the group is read again so the
  // new cover shows, and the name is left as it is in case it was half typed.
  useFocusEffect(
    useCallback(() => {
      if (!id) return;
      let alive = true;
      fetchGroup(id).then(
        (g) => alive && g && setGroup(g),
        () => {},
      );
      return () => {
        alive = false;
      };
    }, [id]),
  );

  // Run one change: show it is happening, reload afterwards, and put any failure on the screen.
  // Answers whether it worked, so a confirmation stays open when it did not.
  const run = async (change: () => Promise<void>, done?: string): Promise<boolean> => {
    if (!id || busy) return false;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await change();
      markChanged(id);
      show(await fetchGroup(id));
      setNote(done ?? null);
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that. Try again.');
      return false;
    } finally {
      setBusy(false);
    }
  };

  // Where the cover's photo loads from, when the group has one.
  const photoOf = useCoverPhotos(group ? [coverOf(group)] : []);

  if (group === undefined) return <Loading />;
  if (!group || !id || !userId) {
    return (
      <Screen footer={<Button label="Back to groups" kind="soft" onPress={() => router.replace('/')} />}>
        <TopBar title="Group settings" backTo="/" />
        <ErrorNote message={error} />
        <T weight="medium" color={colors.textMuted}>
          That group is not available.
        </T>
      </Screen>
    );
  }

  const isOwner = group.owner === userId;
  const alone = group.members.length === 1;
  const changed = name.trim() !== group.name;

  // Shows the new setting straight away, and puts the old one back if it could not be saved.
  const mute = (next: boolean) => {
    const before = muted;
    setMuted(next);
    setError(null);
    setGroupMuted(id, next).catch((e: unknown) => {
      setMuted(before);
      setError(e instanceof Error ? e.message : 'Could not save that. Try again.');
    });
  };

  // The menu goes when its person does, and is not offered for yourself.
  const blocked = blockedIds(group.blocked);
  const menuMember = group.members.find((m) => m.user_id === menuFor && m.user_id !== userId) ?? null;
  const closeMenu = () => {
    setMenuFor(null);
    setAsking(false);
  };
  // Someone was blocked or unblocked: read the group again, so "Blocked" under their name follows,
  // and say so. The name box is left as it is, in case a new name was half typed.
  const blockChanged = async (member: Member, on: boolean) => {
    markChanged(id);
    setError(null);
    setNote(blockedNote(member.name, on));
    await fetchGroup(id).then(
      (g) => g && setGroup(g),
      () => {},
    );
  };
  const unblock = async (member: Member) => {
    if (busy) return;
    setBusy(true);
    setError(null);
    setNote(null);
    try {
      await setBlocked(member.user_id, false);
      await blockChanged(member, false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save that. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      // The last one out takes the group with them, and the database cannot remove a stored file.
      // So the cover photo and the pictures on its ideas go first, while this person is still
      // allowed to remove them.
      if (alone) await Promise.all([uploadedPhoto(coverOf(group)) ? removeCover(id) : null, removeGroupPictures(id)]);
      await leaveGroup(id);
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not leave the group.');
      setBusy(false);
    }
  };

  return (
    // A box round the page, so that the sheet for a report can lie over all of it.
    <View style={{ flex: 1 }}>
    <Screen>
      <TopBar title="Group settings" subtitle={group.name} backTo={`/group/${id}`} />
      <ErrorNote message={error} />
      {note ? (
        <T size={14} weight="extra" color={colors.good} center>
          {note}
        </T>
      ) : null}

      <Card style={{ padding: 18, gap: 14 }}>
        {/* A name from before the limit came down can be longer, and is not cut short by being edited. */}
        <Field label="Group name" value={name} onChangeText={setName} maxLength={Math.max(NAME_MAX, group.name.length)} />
        <Button
          label="Save name"
          small
          // The cover's word goes along unchanged: it is changed on the cover's own page.
          onPress={() => run(() => updateGroup(id, { name: name.trim(), cover: group.cover }), 'Saved.')}
          disabled={!changed || !name.trim() || busy}
        />
      </Card>

      <Card style={{ padding: 18, gap: 12 }}>
        <T size={16} weight="extra">
          Cover
        </T>
        {/* The cover as it is now, the way it shows on the group's card on Home. */}
        <Cover
          cover={coverOf(group)}
          place="card"
          name={group.name}
          earned={group.points !== null ? levelFor(group.points).index + 1 : TITLES.length}
          photo={photoOf(coverOf(group))}
          style={{ borderRadius: 20 }}
        />
        <CoverCredit cover={coverOf(group)} />
        <Button label="Change cover" kind="outline" small onPress={() => router.push(`/group/${id}/cover` as never)} disabled={busy} />
      </Card>

      {muted !== null ? (
        <Card style={{ padding: 18 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <View style={{ flex: 1, gap: 2 }}>
              <T size={16} weight="extra">
                Mute this group
              </T>
              <T size={14} weight="medium" color={colors.textMuted}>
                No notifications from this group, for you only. Your other groups are not affected.
              </T>
            </View>
            <Switch
              accessibilityLabel="Mute this group"
              value={muted}
              onValueChange={mute}
              trackColor={{ false: colors.outline, true: colors.button }}
              thumbColor={colors.white}
            />
          </View>
        </Card>
      ) : null}

      <Card style={{ padding: 18, gap: 10 }}>
        <T size={16} weight="extra">
          Lists
        </T>
        <T size={14} weight="medium" color={colors.textMuted}>
          Tap a list to rename it, choose what kind of list it is, or change its icon and colour. A list with nothing on it can be removed.
        </T>
        {/* Each opens the list's own page (edit-list.tsx), which is also behind the list's tab on the group's page. */}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {group.lists.map((l) => (
            <Chip key={l.id} label={l.name} accessibilityLabel={`Edit the list ${l.name}`} onPress={() => router.push(`/group/${id}/edit-list?list=${l.id}` as never)} />
          ))}
          <Chip label="+ Add a list" dashed accessibilityLabel="Add a list" onPress={() => router.push(`/group/${id}/new-list` as never)} />
        </View>
      </Card>

      <Card style={{ padding: 18, gap: 10 }}>
        <T size={16} weight="extra">
          In this group
        </T>
        {group.members.map((m) => (
            <View key={m.user_id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 }}>
              <Avatar name={m.name} color={m.color} photo={m.photo} size={40} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <T weight="extra" lines={1}>
                  {nameInList(m, userId, group.owner)}
                </T>
                {/* Only the person who blocked them sees this. */}
                {blocked.has(m.user_id) ? (
                  <T size={13} color={colors.textMuted}>
                    Blocked
                  </T>
                ) : null}
              </View>
              {/* What can be done about someone else: report, block and, for the owner, remove. */}
              {m.user_id !== userId ? <IconAction icon="more" label={`Options for ${m.name}`} tip="end" onPress={() => setMenuFor(m.user_id)} /> : null}
            </View>
        ))}
        {confirm?.kind === 'member' ? (
          <View style={{ gap: 8, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 12 }}>
            <T size={16} weight="extra">
              Remove {confirm.member.name}?
            </T>
            <T size={14} weight="medium" color={colors.textMuted}>
              They lose access to this group and their reactions are removed. Ideas and comments they added stay. They could rejoin with the invite
              link, so get a new link below if you do not want that.
            </T>
            <Button
              label={`Remove ${confirm.member.name}`}
              kind="danger"
              small
              busy={busy}
              onPress={() => {
                const { member } = confirm;
                void run(() => removeMember(id, member.user_id), `${member.name} was removed.`).then((ok) => ok && setConfirm(null));
              }}
            />
            <Button label="Keep them" kind="ghost" small onPress={() => setConfirm(null)} disabled={busy} />
          </View>
        ) : null}
      </Card>

      {isOwner ? (
        <Card style={{ padding: 18, gap: 10 }}>
          <T size={16} weight="extra">
            Invite link
          </T>
          {confirm?.kind === 'link' ? (
            <>
              <T size={14} weight="medium" color={colors.textMuted}>
                The link you have shared stops working. Everyone already in the group stays. You will need to send the new link to anyone who has
                not joined yet.
              </T>
              <Button
                label="Get a new link"
                small
                busy={busy}
                onPress={() => void run(async () => void (await resetInviteCode(id)), 'The invite link is new. Share it from the Invite screen.').then((ok) => ok && setConfirm(null))}
              />
              <Button label="Keep the current link" kind="ghost" small onPress={() => setConfirm(null)} disabled={busy} />
            </>
          ) : (
            <>
              <T size={14} weight="medium" color={colors.textMuted}>
                If the link has reached someone it should not have, replace it with a new one.
              </T>
              <Button label="Replace the invite link" kind="outline" small onPress={() => setConfirm({ kind: 'link' })} disabled={busy} />
            </>
          )}
        </Card>
      ) : null}

      {/* The practice round a newcomer is given once, for anyone who skipped it or has forgotten a step. It is on the account screen too. */}
      <Button label={REDO_TOUR} kind="outline" small onPress={showTour} disabled={busy} />

      {confirm?.kind === 'leave' ? (
        <Card style={{ padding: 18, gap: 10 }}>
          <T size={16} weight="extra">
            {alone ? 'Leave and delete this group?' : 'Leave this group?'}
          </T>
          <T size={14} weight="medium" color={colors.textMuted}>
            {alone
              ? 'You are the only one here, so the group is deleted with everything in it.'
              : 'You stop seeing this group and your reactions are removed. Ideas and comments you added stay for your friends. You can come back with an invite link.'}
          </T>
          {alone ? (
            <T size={14} weight="extra" color={colors.danger}>
              This cannot be undone.
            </T>
          ) : null}
          <Button label={alone ? 'Leave and delete' : 'Leave group'} kind="danger" small onPress={leave} busy={busy} />
          <Button label="Stay" kind="ghost" small onPress={() => setConfirm(null)} disabled={busy} />
        </Card>
      ) : (
        <Button label="Leave this group" kind="ghost" small onPress={() => setConfirm({ kind: 'leave' })} disabled={busy} />
      )}
    </Screen>
      {menuMember ? (
        <Sheet title={asking ? blockTitle(menuMember.name) : menuMember.name} onClose={closeMenu}>
          {asking ? (
            <BlockConfirm
              person={{ id: menuMember.user_id, name: menuMember.name }}
              onCancel={() => setAsking(false)}
              onDone={() => {
                closeMenu();
                void blockChanged(menuMember, true);
              }}
            />
          ) : (
            <View style={{ gap: 2 }}>
              {/* Anyone can report anyone else in the group. */}
              {canReport(menuMember.user_id, userId) ? (
                <SheetRow
                  icon={<ActionIcon name="flag" />}
                  label={`Report ${menuMember.name}`}
                  about="Tell the people who run SomeDaisy. Nobody in the group is told."
                  onPress={() => {
                    closeMenu();
                    setReporting(menuMember);
                  }}
                />
              ) : null}
              {/* Blocking asks first, and says what it does. Unblocking is done at once. */}
              {canBlock(menuMember.user_id, userId, group.blocked) ? (
                blocked.has(menuMember.user_id) ? (
                  <SheetRow
                    icon={<ActionIcon name="block" />}
                    label={blockLabel(menuMember.name, true)}
                    about="Their comments show again, and so do notifications about what they do."
                    onPress={() => {
                      closeMenu();
                      void unblock(menuMember);
                    }}
                  />
                ) : (
                  <SheetRow icon={<ActionIcon name="block" />} label={blockLabel(menuMember.name, false)} about="Stop hearing from them. They are not told." onPress={() => setAsking(true)} />
                )
              ) : null}
              {/* Only the owner can remove someone. The question is asked on the page, under the names. */}
              {isOwner ? (
                <SheetRow
                  icon={<ActionIcon name="leave" color={colors.danger} />}
                  label="Remove from group"
                  about="They lose access to this group."
                  onPress={() => {
                    closeMenu();
                    setConfirm({ kind: 'member', member: menuMember });
                  }}
                />
              ) : null}
            </View>
          )}
        </Sheet>
      ) : null}
      {reporting ? (
        <ReportSheet
          key={reporting.user_id}
          groupId={id}
          what={{ kind: 'person', id: reporting.user_id, words: reporting.name }}
          block={blockAfterReport({ kind: 'person', id: reporting.user_id, words: reporting.name }, userId, group.blocked)}
          onBlocked={() => void blockChanged(reporting, true)}
          onClose={() => setReporting(null)}
        />
      ) : null}
    </View>
  );
}
