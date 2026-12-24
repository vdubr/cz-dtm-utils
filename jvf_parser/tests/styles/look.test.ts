/**
 * Pořadí vzhledu prvku (`styles/look.ts`): dialekt → rozšíření číselníku →
 * Katalog DTM ČR — jediné místo pro viewer i export do CAD.
 *
 * Test shody hlídá, že `resolveLook` / `resolveRepresentativeLook` dávají pro
 * každý záznam ukázek stejný vzhled jako dřívější ruční složení řetězce
 * (viewer `dialectStyle.ts` + `jvfLayers.ts`, CAD `exportDxf`).
 */
import { describe, it, expect, vi, beforeAll } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { JvfDtm, ObjektovyTyp, ZaznamObjektu } from 'jvf-dtm-types';
import {
  getExtensionTable,
  getStyleTable,
  katalogLookToAppearance,
  labelForAttribute,
  listLookVariants,
  lookSourceOf,
  OTHER_VALUES_LABEL,
  parseJvfDtm,
  resolveAppearance,
  resolveExtensionAppearance,
  resolveKatalogAppearance,
  resolveKatalogLook,
  resolveKatalogRepresentativeAppearance,
  resolveKatalogRepresentativeLook,
  resolveKatalogVariantLooks,
  resolveLook,
  resolveRepresentativeAppearance,
  resolveRepresentativeLook,
  usesDialectStyle,
  type ResolvedLook,
} from '../../src/index.js';
import { UDM_STYLES } from '../../src/udm-2.1.1/generated/styles.js';
import { ZXML_STYLES } from '../../src/zxml-1.5.1.6/generated/styles.js';
import { loadAllVersionData } from '../loadAllVersionData.js';

beforeAll(loadAllVersionData);

const ROOT = resolve(import.meta.dirname, '../..');

function load(path: string): JvfDtm {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
  try {
    return parseJvfDtm(readFileSync(resolve(ROOT, path), 'utf-8'));
  } finally {
    warn.mockRestore();
  }
}

/** Ukázky všech modelů: čisté JVF 1.4.3 / 1.5.0.1, UDM, ŽXML 1.4.2.1 / 1.5.1.6. */
const SAMPLES = [
  'samples/1.4.3/ukazka_ZPS.xml',
  'samples/1.4.3/ukazka_DI.xml',
  'samples/1.4.3/ukazka_KI.xml',
  'samples/1.4.3/ukazka_OPL.xml',
  'samples/1.4.3/ukazka_GAD.xml',
  'samples/1.5.0.1/ukazkaZPS.jvf.xml',
  'samples/1.5.0.1/ukazka_TI.jvf.xml',
  '../jvf_viewer/public/fixtures/test_katalog_vzhled.xml',
  'samples/udm-2.1.1/udm_minimal.xml',
  'samples/udm-2.1.1/UDM_ukazka-1.xml',
  'samples/udm-2.1.1/udm_pontonovy_most.xml',
  'samples/udm-2.1.1/Vzornik_JVFUDM_02010100.xml',
  'samples/zxml-1.4.2.1/zxml-prvky-sz.xml',
  'samples/zxml-1.5.1.6/zxml_minimal.xml',
  'samples/zxml-1.5.1.6/zxml_nadrazi.xml',
  'samples/zxml-1.5.1.6/zxml_vzornik.xml',
];
const DTMS = new Map(SAMPLES.map((p) => [p, load(p)]));
const dtm = (p: string): JvfDtm => DTMS.get(p)!;

/**
 * Dřívější složení pořadí (před `resolveLook`) — přepis `exportDxf`
 * (`jvf_cad/src/export.ts`) a `resolveDialectLook` + `resolveStyleForZaznam`
 * vieweru. Slouží jen jako vzor pro test shody.
 */
function oldLook(version: string, ot: ObjektovyTyp, zaznam?: ZaznamObjektu): ResolvedLook | undefined {
  if (usesDialectStyle(version, ot)) {
    const appearance = resolveAppearance(getStyleTable(version)!, ot, zaznam);
    return appearance && { source: 'dialect', appearance };
  }
  const extensions = getExtensionTable(version);
  const ext = zaznam && extensions && resolveExtensionAppearance(extensions, ot, zaznam);
  if (ext) return { source: 'extension', appearance: ext };
  const look = resolveKatalogLook(ot, zaznam);
  return look && { source: 'katalog', look };
}

