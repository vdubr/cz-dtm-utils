import { beforeEach, describe, expect, it } from 'vitest';
import { dtm, objektovyTyp, zaznam } from '../testing/dtm';
import {
  buildAttributeIndex,
  formatAttributeName,
  formatAttributeValue,
  getAttributeIndex,
} from './attributeIndex';
import { ATTR_EMPTY } from './featureFilter';
import { addProject, clearProjects } from './projects';

beforeEach(() => {
  clearProjects();
});

const zAttr = (attributes: Record<string, string | number | null>) => zaznam({ attributes });

describe('buildAttributeIndex', () => {
  it('prázdná data → prázdný index', () => {
    expect(buildAttributeIndex([])).toEqual([]);
    expect(buildAttributeIndex([dtm([])])).toEqual([]);
  });

  it('nenabízí identifikátory (ID, IDZakazky…) ani atribut s jedinou hodnotou', () => {
    const data = dtm([
      objektovyTyp('A', [
        zAttr({ ID: '1', IDZakazky: 'a', IDealni: 'x', Stejny: 5, Material: 'beton' }),
        zAttr({ ID: '2', IDZakazky: 'b', IDealni: 'y', Stejny: 5, Material: 'cihla' }),
      ]),
    ]);
    // `IDealni`: za „ID" nenásleduje velké písmeno → identifikátor to není
    expect(buildAttributeIndex([data]).map((a) => a.name)).toEqual(['IDealni', 'Material']);
  });

  it('počty, přirozené řazení hodnot (čísla podle velikosti), „bez hodnoty" na konci', () => {
    const data = dtm([
      objektovyTyp('A', [
        zAttr({ Cislo: 10 }),
        zAttr({ Cislo: 2 }),
        zAttr({ Cislo: '2' }),
        zAttr({ Cislo: null }),
        zAttr({}), // atribut chybí — v indexu se nepočítá
        zAttr({ Cislo: ' ' }),
      ]),
    ]);
    const [cislo] = buildAttributeIndex([data]);
    expect(cislo?.name).toBe('Cislo');
    expect(cislo?.preset).toBe(false);
    expect(cislo?.title).toBeUndefined();
    expect(cislo?.values.map((v) => [v.key, v.count])).toEqual([
      ['2', 2],
      ['10', 1],
      [ATTR_EMPTY, 2],
    ]);
  });

  it('hodnoty z číselníku dostanou popisek podle verze souboru', () => {
    const data = dtm([
      objektovyTyp('A', [zAttr({ UrovenUmisteniObjektuZPS: 0 }), zAttr({ UrovenUmisteniObjektuZPS: -1 })]),
    ]);
    const [uroven] = buildAttributeIndex([data]);
    const labels = Object.fromEntries(uroven!.values.map((v) => [v.key, v.label]));
    expect(labels['0']).toBe('na povrchu');
    expect(labels['-1']).toBe('1. úroveň pod povrchem');
  });

  it('předvolba CisStaOb: nabízí se vždy (i s jednou hodnotou), první, s popiskem z NazStaOb', () => {
    const data = dtm([
      objektovyTyp('A', [
        zAttr({ Material: 'a', CisStaOb: 'PS 02', NazStaOb: 'ŽST Hýskov' }),
        zAttr({ Material: 'b', CisStaOb: 'PS 02', NazStaOb: 'ŽST Hýskov' }),
        zAttr({ Material: 'c', CisStaOb: 'PS 02', NazStaOb: 'překlep' }),
        zAttr({ Material: 'd', CisStaOb: 'SO 01', NazStaOb: 'n/a' }),
      ]),
    ]);
    const index = buildAttributeIndex([data]);
    expect(index.map((a) => a.name)).toEqual(['CisStaOb', 'Material', 'NazStaOb']);
    const preset = index[0]!;
    expect(preset.preset).toBe(true);
    expect(preset.title).toBe('Stavba (PS/SO)');
    // nejčastější název vyhrává; prázdné názvy („n/a") se přeskočí
    expect(preset.values).toEqual([
      { key: 'PS 02', count: 3, label: 'ŽST Hýskov' },
      { key: 'SO 01', count: 1, label: undefined },
    ]);
  });

  it('slučuje hodnoty napříč soubory', () => {
    const a = dtm([objektovyTyp('A', [zAttr({ Material: 'beton' })])]);
    const b = dtm([objektovyTyp('B', [zAttr({ Material: 'beton' }), zAttr({ Material: 'cihla' })])]);
    const [material] = buildAttributeIndex([a, b]);
    expect(material?.values.map((v) => [v.key, v.count])).toEqual([
      ['beton', 2],
      ['cihla', 1],
    ]);
  });
});

describe('getAttributeIndex — mezipaměť', () => {
  it('stejné projekty → stejný výsledek (instance), změna projektů → přepočet', () => {
    addProject('a.xml', dtm([objektovyTyp('A', [zAttr({ M: 'x' }), zAttr({ M: 'y' })])]));
    const first = getAttributeIndex();
    expect(first.map((a) => a.name)).toEqual(['M']);
    expect(getAttributeIndex()).toBe(first);
    addProject('b.xml', dtm([objektovyTyp('B', [zAttr({ N: 1 }), zAttr({ N: 2 })])]));
    const second = getAttributeIndex();
    expect(second).not.toBe(first);
    expect(second.map((a) => a.name)).toEqual(['M', 'N']);
  });
});

describe('formátování', () => {
  it('formatAttributeValue', () => {
    expect(formatAttributeValue({ key: ATTR_EMPTY, count: 1 })).toBe('bez hodnoty');
    expect(formatAttributeValue({ key: 'PS 02', count: 1, label: 'ŽST Hýskov' })).toBe('PS 02 — ŽST Hýskov');
    expect(formatAttributeValue({ key: 'PS 02', count: 1, label: 'PS 02' })).toBe('PS 02');
    expect(formatAttributeValue({ key: 'PS 02', count: 1 })).toBe('PS 02');
  });

  it('formatAttributeName', () => {
    expect(formatAttributeName({ name: 'CisStaOb', title: 'Stavba (PS/SO)' })).toBe('Stavba (PS/SO) · CisStaOb');
    expect(formatAttributeName({ name: 'Material' })).toBe('Material');
  });
});
