/**
 * Normalizace a porovnání textu pro hledání (bez rozlišení velikosti písmen
 * a diakritiky) — panel vrstev, legenda, filtr atributu i Přehled prvků.
 * Bez DOM, aby ho mohly použít i čisté moduly ve `state/`.
 */

/** Text pro hledání bez rozlišení velikosti písmen a diakritiky. */
export function normalizeSearch(s: string): string {
  return s.toLocaleLowerCase('cs').normalize('NFD').replace(/\p{Diacritic}/gu, '');
}

/** Obsahuje některý z textů hledaný výraz (`query` už normalizovaný přes `normalizeSearch`)? */
export function matchesSearch(query: string, ...texts: (string | undefined)[]): boolean {
  return texts.some((t) => t !== undefined && normalizeSearch(t).includes(query));
}
