/**
 * Zkratky krajů pro ID uživatele v /analytics (`HK-3`). Klíč = kód kraje
 * ISO 3166-2:CZ bez předpony, jak ho vrací GeoIP PostHogu
 * (`$geoip_subdivision_1_code`, např. `52`).
 */
export const REGION_ABBR: Record<string, string> = {
  '10': 'PHA', // Hlavní město Praha
  '20': 'STC', // Středočeský
  '31': 'CB', // Jihočeský
  '32': 'PLZ', // Plzeňský
  '41': 'KV', // Karlovarský
  '42': 'UL', // Ústecký
  '51': 'LIB', // Liberecký
  '52': 'HK', // Královéhradecký
  '53': 'PCE', // Pardubický
  '63': 'JI', // Vysočina
  '64': 'BRN', // Jihomoravský
  '71': 'OL', // Olomoucký
  '72': 'ZL', // Zlínský
  '80': 'OVA', // Moravskoslezský
};

/** Celé názvy krajů pro tooltip. */
export const REGION_NAME: Record<string, string> = {
  '10': 'Praha', '20': 'Středočeský kraj', '31': 'Jihočeský kraj', '32': 'Plzeňský kraj',
  '41': 'Karlovarský kraj', '42': 'Ústecký kraj', '51': 'Liberecký kraj', '52': 'Královéhradecký kraj',
  '53': 'Pardubický kraj', '63': 'Kraj Vysočina', '64': 'Jihomoravský kraj', '71': 'Olomoucký kraj',
  '72': 'Zlínský kraj', '80': 'Moravskoslezský kraj',
};

/**
 * Předpona ID uživatele z polohy `země:kraj` (`CZ:52` → `HK`): v ČR zkratka
 * kraje (neznámý kraj = `CZ`), v cizině kód země (`SK`), bez polohy `XX`.
 */
export function regionPrefix(geo: string | undefined): string {
  const [country = '', sub = ''] = (geo ?? '').split(':');
  if (country === 'CZ') return REGION_ABBR[sub] ?? 'CZ';
  return /^[A-Z]{2}$/.test(country) ? country : 'XX';
}

/** Popis polohy do tooltipu (`Královéhradecký kraj`, `SK`, `neznámá poloha`). */
export function regionLabel(geo: string | undefined): string {
  const [country = '', sub = ''] = (geo ?? '').split(':');
  if (country === 'CZ') return REGION_NAME[sub] ?? 'Česko (kraj neznámý)';
  return country || 'neznámá poloha';
}
