import { WordsPage } from '@/components/words-page';
import { INTRO, SECTIONS, UPDATED } from '@/lib/privacy';

// The privacy policy. Anyone can read it, signed in or not; the words live in src/lib/privacy.ts.
export default function Privacy() {
  return (
    <WordsPage
      title="Privacy"
      updated={UPDATED}
      intro={INTRO}
      sections={SECTIONS}
      contact="Questions about this page or about your information? Write to us."
      other={{ label: 'Terms of service', to: '/terms' }}
    />
  );
}
