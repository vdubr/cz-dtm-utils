/**
 * Data verzí datového modelu ve vieweru (katalog entit, číselníky, styly
 * dialektu) — **jediné místo, kde viewer čeká na jejich načtení** (#24 R5).
 *
 * `jvf-parser` má v hlavním souboru jen data 1.4.3; ostatní verze stahuje
 * až na požádání (`loadVersionData`). Čtenáři ve vieweru (popisky číselníků,
 * legenda, vzhled 2D / 3D, export do CAD) jsou synchronní — proto se data
 * načtou předem:
 *   - při načtení souboru (`ingestXml`, verze souboru) před jeho zobrazením,
 *   - při změně aktivní verze (start aplikace, přepnutí režimu) na pozadí
 *     a legenda na ně před vykreslením počká.
 */
import { formatVersionLabel, isVersionDataLoaded, loadVersionData } from 'jvf-parser';

export { isVersionDataLoaded };

/**
 * Selhání stažení dat verze (síť) — zpráva je pro uživatele. Prohlížeč si
 * neúspěšný dynamický import modulu pamatuje až do obnovení stránky, proto
 * rada „obnovte stránku", ne „zkuste znovu".
 */
export class VersionDataError extends Error {
  constructor(readonly version: string, cause: unknown) {
    super(
      `Nepodařilo se stáhnout data verze ${formatVersionLabel(version)} (katalog objektů, číselníky a vzhled). ` +
        'Zkontrolujte připojení k internetu a obnovte stránku.',
      { cause }
    );
    this.name = 'VersionDataError';
  }
}

/**
 * Počká na data verze (opakované volání je levné, souběžná sdílí jedno
 * stažení). Selhání → `VersionDataError`; další volání to zkusí znovu
 * (v prohlížeči ale neúspěšný import modulu zůstává neúspěšný do obnovení
 * stránky).
 */
export async function ensureVersionData(version: string): Promise<void> {
  if (isVersionDataLoaded(version)) return;
  try {
    await loadVersionData(version);
  } catch (err) {
    throw new VersionDataError(version, err);
  }
}

/**
 * Načte data verze na pozadí (aktivní verze po startu / přepnutí režimu),
 * aby legenda nemusela čekat. Chyba se jen zaloguje — ohlásí ji až místo,
 * které data potřebuje (`ensureVersionData`).
 */
export function prefetchVersionData(version: string): void {
  ensureVersionData(version).catch((err: unknown) => console.warn('[versionData]', err));
}
