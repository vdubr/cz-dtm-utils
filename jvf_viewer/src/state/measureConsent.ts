/**
 * Souhlas s anonymním ID prohlížeče pro měření používání (rozpoznání
 * vracejícího se uživatele). Volba se ukládá v `localStorage` na
 * `CONSENT_VALID_MS` (12 měsíců) — pak se souhlasová lišta zeptá znovu.
 * Bez úložiště (anonymní okno, zakázaná data webu) volba chybí a měření
 * běží jako bez souhlasu (každé načtení stránky = anonymní přístup).
 */

export type ConsentChoice = 'granted' | 'denied';

const KEY = 'cz-dtm:measure-consent';

/** Platnost volby (12 měsíců). */
export const CONSENT_VALID_MS = 365 * 24 * 3600 * 1000;

interface StoredConsent {
  v: ConsentChoice;
  /** Čas volby (ms od epochy). */
  at: number;
}

/** Platná uložená volba, nebo `null` (žádná, vypršela, nečitelná). */
export function readConsent(now = Date.now()): ConsentChoice | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const c = JSON.parse(raw) as Partial<StoredConsent>;
    if ((c.v !== 'granted' && c.v !== 'denied') || typeof c.at !== 'number') return null;
    if (now - c.at > CONSENT_VALID_MS) return null;
    return c.v;
  } catch {
    return null;
  }
}

/** Uloží volbu; `false` = úložiště není k dispozici. */
export function writeConsent(choice: ConsentChoice, now = Date.now()): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify({ v: choice, at: now } satisfies StoredConsent));
    return true;
  } catch {
    return false;
  }
}