function oldRepresentativeLook(version: string, ot: ObjektovyTyp): ResolvedLook | undefined {
  if (usesDialectStyle(version, ot)) {
    const appearance = resolveRepresentativeAppearance(getStyleTable(version)!, ot);
    return appearance && { source: 'dialect', appearance };
  }
  const look = resolveKatalogRepresentativeLook(ot);
  return look && { source: 'katalog', look };
}

/** Vzhled pro CAD: dialekt / rozšíření rovnou, Katalog převodem. */
function cadAppearance(r: ResolvedLook | undefined) {
  if (!r) return undefined;
  return r.source === 'katalog' ? katalogLookToAppearance(r.look) : r.appearance;
}

const sources = (d: JvfDtm) =>
  new Set(d.objekty.flatMap((ot) => ot.zaznamy.map((z) => resolveLook(d.verze, ot, z)?.source)));

describe('resolveLook — zdroj vzhledu', () => {
  it('UDM: každý typ i záznam stylem dialektu', () => {
    const d = dtm('samples/udm-2.1.1/udm_minimal.xml');
    expect(d.verze).toBe('udm-2.1.1');
    expect(d.objekty.length).toBeGreaterThan(0);
    for (const ot of d.objekty) {
      expect(lookSourceOf(d.verze, ot)).toEqual({ source: 'dialect', hasExtension: false });
      expect(resolveLook(d.verze, ot)?.source).toBe('dialect');
      expect(resolveRepresentativeLook(d.verze, ot)?.source).toBe('dialect');
      for (const z of ot.zaznamy) expect(resolveLook(d.verze, ot, z)?.source).toBe('dialect');
    }
  });

  it('ŽXML: objekty SŽ (999…) stylem dialektu, objekty JVF Katalogem', () => {
    const d = dtm('samples/zxml-1.5.1.6/zxml_vzornik.xml');
    const sz = d.objekty.filter((ot) => ot.codeBase.startsWith('999'));
    const jvf = d.objekty.filter((ot) => !ot.codeBase.startsWith('999'));
    expect(sz.length).toBeGreaterThan(0);
    expect(jvf.length).toBeGreaterThan(0);
    for (const ot of sz) {
      expect(lookSourceOf(d.verze, ot).source).toBe('dialect');
      expect(resolveRepresentativeLook(d.verze, ot)?.source).toBe('dialect');
    }
    for (const ot of jvf) {
      expect(lookSourceOf(d.verze, ot).source).toBe('katalog');
      expect(resolveLook(d.verze, ot)?.source).toBe('katalog');
      expect(resolveRepresentativeLook(d.verze, ot)?.source).toBe('katalog');
    }
  });

  it('ŽXML: záznam objektu JVF s hodnotou z rozšíření SŽ → rozšíření, jiný záznam téhož typu → Katalog', () => {
    const d = dtm('samples/zxml-1.5.1.6/zxml_vzornik.xml');
    // Zařízení elektrické sítě (JVF) — ve vzorníku jen hodnoty z rozšíření SŽ
    // (kabelová rezerva, …); záznam téhož typu bez hodnoty atributu je druhý.
    const ot = d.objekty.find((o) => o.codeBase === '0100000101' && o.codeSuffix === '01');
    expect(ot, 'vzorník má zařízení elektrické sítě').toBeDefined();
    expect(lookSourceOf(d.verze, ot!)).toEqual({ source: 'katalog', hasExtension: true });
    const ext = ot!.zaznamy.find((z) => resolveLook(d.verze, ot!, z)?.source === 'extension')!;
    expect(ext).toBeDefined();
    const kat = { ...ext, attributes: { ...ext.attributes, TypZarizeniElektrickeSite: null } } as ZaznamObjektu;
    expect(resolveLook(d.verze, ot!, kat)?.source).toBe('katalog');
    expect(resolveLook(d.verze, ot!, ext)).toEqual({
      source: 'extension',
      appearance: resolveExtensionAppearance(getExtensionTable(d.verze)!, ot!, ext),
    });
    expect(resolveLook(d.verze, ot!, kat)).toEqual({ source: 'katalog', look: resolveKatalogLook(ot!, kat) });
    // Bez záznamu (vzhled typu) i reprezentativně rozšíření neplatí.
    expect(resolveLook(d.verze, ot!)?.source).toBe('katalog');
    expect(resolveRepresentativeLook(d.verze, ot!)?.source).toBe('katalog');
  });

  it('čisté JVF: vše Katalogem, bez rozšíření', () => {
    const d = dtm('samples/1.4.3/ukazka_ZPS.xml');
    expect(d.objekty.length).toBeGreaterThan(0);
    for (const ot of d.objekty) {
      expect(lookSourceOf(d.verze, ot)).toEqual({ source: 'katalog', hasExtension: false });
    }
    expect(sources(d)).toEqual(new Set(['katalog']));
  });
});

