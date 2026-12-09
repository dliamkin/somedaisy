import { useState } from 'react';
import { Pressable, View } from 'react-native';

import { blockedNote, blockLabel, blockOffer, blockTitle, UNBLOCK_WHERE, type Person } from '@/lib/blocks';
import { MEANWHILE, NOTE_MAX, REASONS, reportTitle, sendReport, thanks, WHO_SEES, type Reporting, type ReportReason, type Sent } from '@/lib/reports';
import { useTheme } from '@/lib/theme';

import { BlockConfirm } from './block-sheet';
import { Sheet } from './sheet';
import { Button, ErrorNote, Field, T } from './ui';

/**
 * Reporting an idea, a comment, a person or a poll's question to the people who run SomeDaisy. It asks in two
 * steps, so that neither is taller than a small phone with its keyboard up: first what is wrong,
 * as a short list to tap, then anything the person wants to add in their own words, and "Send
 * report". Once it has gone, the sheet says so and what the person can do meanwhile.
 *
 * One of those things is offered there and then: "Block Sam", for the person the report is
 * about, or who wrote the comment or added the idea. `block` is that person, worked out by the
 * page with `blockAfterReport`, and is left out when there is nobody to offer. Tapping it turns
 * the sheet into the question (src/components/block-sheet.tsx), and `onBlocked` tells the page
 * once it is done, so the page can show what has changed.
 *
 * Nothing here tells the group. What the report keeps and who reads it is in
 * supabase/updates/030-reports.sql.
 *
 * Like any sheet, it has to be placed last in the page's outermost box.
 */
export function ReportSheet({ groupId, what, block, onBlocked, onClose }: { groupId: string; what: Reporting; block?: Person | null; onBlocked?: () => void; onClose: () => void }) {
  const { colors } = useTheme();
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [refused, setRefused] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  // The person being asked about, while the thanks has turned into "Block Sam?", and the person
  // blocked from here. Each is kept whole: once someone is blocked the page stops offering them.
  const [asking, setAsking] = useState<Person | null>(null);
  const [blocked, setBlocked] = useState<Person | null>(null);

  const send = async () => {
    if (busy || !reason) return;
    setBusy(true);
    setRefused(null);
    try {
      setSent(await sendReport({ kind: what.kind, groupId, targetId: what.id, reason, note }));
    } catch (e) {
      setRefused(e instanceof Error ? e.message : 'We could not send your report.');
    } finally {
      setBusy(false);
    }
  };

  if (sent && asking) {
    return (
      <Sheet title={blockTitle(asking.name)} onClose={onClose}>
        <BlockConfirm
          person={asking}
          onCancel={() => setAsking(null)}
          onDone={() => {
            setBlocked(asking);
            setAsking(null);
            onBlocked?.();
          }}
        />
      </Sheet>
    );
  }

  if (sent && blocked) {
    return (
      <Sheet title={blockedNote(blocked.name, true)} onClose={onClose}>
        <T size={15} weight="medium" style={{ paddingHorizontal: 4 }}>
          {thanks(sent).words}
        </T>
        <T size={14} weight="medium" color={colors.textMuted} style={{ paddingHorizontal: 4 }}>
          {UNBLOCK_WHERE}
        </T>
        <Button label="Done" onPress={onClose} />
      </Sheet>
    );
  }

  if (sent) {
    const said = thanks(sent);
    return (
      <Sheet title={said.title} onClose={onClose}>
        <T size={15} weight="medium" style={{ paddingHorizontal: 4 }}>
          {said.words}
        </T>
        <T size={14} weight="medium" color={colors.textMuted} style={{ paddingHorizontal: 4 }}>
          {MEANWHILE}
        </T>
        {/* Said only when it can be done: not for someone already blocked, or before update 041. */}
        {block ? (
          <T size={14} weight="medium" color={colors.textMuted} style={{ paddingHorizontal: 4 }}>
            {blockOffer(block.name)}
          </T>
        ) : null}
        {block ? <Button label={blockLabel(block.name, false)} kind="outline" onPress={() => setAsking(block)} /> : null}
        <Button label="Done" onPress={onClose} />
      </Sheet>
    );
  }

  // A person is named in the heading. An idea or a comment is shown as what is being reported.
  const quoted =
    what.kind === 'person' ? null : (
      <T size={15} weight="medium" lines={3} color={colors.textMuted} style={{ paddingHorizontal: 4 }}>
        {what.words}
      </T>
    );

  if (!reason) {
    return (
      <Sheet title={reportTitle(what)} onClose={onClose}>
        {quoted}
        <T size={15} weight="extra" style={{ paddingHorizontal: 4 }}>
          What is wrong with it?
        </T>
        <View>
          {REASONS.map((r, at) => (
            <View key={r.key}>
              {/* A line of its own between two reasons, so that it stays straight while a pressed row has round corners. */}
              {at > 0 ? <View style={{ height: 1, marginHorizontal: 12, backgroundColor: colors.line }} /> : null}
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={r.label}
                onPress={() => setReason(r.key)}
                style={({ pressed }) => ({ minHeight: 48, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 14, backgroundColor: pressed ? colors.background : 'transparent' })}>
                <T size={16} weight="extra">
                  {r.label}
                </T>
              </Pressable>
            </View>
          ))}
        </View>
        <Button label="Cancel" kind="ghost" small onPress={onClose} />
      </Sheet>
    );
  }

  return (
    <Sheet title={reportTitle(what)} onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 4 }}>
        <T size={15} weight="extra" style={{ flex: 1 }}>
          {REASONS.find((r) => r.key === reason)?.label}
        </T>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change what is wrong with it"
          disabled={busy}
          onPress={() => {
            setRefused(null);
            setReason(null);
          }}
          hitSlop={10}
          style={({ pressed }) => ({ opacity: busy ? 0.45 : pressed ? 0.7 : 1 })}>
          <T size={14} weight="extra" color={colors.link}>
            Change
          </T>
        </Pressable>
      </View>
      {/* Long words scroll in their box, so the sheet stays on the screen with the keyboard up. */}
      <Field label="Anything to add? You can leave this empty" value={note} onChangeText={setNote} multiline maxLength={NOTE_MAX} maxHeight={110} />
      <T size={13} color={colors.textMuted} style={{ paddingHorizontal: 4 }}>
        {WHO_SEES}
      </T>
      <ErrorNote message={refused} />
      <Button label="Send report" onPress={() => void send()} busy={busy} />
      <Button label="Cancel" kind="ghost" small onPress={onClose} disabled={busy} />
    </Sheet>
  );
}
