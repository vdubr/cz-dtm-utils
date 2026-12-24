/**
 * Líné načítání dat verzí (#24 T3, R2–R4): bez `loadVersionData` jsou
 * v mezipaměti jen data 1.4.3, čtenáři nenačtené verze vyhodí chybu (R3),
 * po načtení vrací data. Soubor záměrně **nenačítá** data předem (Vitest
 * izoluje moduly po souborech — mezipaměť začíná prázdná).
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  getBooleanAttrs,
  getEntityCatalog,
  getEnumLabels,
  getExtensionTable,
  getStyleTable,
  isVersionDataLoaded,
  labelForAttribute,
  listLookVariants,
  loadVersionData,
  parseJvfDtm,
  parseJvfDtmWithData,
  resolveLook,
  usesDialectStyle,
} from '../src/index.js';
import { VERSION_DATA_LOADERS, type VersionData } from '../src/versionData.js';

const ROOT = resolve(import.meta.dirname, '..');
const sample = (v: string, name: string): string => readFileSync(resolve(ROOT, `samples/${v}`, name), 'utf-8');
const ERR = (v: string) => `jvf-parser: data verze ${v} nejsou načtena — zavolej loadVersionData()`;
const SZ = { codeBase: '9990000150', codeSuffix: '02' };

describe('data verzí — líné načítání', () => {
  it('1.4.3 je načtená vždy (R4), čisté JVF styly nepotřebuje', () => {
    expect(isVersionDataLoaded('1.4.3')).toBe(true);
    expect(Object.keys(getEntityCatalog('1.4.3')).length).toBeGreaterThan(300);
    expect(labelForAttribute('UrovenUmisteniObjektuZPS', 0)).toBe('na povrchu');
    // Neznámá verze JVF → DEFAULT_VERSION (1.4.3) — načtená.
    expect(isVersionDataLoaded('9.9.9')).toBe(true);
    // Styly čistého JVF neexistují — odpověď nezávisí na načtení dat.
    expect(isVersionDataLoaded('1.5.0.2')).toBe(false);
    expect(getStyleTable('1.5.0.2')).toBeUndefined();
    expect(getExtensionTable('1.5.0.1')).toBeUndefined();
  });

  it('nenačtená verze: synchronní čtenáři vyhodí chybu (R3), ne data jiné verze', () => {
    const v = 'zxml-1.5.1.6';
    expect(isVersionDataLoaded(v)).toBe(false);
    expect(() => getEntityCatalog(v)).toThrow(ERR(v));
    expect(() => getEnumLabels(v)).toThrow(ERR(v));
    expect(() => getBooleanAttrs(v)).toThrow(ERR(v));
    expect(() => labelForAttribute('NeexistujiciAtribut', 1, v)).toThrow(ERR(v));
    expect(() => getStyleTable(v)).toThrow(ERR(v));
    expect(() => getExtensionTable(v)).toThrow(ERR(v));
    expect(() => usesDialectStyle(v, SZ)).toThrow(ERR(v));
    expect(() => resolveLook(v, SZ)).toThrow(ERR(v));
    expect(() => listLookVariants(v, SZ)).toThrow(ERR(v));
    // Neznámá verze dialektu se hlásí vyřešeným id (nejnovější verze).
    expect(() => getEntityCatalog('zxml-9.9')).toThrow(ERR('zxml-1.5.1.6'));
    expect(() => getEntityCatalog('1.5.0.1')).toThrow(ERR('1.5.0.1'));
  });

  it('loadVersionData: po načtení čtenáři vrací data verze; souběžná volání sdílí jedno načtení', async () => {
    const v = 'zxml-1.5.1.6';
    const a = loadVersionData(v);
    const b = loadVersionData('zxml-9.9'); // neznámá → stejná verze
    expect(b).toBe(a);
    await Promise.all([a, b]);
    expect(isVersionDataLoaded(v)).toBe(true);
    expect(isVersionDataLoaded('zxml-9.9')).toBe(true);
    expect(Object.keys(getEntityCatalog(v)).length).toBeGreaterThan(400);
    expect(getStyleTable(v)?.['9990000150-02']).toBeDefined();
    expect(usesDialectStyle(v, SZ)).toBe(true);
    expect(labelForAttribute('NeexistujiciAtribut', 1, v)).toBeUndefined();
    // Druhá verze ŽXML má vlastní katalog — ještě není načtená.
    expect(isVersionDataLoaded('zxml-1.4.2.1')).toBe(false);
    await loadVersionData('zxml-1.4.2.1');
    expect(getStyleTable('zxml-1.4.2.1')).toBe(getStyleTable(v));
    await expect(loadVersionData(v)).resolves.toBeUndefined();
  });

  it('parseJvfDtmWithData: naparsuje a počká na data verze souboru', async () => {
    const xml = sample('udm-2.1.1', 'udm_minimal.xml');
    expect(isVersionDataLoaded('udm-2.1.1')).toBe(false);
    // Parsování samo data verze nepotřebuje.
    expect(parseJvfDtm(xml).verze).toBe('udm-2.1.1');
    const dtm = await parseJvfDtmWithData(xml);
    expect(dtm.verze).toBe('udm-2.1.1');
    expect(isVersionDataLoaded('udm-2.1.1')).toBe(true);
    expect(getEntityCatalog(dtm.verze)).toBeDefined();
  });

  it('selhání načtení (síť): Promise se odmítne, verze zůstane nenačtená a další volání to zkusí znovu', async () => {
    const loaders = VERSION_DATA_LOADERS as Record<string, () => Promise<VersionData>>;
    const original = loaders['1.5.0.1']!;
    loaders['1.5.0.1'] = () => Promise.reject(new Error('Failed to fetch dynamically imported module'));
    try {
      await expect(loadVersionData('1.5.0.1')).rejects.toThrow('Failed to fetch');
      expect(isVersionDataLoaded('1.5.0.1')).toBe(false);
      expect(() => getEntityCatalog('1.5.0.1')).toThrow(ERR('1.5.0.1'));
    } finally {
      loaders['1.5.0.1'] = original;
    }
    await loadVersionData('1.5.0.1');
    expect(Object.keys(getEntityCatalog('1.5.0.1'))).toHaveLength(393);
  });
});
