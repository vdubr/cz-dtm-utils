/**
 * Příznak „zpětná vazba už odeslána“ v `localStorage` — jen datum odeslání,
 * žádné ID ani obsah odpovědi. Podle něj se skryje tlačítko Zpětná vazba nad
 * mapou (ve spouštěči a v O aplikaci zůstává). Úložiště může chybět — pak se
 * tlačítko chová jako bez odeslání.
 *
 * TODO (tasks/rucni-ukoly.md): po několika měsících v rámci releasu požádat
 * o novou zpětnou vazbu — příznak starší než daná doba ignorovat.
 */
const KEY = 'cz-dtm:feedback-sent';

/** Zapamatuje, že uživatel zpětnou vazbu odeslal. */
export function markFeedbackSent(now = Date.now()): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ at: now }));
  } catch {
    // bez úložiště se tlačítko příště ukáže znovu
  }
}

/** Odeslal uživatel v tomto prohlížeči zpětnou vazbu? */
export function hasSentFeedback(): boolean {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const v = JSON.parse(raw) as { at?: unknown };
    return typeof v.at === 'number';
  } catch {
    return false;
  }
}