describe('resolveLook — shoda s dřívějším složením pořadí', () => {
  it.each(SAMPLES)('%s: každý záznam i typ', (path) => {
    const d = dtm(path);
    let zaznamy = 0;
    for (const ot of d.objekty) {
      expect(resolveLook(d.verze, ot)).toEqual(oldLook(d.verze, ot));
      expect(resolveRepresentativeLook(d.verze, ot)).toEqual(oldRepresentativeLook(d.verze, ot));
      for (const z of ot.zaznamy) {
        expect(resolveLook(d.verze, ot, z)).toEqual(oldLook(d.verze, ot, z));
        zaznamy++;
      }
    }
    expect(zaznamy).toBeGreaterThan(0);
  });

  it.each(SAMPLES)('%s: vzhled pro CAD shodný s dřívějším exportDxf', (path) => {
    const d = dtm(path);
    const styles = getStyleTable(d.verze);
    const extensions = getExtensionTable(d.verze);
    for (const ot of d.objekty) {
      const dialect = usesDialectStyle(d.verze, ot);
      expect(cadAppearance(resolveRepresentativeLook(d.verze, ot))).toEqual(
        dialect ? resolveRepresentativeAppearance(styles!, ot) : resolveKatalogRepresentativeAppearance(ot),
      );
      for (const z of ot.zaznamy) {
        expect(cadAppearance(resolveLook(d.verze, ot, z))).toEqual(
          dialect
            ? resolveAppearance(styles!, ot, z)
            : (extensions && resolveExtensionAppearance(extensions, ot, z)) || resolveKatalogAppearance(ot, z),
        );
      }
    }
  });

  it('ukázky pokrývají všechny tři zdroje', () => {
    const all = new Set([...DTMS.values()].flatMap((d) => [...sources(d)]));
    expect(all).toEqual(new Set(['dialect', 'extension', 'katalog']));
  });
});

describe('resolveLook — vynucená tabulka stylů (opts.styles, CAD)', () => {
  it('platí pro všechny typy a vypíná rozšíření číselníků', () => {
    for (const [path, styles] of [
      ['samples/1.4.3/ukazka_ZPS.xml', UDM_STYLES],
      ['samples/zxml-1.5.1.6/zxml_vzornik.xml', ZXML_STYLES],
      ['samples/zxml-1.5.1.6/zxml_vzornik.xml', UDM_STYLES],
    ] as const) {
      const d = dtm(path);
      const opts = { styles };
      for (const ot of d.objekty) {
        expect(lookSourceOf(d.verze, ot, opts)).toEqual({ source: 'dialect', hasExtension: false });
        const rep = resolveRepresentativeAppearance(styles, ot);
        expect(resolveRepresentativeLook(d.verze, ot, opts)).toEqual(rep && { source: 'dialect', appearance: rep });
        for (const z of ot.zaznamy) {
          // Typ mimo tabulku nemá vzhled (CAD kreslí barvou hladiny), ne Katalog.
          const app = resolveAppearance(styles, ot, z);
          expect(resolveLook(d.verze, ot, z, opts)).toEqual(app && { source: 'dialect', appearance: app });
        }
      }
    }
  });
});

