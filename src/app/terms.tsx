import { WordsPage } from '@/components/words-page';
import { INTRO, SECTIONS, UPDATED } from '@/lib/terms';

// The terms of service. Anyone can read them, signed in or not; the words live in src/lib/terms.ts.
export default function Terms() {
  return (
    <WordsPage
      title="Terms"
      updated={UPDATED}
      intro={INTRO}
      sections={SECTIONS}
      contact="Questions about these terms, or something to report? Write to us."
      other={{ label: 'Privacy policy', to: '/privacy' }}
    />
  );
}
