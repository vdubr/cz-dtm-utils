/**
 * Průzkum „Zpětná vazba superjvf“ v PostHog Surveys — jediné místo s jeho ID
 * a ID otázek. Používá ho viewer (odeslání, `analytics.ts`) i přehled
 * `/analytics` (čtení odpovědí, `analytics-page/sync.ts`). Při novém průzkumu
 * nebo otázce v PostHogu měnit jen tady.
 */
export const FEEDBACK_SURVEY_ID = '01a24c40-598a-0000-ee4d-99b270140df3';

/** ID otázek podle pole formuláře. */
export const FEEDBACK_Q = {
  rating: 'ea08e889-4dfa-4a4d-8c2f-1beef8c5b2a8',
  text: 'b09f2a59-eac0-46ae-a88a-eb12c130610a',
  missing: '35be56d2-6a58-484c-8820-d5c9a3f74f7c',
  about: 'c85c3643-8429-44fa-90f9-956c0efb753c',
  email: '106c6e3f-7b9e-46ca-be7f-6c645e94e893',
} as const;

export type FeedbackField = keyof typeof FEEDBACK_Q;

/** Otázky v pořadí formuláře (text otázky jde s odpovědí do PostHogu). */
export const FEEDBACK_QUESTIONS: readonly { field: FeedbackField; question: string }[] = [
  { field: 'rating', question: 'Jak jste s aplikací spokojeni?' },
  { field: 'text', question: 'Slovní hodnocení' },
  { field: 'missing', question: 'Co vám v aplikaci chybí?' },
  { field: 'about', question: 'Kdo jsem a k čemu prohlížečku používám' },
  { field: 'email', question: 'Kontaktní e-mail (pokud chcete odpověď)' },
];
