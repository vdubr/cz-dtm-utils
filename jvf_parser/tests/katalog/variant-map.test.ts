/**
 * Mapa variant Katalogu (`variantAttrMap.ts`) proti číselníkům každé verze
 * (#24 T8). Mapa je generovaná jen z 1.4.3
 * (`scripts/katalog/build-variant-map.ts`), ale `katalog/resolve.ts` ji
 * používá pro záznamy všech verzí. Pro každou verzi a každou položku
 * `VARIANT_ATTR`, jejíž `codeBase` je v katalogu verze, se ověří:
 *   - `attrName` je mezi atributy entity (`specificAttrs`),
 *   - každý klíč `valueToVariantIndex` je hodnotou číselníku `attrName`
 *     verze (`getEnumLabels(verze)[attrName]`),
 *   - popisek hodnoty je stejný jako v 1.4.3, ze které mapa vznikla (jinak
 *     by kód mohl v jiné verzi znamenat něco jiného).
 * Nesoulad se **neopravuje potichu** — dnešní stav hlídají seznamy známých
 * výjimek níže (nová i zmizelá výjimka test shodí).
 */
import { beforeAll, describe, it, expect } from 'vitest';
import {
  KATALOG_VARIANT_ATTR,
  allSupportedVersions,
  getEntityCatalog,
  getEnumLabels,
  loadVersionData,
} from '../../src/index.js';

const VERSIONS = allSupportedVersions();

beforeAll(async () => {
  await Promise.all(VERSIONS.map((v) => loadVersionData(v)));
});

/** Položky mapy, jejichž `codeBase` má katalog verze. */
function covered(version: string): [string, (typeof KATALOG_VARIANT_ATTR)[string]][] {
  const codes = new Set(Object.values(getEntityCatalog(version)).map((e) => e.codeBase));
  return Object.entries(KATALOG_VARIANT_ATTR).filter(([code]) => codes.has(code));
}

/** Nesoulad: `kód (element) | atribut | hodnota | druh`. */
function mismatches(version: string): string[] {
  const catalog = Object.values(getEntityCatalog(version));
  const labels = getEnumLabels(version);
  const out: string[] = [];
  for (const [codeBase, map] of covered(version)) {
    for (const e of catalog.filter((x) => x.codeBase === codeBase)) {
      if (!e.specificAttrs.includes(map.attrName)) {
        out.push(`${codeBase}-${e.codeSuffix} ${e.elementName} | ${map.attrName} | – | atribut chybí`);
      }
    }
    const values = labels[map.attrName];
    if (!values) {
      out.push(`${codeBase} | ${map.attrName} | – | číselník chybí`);
      continue;
    }
    for (const value of Object.keys(map.valueToVariantIndex)) {
      if (!(value in values)) out.push(`${codeBase} | ${map.attrName} | ${value} | hodnota chybí`);
    }
  }
  return out;
}

/** Popisky hodnot mapy odlišné od 1.4.3: `kód | atribut | hodnota | "1.4.3" → "verze"`. */
function labelChanges(version: string): string[] {
  const base = getEnumLabels('1.4.3');
  const labels = getEnumLabels(version);
  const out: string[] = [];
  for (const [codeBase, map] of covered(version)) {
    for (const value of Object.keys(map.valueToVariantIndex)) {
      const was = base[map.attrName]?.[value];
      const now = labels[map.attrName]?.[value];
      if (now !== undefined && now !== was) out.push(`${codeBase} | ${map.attrName} | ${value} | "${was}" → "${now}"`);
    }
  }
  return out;
}

/** Známé nesoulady atributů a hodnot (stav 2026-12-24): žádné. */
const KNOWN_MISMATCHES: Record<string, readonly string[]> = {
  '1.4.3': [],
  '1.5.0.1': [],
  '1.5.0.2': [],
  'udm-2.1.1': [],
  'zxml-1.4.2.1': [],
  'zxml-1.5.1.6': [],
};

/**
 * Známé změny popisků (stav 2026-12-24) — jen formulace, význam hodnoty
 * stejný, varianta Katalogu tedy sedí. Nález pro uživatele, ne pokyn
 * přepsat symbologii.
 */
const NEZJISTENO = '0100000004 | KategoriePozemniKomunikace | 99 | "nezjištěno/neurčeno" → "nezjištěno"';
const KNOWN_LABEL_CHANGES: Record<string, readonly string[]> = {
  '1.4.3': [],
  '1.5.0.1': [NEZJISTENO],
  '1.5.0.2': [NEZJISTENO],
  'udm-2.1.1': [
    NEZJISTENO,
    '0100000336 | TypObjektuVodovodniSite | 5 | "šachta vodovodní sítě" → "šachta vodovodní sítě (bez rozlišení)"',
  ],
  'zxml-1.4.2.1': [],
  'zxml-1.5.1.6': [NEZJISTENO],
};

describe('VARIANT_ATTR × číselníky verzí', () => {
  it('mapa variant pokrývá jen objekty katalogu 1.4.3 (ze kterého vzniká)', () => {
    const codes = new Set(Object.values(getEntityCatalog('1.4.3')).map((e) => e.codeBase));
    expect(Object.keys(KATALOG_VARIANT_ATTR).length).toBe(37);
    expect(Object.keys(KATALOG_VARIANT_ATTR).filter((c) => !codes.has(c))).toEqual([]);
  });

  it.each(VERSIONS)('%s: kontrola prochází všech 37 položek mapy (187 hodnot)', (v) => {
    const c = covered(v);
    expect(c.length).toBe(37);
    expect(c.reduce((n, [, m]) => n + Object.keys(m.valueToVariantIndex).length, 0)).toBe(187);
  });

  it.each(VERSIONS)('%s: atribut entity a hodnoty číselníku odpovídají mapě', (v) => {
    expect(mismatches(v)).toEqual(KNOWN_MISMATCHES[v]);
  });

  it.each(VERSIONS)('%s: popisky hodnot mapy jako v 1.4.3 (známé změny formulace)', (v) => {
    expect(labelChanges(v)).toEqual(KNOWN_LABEL_CHANGES[v]);
  });
});
