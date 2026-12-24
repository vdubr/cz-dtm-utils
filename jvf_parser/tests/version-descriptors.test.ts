/**
 * Popis verzí (#24 T6, R7): struktura XSD a načítač dat jsou v jednom
 * popisu `VERSION_DESCRIPTORS`, router z něj vybírá jádro parseru. Smyšlená
 * verze přidaná **jen do popisu** (router beze změny) projde správným jádrem.
 */
import { afterEach, describe, it, expect, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  JVF_VERSION_STRUCTURE,
  VERSION_DESCRIPTORS,
  allSupportedVersions,
  getEntityCatalog,
  isVersionDataLoaded,
  loadVersionData,
  parseJvfDtm,
  resolveDtmVersion,
  sniffVersionByStructure,
  structureOf,
  type VersionDescriptor,
} from '../src/index.js';

const ROOT = resolve(import.meta.dirname, '..');
const read = (path: string): string => readFileSync(resolve(ROOT, path), 'utf-8');
const XML_143 = read('samples/1.4.3/changeset-cimer.xml');
const XML_1502 = read('../jvf_viewer/public/fixtures/test_verze_1.5.0.2.xml');
const withVersion = (xml: string, v: string) => xml.replace(/(VerzeJVFDTM[^>]*>)\s*[^<\s]+/, `$1${v}`);

describe('VERSION_DESCRIPTORS — popis každé podporované verze', () => {
  it('každá verze má popis se strukturou z registru jvf-dtm-types', () => {
    expect(Object.keys(VERSION_DESCRIPTORS)).toEqual(allSupportedVersions());
    for (const v of allSupportedVersions()) expect(VERSION_DESCRIPTORS[v].structure).toBe(structureOf(v));
    expect(JVF_VERSION_STRUCTURE).toEqual({ '1.4.3': '1.4', '1.5.0.1': '1.5', '1.5.0.2': '1.5' });
    expect(structureOf('zxml-1.4.2.1')).toBe('1.4');
    expect(structureOf('zxml-1.5.1.6')).toBe('1.5');
    expect(structureOf('udm-2.1.1')).toBe('1.5');
    expect(structureOf('9.9.9')).toBeUndefined();
  });

  it('strukturní sniff vrací nejstarší verzi struktury (beze změny chování)', () => {
    expect(sniffVersionByStructure(XML_143)).toBe('1.4.3');
    expect(sniffVersionByStructure(XML_1502)).toBe('1.5.0.1');
    expect(sniffVersionByStructure('<x/>')).toBe('1.4.3');
  });
});

describe('smyšlená verze jen v popisu verze → router ji čte správným jádrem', () => {
  const descriptors = VERSION_DESCRIPTORS as Record<string, VersionDescriptor>;
  const added: string[] = [];
  const add = (v: string, d: VersionDescriptor) => {
    descriptors[v] = d;
    added.push(v);
  };
  afterEach(() => {
    for (const v of added.splice(0)) delete descriptors[v];
  });

  it('struktura 1.5 → jádro 1.5 (druhy záznamů Ins/Upd/…), data podle load', async () => {
    add('1.5.9.9', { structure: '1.5', load: VERSION_DESCRIPTORS['1.5.0.2'].load });
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const xml = withVersion(XML_1502, '1.5.9.9');
    expect(resolveDtmVersion(xml)).toBe('1.5.9.9');
    const dtm = parseJvfDtm(xml);
    expect(warn).not.toHaveBeenCalled();
    warn.mockRestore();
    expect(dtm.verze).toBe('1.5.9.9');
    const reference = parseJvfDtm(XML_1502);
    expect(dtm.objekty.length).toBe(reference.objekty.length);
    const kinds = dtm.objekty.flatMap((o) => o.zaznamy.map((z) => z.recordKind));
    expect(kinds).toEqual(reference.objekty.flatMap((o) => o.zaznamy.map((z) => z.recordKind)));
    expect(kinds.some((k) => k !== undefined)).toBe(true);
    // Data verze se načtou načítačem z popisu.
    expect(isVersionDataLoaded('1.5.9.9')).toBe(false);
    await loadVersionData('1.5.9.9');
    expect(Object.keys(getEntityCatalog('1.5.9.9'))).toHaveLength(393);
  });

  it('struktura 1.4 → jádro 1.4.3 (ZapisObjektu, bez druhů záznamů)', () => {
    add('1.4.9', { structure: '1.4', load: VERSION_DESCRIPTORS['1.4.3'].load });
    const xml = withVersion(XML_143, '1.4.9');
    const dtm = parseJvfDtm(xml);
    expect(dtm.verze).toBe('1.4.9');
    const reference = parseJvfDtm(XML_143);
    expect(dtm.objekty.map((o) => o.zaznamy.length)).toEqual(reference.objekty.map((o) => o.zaznamy.length));
    expect(dtm.objekty.flatMap((o) => o.zaznamy.map((z) => z.recordKind)).every((k) => k === undefined)).toBe(true);
    expect(dtm.objekty.flatMap((o) => o.zaznamy.map((z) => z.zapisObjektu))).toEqual(
      reference.objekty.flatMap((o) => o.zaznamy.map((z) => z.zapisObjektu))
    );
  });

  it('bez popisu je tatáž hlavička neznámá verze → strukturní odhad + varování', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(parseJvfDtm(withVersion(XML_1502, '1.5.9.9')).verze).toBe('1.5.0.1');
    expect(warn).toHaveBeenCalledOnce();
    warn.mockRestore();
  });
});
