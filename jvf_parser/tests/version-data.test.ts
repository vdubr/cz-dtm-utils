/**
 * Čtení dat verzí (katalog, číselníky, booleany, styly, rozšíření) — jistota
 * chování před líným načítáním dat verzí (#24 T2). Každá podporovaná verze
 * vrací vlastní neprázdná data; neznámá verze spadne na nejnovější verzi
 * téhož dialektu, u JVF na `DEFAULT_VERSION`.
 */
import { describe, it, expect, beforeAll } from 'vitest';
import {
  DEFAULT_VERSION,
  allSupportedVersions,
  dialectOf,
  getBooleanAttrs,
  getEntityCatalog,
  getEnumLabels,
  getExtensionTable,
  getStyleTable,
  labelForAttribute,
  usesDialectStyle,
} from '../src/index.js';
import { loadAllVersionData } from './loadAllVersionData.js';

beforeAll(loadAllVersionData);

const VERSIONS = allSupportedVersions();

describe('data verzí — každá podporovaná verze', () => {
  it('registr má šest verzí', () => {
    expect(VERSIONS).toEqual(['1.4.3', '1.5.0.1', '1.5.0.2', 'udm-2.1.1', 'zxml-1.4.2.1', 'zxml-1.5.1.6']);
  });

  it.each(VERSIONS)('%s: katalog, číselníky a booleany jsou neprázdné', (v) => {
    const catalog = getEntityCatalog(v);
    expect(Object.keys(catalog).length).toBeGreaterThan(300);
    for (const meta of Object.values(catalog).slice(0, 5)) {
      expect(meta.codeBase).toMatch(/^\d+$/);
    }
    expect(Object.keys(getEnumLabels(v)).length).toBeGreaterThan(50);
    expect(getBooleanAttrs(v).size).toBeGreaterThan(0);
  });

  it.each(VERSIONS)('%s: styly jen u dialektu, rozšíření číselníků jen u ŽXML', (v) => {
    const dialect = dialectOf(v)?.id;
    const styles = getStyleTable(v);
    const extensions = getExtensionTable(v);
    if (dialect) expect(Object.keys(styles ?? {}).length).toBeGreaterThan(0);
    else expect(styles).toBeUndefined();
    if (dialect === 'zxml') expect(Object.keys(extensions ?? {}).length).toBeGreaterThan(0);
    else expect(extensions).toBeUndefined();
  });

  it('každá verze má vlastní katalog a číselníky (1.5.0.1 ≠ 1.5.0.2, ŽXML 1.4.2.1 ≠ 1.5.1.6)', () => {
    const catalogs = new Set(VERSIONS.map((v) => getEntityCatalog(v)));
    const labels = new Set(VERSIONS.map((v) => getEnumLabels(v)));
    expect(catalogs.size).toBe(VERSIONS.length);
    expect(labels.size).toBe(VERSIONS.length);
  });

  it('obě verze ŽXML sdílí jednu tabulku stylů i rozšíření', () => {
    expect(getStyleTable('zxml-1.4.2.1')).toBe(getStyleTable('zxml-1.5.1.6'));
    expect(getExtensionTable('zxml-1.4.2.1')).toBe(getExtensionTable('zxml-1.5.1.6'));
    expect(getStyleTable('udm-2.1.1')).not.toBe(getStyleTable('zxml-1.5.1.6'));
  });

  it('usesDialectStyle: UDM kreslí i objekty JVF, ŽXML jen objekty SŽ, JVF nikdy', () => {
    const budovaHranice = { codeBase: '0100000299', codeSuffix: '02' };
    expect(usesDialectStyle('udm-2.1.1', budovaHranice)).toBe(true);
    expect(usesDialectStyle('zxml-1.5.1.6', budovaHranice)).toBe(false);
    expect(usesDialectStyle('1.5.0.2', budovaHranice)).toBe(false);
    const [szKey] = Object.keys(getStyleTable('zxml-1.5.1.6')!);
    const [codeBase, codeSuffix] = szKey!.split('-');
    expect(usesDialectStyle('zxml-1.4.2.1', { codeBase: codeBase!, codeSuffix: codeSuffix! })).toBe(true);
  });
});

describe('data verzí — neznámá verze (knownVersion)', () => {
  it('neznámá verze JVF → DEFAULT_VERSION', () => {
    expect(DEFAULT_VERSION).toBe('1.4.3');
    expect(getEntityCatalog('9.9.9')).toBe(getEntityCatalog('1.4.3'));
    expect(getEnumLabels('')).toBe(getEnumLabels('1.4.3'));
    expect(getBooleanAttrs('1.5')).toBe(getBooleanAttrs('1.4.3'));
  });

  it('neznámá verze dialektu → nejnovější verze téhož dialektu', () => {
    expect(getEntityCatalog('zxml-9.9.9')).toBe(getEntityCatalog('zxml-1.5.1.6'));
    expect(getEnumLabels('udm-0.1')).toBe(getEnumLabels('udm-2.1.1'));
    expect(getStyleTable('udm-0.1')).toBe(getStyleTable('udm-2.1.1'));
    expect(getExtensionTable('zxml-9')).toBe(getExtensionTable('zxml-1.5.1.6'));
  });

  it('labelForAttribute: výchozí verze 1.4.3, neznámý atribut/kód → undefined', () => {
    const [attr, values] = Object.entries(getEnumLabels('1.4.3'))[0]!;
    const [code, label] = Object.entries(values)[0]!;
    expect(labelForAttribute(attr, code)).toBe(label);
    expect(labelForAttribute(attr, code, '9.9.9')).toBe(label);
    expect(labelForAttribute('NeexistujiciAtribut', 1, '1.5.0.2')).toBeUndefined();
    expect(labelForAttribute(attr, 'neexistujici-kod', '1.5.0.2')).toBeUndefined();
    const [bool] = [...getBooleanAttrs('zxml-1.5.1.6')];
    expect(labelForAttribute(bool!, '1', 'zxml-1.5.1.6')).toBe('ano');
    expect(labelForAttribute(bool!, 'false', 'zxml-1.5.1.6')).toBe('ne');
  });
});
