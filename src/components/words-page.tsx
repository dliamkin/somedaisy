import { Linking, Pressable, View } from 'react-native';

import { QuietLink } from '@/components/legal-links';
import { Card, Screen, T, TopBar } from '@/components/ui';
import { CONTACT, type Block, type Section } from '@/lib/privacy';
import { useTheme } from '@/lib/theme';

/**
 * A page of plain words that anyone can read, signed in or not: the privacy policy and the terms
 * of service. It ends with where to write to, and a link to the other of the two pages.
 */
export function WordsPage({
  title,
  updated,
  intro,
  sections,
  contact,
  other,
}: {
  title: string;
  updated: string;
  intro: string[];
  sections: Section[];
  /** The line above the address to write to. */
  contact: string;
  other: { label: string; to: string };
}) {
  const { colors } = useTheme();
  return (
    <Screen>
      <TopBar title={title} subtitle={`Updated ${updated}`} backTo="/" />
      <View style={{ gap: 12 }}>
        {intro.map((text) => (
          <Paragraph key={text} text={text} />
        ))}
      </View>
      {sections.map((section) => (
        <Card key={section.title} style={{ padding: 18, gap: 12 }}>
          <T size={18} weight="extra" style={{ lineHeight: 24 }}>
            {section.title}
          </T>
          {section.blocks.map((block, i) => (
            <BlockView key={i} block={block} />
          ))}
        </Card>
      ))}
      <Card style={{ padding: 18, gap: 12 }}>
        <T size={18} weight="extra" style={{ lineHeight: 24 }}>
          Contact
        </T>
        <Paragraph text={contact} />
        <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(`mailto:${CONTACT}`)} style={{ minHeight: 44, justifyContent: 'center' }}>
          <T size={16} weight="extra" color={colors.link}>
            {CONTACT}
          </T>
        </Pressable>
      </Card>
      <QuietLink label={other.label} to={other.to} />
    </Screen>
  );
}

function Paragraph({ text }: { text: string }) {
  return (
    <T size={15} weight="medium" style={{ lineHeight: 22 }}>
      {text}
    </T>
  );
}

function BlockView({ block }: { block: Block }) {
  const { colors } = useTheme();
  if (typeof block === 'string') return <Paragraph text={block} />;
  return (
    <View style={{ gap: 10 }}>
      {block.map((point) => (
        <View key={point} style={{ flexDirection: 'row', gap: 10 }}>
          <View style={{ width: 6, height: 6, borderRadius: 3, backgroundColor: colors.button, marginTop: 8 }} />
          <View style={{ flex: 1 }}>
            <Paragraph text={point} />
          </View>
        </View>
      ))}
    </View>
  );
}