describe('listLookVariants — varianty legendy ve stejném pořadí zdrojů', () => {
  const UDM = 'udm-2.1.1';
  const ZXML = 'zxml-1.5.1.6';
  const katalogOf = (o: { codeBase: string; codeSuffix: string }) =>
    resolveKatalogVariantLooks(o).map((v) => ({ value: v.value, look: { source: 'katalog', look: v.look } }));

  it('typ kreslený dialektem: jen varianty stylu dialektu (sloučené se základem)', () => {
    const [code, style] = Object.entries(UDM_STYLES).find(([, s]) => (s.rules?.length ?? 0) > 0)!;
    const [codeBase, codeSuffix] = code.split('-') as [string, string];
    const variants = listLookVariants(UDM, { codeBase, codeSuffix });
    expect(variants.length).toBeGreaterThan(0);
    expect(variants.every((v) => v.look?.source === 'dialect')).toBe(true);
    const rule = style.rules![0]!;
    const [value, app] = Object.entries(rule.values)[0]!;
    const hit = variants.find((v) => v.value === (labelForAttribute(rule.attr, value, UDM) ?? value));
    expect(hit?.look).toEqual({ source: 'dialect', appearance: { ...style.base, ...app } });
  });

  it('čisté JVF: varianty Katalogu, bez rozšíření', () => {
    const otKat = { codeBase: '0100000095', codeSuffix: '01' }; // podpěrné zařízení
    expect(listLookVariants('1.4.3', otKat)).toEqual(katalogOf(otKat));
    expect(listLookVariants('1.4.3', otKat).length).toBeGreaterThan(1);
  });

  it('ŽXML objekt JVF: varianty Katalogu, za nimi rozšíření SŽ (bez slučování se základem)', () => {
    const o = { codeBase: '0100000101', codeSuffix: '01' }; // zařízení elektrické sítě
    const katalog = katalogOf(o);
    const variants = listLookVariants(ZXML, o);
    expect(katalog.length).toBeGreaterThan(0);
    expect(variants.slice(0, katalog.length)).toEqual(katalog);
    const ext = variants.slice(katalog.length);
    const rule = getExtensionTable(ZXML)!['0100000101-01']!.rules![0]!;
    expect(ext.map((v) => v.look)).toEqual(
      Object.values(rule.values).map((appearance) => ({ source: 'extension', appearance })),
    );
    expect(variants.some((v) => v.value === OTHER_VALUES_LABEL)).toBe(false);
  });

  it('ŽXML objekt JVF s jediným vzhledem Katalogu: „ostatní hodnoty" (reprezentativní) + rozšíření', () => {
    const code = Object.keys(getExtensionTable(ZXML)!).find((k) => {
      const [codeBase, codeSuffix] = k.split('-') as [string, string];
      return resolveKatalogVariantLooks({ codeBase, codeSuffix }).length === 0;
    })!;
    const [codeBase, codeSuffix] = code.split('-') as [string, string];
    const o = { codeBase, codeSuffix };
    const variants = listLookVariants(ZXML, o);
    expect(variants[0]).toEqual({ value: OTHER_VALUES_LABEL, look: resolveRepresentativeLook(ZXML, o) });
    expect(variants.slice(1).every((v) => v.look?.source === 'extension')).toBe(true);
  });

  it('výsledek je v mezipaměti (stejné pole pro verzi a kód)', () => {
    const o = { codeBase: '0100000101', codeSuffix: '01' };
    expect(listLookVariants(ZXML, o)).toBe(listLookVariants(ZXML, o));
  });
});

describe('katalogLookToAppearance', () => {
  it('převádí Katalog shodně s resolveKatalogAppearance (bez lineSvg / ticksMm)', () => {
    const d = dtm('../jvf_viewer/public/fixtures/test_katalog_vzhled.xml');
    for (const ot of d.objekty) {
      for (const z of ot.zaznamy) {
        const look = resolveKatalogLook(ot, z);
        if (!look) continue;
        const app = katalogLookToAppearance(look);
        expect(app).toEqual(resolveKatalogAppearance(ot, z));
        expect(app).not.toHaveProperty('lineSvg');
        expect(app).not.toHaveProperty('ticksMm');
      }
    }
  });
});
