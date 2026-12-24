/**
 * Integrita katalogů entit proti XSD pro verze 1.5.0.1, 1.5.0.2 a obě verze
 * ŽXML (#24 T7) — zobecnění `tests/1.5.0.1/entities/catalog-integrity.test.ts`.
 *
 * Fakta se nezávisle na generátoru (regexem nad textem XSD) odvodí z každého
 * objektového XSD (`docs/<verze>/xsd/objekty`, u ŽXML i `objekty_sz`)
 * a porovnají s katalogem verze (`getEntityCatalog`): počet položek
 * = počet XSD, a u každé položky `codeBase`, `codeSuffix`, `geomType`
 * (u ŽXML 1.5.1.6 i `objektovyKod`, u objektů SŽ původ `zxml`).
 */
import { beforeAll, describe, it, expect } from 'vitest';
import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { getEntityCatalog, loadVersionData, type JvfVersion } from '../src/index.js';

const DOCS = resolve(import.meta.dirname, '../docs');

interface XsdFacts {
  file: string;
  elementName: string;
  codeBase: string;
  codeSuffix: string;
  geomType: string | undefined;
  objektovyKod: string | undefined;
}

/** Geometrie 1.5.x: typ elementu `GeometrieObjektu` (první výskyt = Ins). */
const GEOM_TYPE_TO_KIND: Record<string, string> = {
  GeometrieObjektuBod2DType: 'point',
  GeometrieObjektuBod3DType: 'point',
  GeometrieObjektuLinie2DType: 'curve',
  GeometrieObjektuLinie3DType: 'curve',
  GeometrieObjektuPlocha2DDTIType: 'surface',
  GeometrieObjektuPlocha3DDTIType: 'surface',
  GeometrieObjektuPlochaZPSType: 'surface+multiCurve',
};

/**
 * Text elementu `GeometrieObjektu` (1.4.x, geometrie inline) — po jeho
 * uzavírací značku, aby se nezapočetly další elementy (např. `OblastObjektuKI`).
 */
function geometryBlock(text: string): string | undefined {
  const start = text.search(/<xs:element\s+name="GeometrieObjektu"[^/>]*>/);
  if (start < 0) return undefined;
  const tag = /<xs:element\b[^>]*?(\/?)>|<\/xs:element>/g;
  tag.lastIndex = start;
  let depth = 0;
  for (let m = tag.exec(text); m; m = tag.exec(text)) {
    if (m[0].startsWith('</')) depth--;
    else if (m[1] !== '/') depth++;
    if (depth === 0) return text.slice(start, m.index + m[0].length);
  }
  return undefined;
}

/** Druh geometrie z inline `gml:*Property` (1.4.x). */
function geomKindInline(block: string): string {
  const surface = block.includes('gml:surfaceProperty');
  const multiCurve = block.includes('gml:multiCurveProperty');
  if (surface && multiCurve) return 'surface+multiCurve';
  if (surface) return 'surface';
  if (block.includes('gml:curveProperty') || multiCurve) return 'curve';
  return 'point';
}

function parseXsdFacts(file: string, text: string): XsdFacts | null {
  const root = text.match(/<xs:element\s+name="([^"]+)"\s+type="[^"]+"\s*\/>/);
  const codeBase = text.match(/name="code_base"[^>]*fixed="([^"]+)"/);
  const codeSuffix = text.match(/name="code_suffix"[^>]*fixed="([^"]+)"/);
  if (!root || !codeBase) return null;
  const typed = text.match(/name="GeometrieObjektu"[^>]*\stype="cmn:([^"]+)"/);
  const block = typed ? undefined : geometryBlock(text);
  return {
    file,
    elementName: root[1]!,
    codeBase: codeBase[1]!,
    codeSuffix: codeSuffix?.[1] ?? '',
    geomType: typed ? GEOM_TYPE_TO_KIND[typed[1]!] : block ? geomKindInline(block) : undefined,
    objektovyKod: text.match(/name="ObjektovyKod"[^>]*fixed="([^"]+)"/)?.[1],
  };
}

function xsdFacts(dir: string): XsdFacts[] {
  return readdirSync(dir)
    .filter((f) => f.endsWith('.xsd'))
    .sort()
    .map((f) => parseXsdFacts(f, readFileSync(join(dir, f), 'utf-8')) ?? { file: f } as XsdFacts);
}

interface VersionCase {
  version: JvfVersion;
  /** Očekávaný počet XSD: objekty JVF (+ objekty SŽ u ŽXML). */
  jvf: number;
  sz?: number;
}

const CASES: VersionCase[] = [
  { version: '1.5.0.1', jvf: 393 },
  { version: '1.5.0.2', jvf: 393 },
  { version: 'zxml-1.4.2.1', jvf: 357, sz: 136 },
  { version: 'zxml-1.5.1.6', jvf: 372, sz: 141 },
];

beforeAll(async () => {
  await Promise.all(CASES.map((c) => loadVersionData(c.version)));
});

describe.each(CASES)('katalog $version × XSD', ({ version, jvf, sz }) => {
  const xsd = resolve(DOCS, version, 'xsd');
  const jvfFacts = xsdFacts(join(xsd, 'objekty'));
  const szFacts = sz === undefined ? [] : xsdFacts(join(xsd, 'objekty_sz'));
  const all = [...jvfFacts, ...szFacts];

  it(`počet položek = počet objektových XSD (${jvf}${sz ? ` + ${sz} SŽ` : ''})`, () => {
    expect(jvfFacts.length).toBe(jvf);
    expect(szFacts.length).toBe(sz ?? 0);
    expect(new Set(all.map((f) => f.elementName)).size).toBe(all.length);
    expect(Object.keys(getEntityCatalog(version)).length).toBe(all.length);
  });

  it('každá položka: codeBase / codeSuffix / geomType (a objektovyKod) odpovídá XSD', () => {
    const catalog = getEntityCatalog(version);
    const mismatches: string[] = [];
    for (const f of all) {
      if (!f.elementName) {
        mismatches.push(`${f.file}: nešlo naparsovat`);
        continue;
      }
      const e = catalog[f.elementName];
      if (!e) {
        mismatches.push(`${f.file}: chybí v katalogu (${f.elementName})`);
        continue;
      }
      if (e.codeBase !== f.codeBase) mismatches.push(`${f.elementName}: codeBase ${e.codeBase} ≠ ${f.codeBase}`);
      if (e.codeSuffix !== f.codeSuffix) mismatches.push(`${f.elementName}: codeSuffix ${e.codeSuffix} ≠ ${f.codeSuffix}`);
      if (!f.geomType) mismatches.push(`${f.file}: geometrie v XSD nerozpoznána`);
      else if (e.geomType !== f.geomType) mismatches.push(`${f.elementName}: geomType ${e.geomType} ≠ ${f.geomType}`);
      if (f.objektovyKod !== undefined && e.objektovyKod !== f.objektovyKod) {
        mismatches.push(`${f.elementName}: objektovyKod ${e.objektovyKod} ≠ ${f.objektovyKod}`);
      }
    }
    expect(mismatches).toEqual([]);
  });

  if (sz !== undefined) {
    it('objekty SŽ (objekty_sz) mají původ zxml a kód 999…', () => {
      const catalog = getEntityCatalog(version);
      const bad = szFacts.filter((f) => catalog[f.elementName]?.origin !== 'zxml' || !f.codeBase.startsWith('999'));
      expect(bad.map((f) => f.elementName)).toEqual([]);
    });
  }
});
