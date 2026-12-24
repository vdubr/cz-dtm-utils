import { describe, expect, it } from 'vitest';
import type { Geometry } from 'jvf-parser';
import { objektovyTyp, zaznam } from '../testing/dtm';
import { normalizeSearch } from '../util/search';
import { LEVEL_NONE } from './featureFilter';
import { collectPresentLevelKeys, extractElevations, searchMatcher } from './featureListLogic';

const point = (coordinates: number[], srsDimension = coordinates.length): Geometry => ({
  type: 'Point',
  data: { id: 'p', srsName: 'EPSG:5514', srsDimension, coordinates },
});
const line = (coordinates: number[], srsDimension: number): Geometry => ({
  type: 'LineString',
  data: { id: undefined, srsName: 'EPSG:5514', srsDimension, coordinates },
});
const polygon = (exterior: number[], srsDimension: number): Geometry => ({
  type: 'Polygon',
  data: { id: undefined, srsName: 'EPSG:5514', srsDimension, exterior, interiors: [] },
});
const multiCurve = (curves: number[][], srsDimension: number): Geometry => ({
  type: 'MultiCurve',
  data: {
    id: undefined,
    srsName: 'EPSG:5514',
    srsDimension,
    curves: curves.map((coordinates) => ({ id: undefined, srsName: 'EPSG:5514', srsDimension, coordinates })),
  },
});

describe('extractElevations', () => {
  it('bod: 3. souřadnice, 2D bod nic', () => {
    expect(extractElevations(zaznam({ geometrie: [point([1, 2, 245.67])] }))).toEqual([245.67]);
    expect(extractElevations(zaznam({ geometrie: [point([1, 2])] }))).toEqual([]);
  });

  it('linie 3D: Z každého vrcholu; 2D linie nic', () => {
    expect(extractElevations(zaznam({ geometrie: [line([1, 2, 10, 3, 4, 11.5], 3)] }))).toEqual([10, 11.5]);
    expect(extractElevations(zaznam({ geometrie: [line([1, 2, 3, 4], 2)] }))).toEqual([]);
  });

  it('srsDimension 0 = 2D (bez výšek)', () => {
    expect(extractElevations(zaznam({ geometrie: [line([1, 2, 10, 3, 4, 11], 0)] }))).toEqual([]);
  });

  it('plocha s dvojí geometrií: 2D Polygon nic, výšky z 3D MultiCurve (všech křivek)', () => {
    const z = zaznam({
      geometrie: [
        polygon([0, 0, 10, 0, 10, 10, 0, 0], 2),
        multiCurve([[0, 0, 200, 10, 0, 201], [10, 10, 202, 0, 0, 200]], 3),
      ],
    });
    expect(extractElevations(z)).toEqual([200, 201, 202, 200]);
  });

  it('3D Polygon: výšky z vnějšího obvodu', () => {
    expect(extractElevations(zaznam({ geometrie: [polygon([0, 0, 5, 1, 0, 6, 0, 1, 7, 0, 0, 5], 3)] }))).toEqual([
      5, 6, 7, 5,
    ]);
  });

  it('jen konečné hodnoty (bez NaN / Infinity)', () => {
    const z = zaznam({
      geometrie: [point([1, 2, NaN]), line([1, 2, Infinity, 3, 4, 7, 5, 6, -Infinity], 3)],
    });
    expect(extractElevations(z)).toEqual([7]);
  });

  it('srsDimension 4: Z je 3. složka každé čtveřice', () => {
    expect(extractElevations(zaznam({ geometrie: [line([1, 2, 10, 99, 3, 4, 11, 99], 4)] }))).toEqual([10, 11]);
  });

  it('záznam bez geometrie', () => {
    expect(extractElevations(zaznam())).toEqual([]);
  });
});

describe('collectPresentLevelKeys', () => {
  const naUrovni = (level: number | string) => zaznam({ attributes: { UrovenUmisteniObjektuZPS: level } });

  it('vzestupně číselně, „bez úrovně" na konci, bez duplicit', () => {
    const objekty = [
      objektovyTyp('A', [naUrovni(1), zaznam(), naUrovni(-2)]),
      objektovyTyp('B', [naUrovni('-10'), naUrovni(0), naUrovni(1)]),
    ];
    expect(collectPresentLevelKeys(objekty)).toEqual(['-10', '-2', '0', '1', LEVEL_NONE]);
  });

  it('bez záznamu bez úrovně → LEVEL_NONE chybí', () => {
    expect(collectPresentLevelKeys([objektovyTyp('A', [naUrovni(0)])])).toEqual(['0']);
  });

  it('jen záznamy bez úrovně → jen LEVEL_NONE; prázdná data → []', () => {
    expect(collectPresentLevelKeys([objektovyTyp('A', [zaznam(), zaznam()])])).toEqual([LEVEL_NONE]);
    expect(collectPresentLevelKeys([])).toEqual([]);
    expect(collectPresentLevelKeys([objektovyTyp('A', [])])).toEqual([]);
  });
});

describe('searchMatcher', () => {
  const budovy = { ...objektovyTyp('BudovaPlocha', []), nazev: 'Budova – plocha' };
  const s123 = zaznam({ id: 'ZPS-123456' });
  const bezId = zaznam();
  const match = (query: string) => searchMatcher(budovy, normalizeSearch(query));

  it('prázdný dotaz: projde každý záznam', () => {
    expect(match('')(s123)).toBe(true);
    expect(match('')(bezId)).toBe(true);
  });

  it('shoda s názvem typu: projdou všechny záznamy typu (i bez ID)', () => {
    expect(match('budova')(bezId)).toBe(true);
    expect(match('plocha')(s123)).toBe(true);
  });

  it('shoda s elementem typu', () => {
    expect(match('budovaplocha')(bezId)).toBe(true);
  });

  it('jinak rozhoduje DTM ID záznamu (podřetězec)', () => {
    expect(match('123')(s123)).toBe(true);
    expect(match('zps-12')(s123)).toBe(true);
    expect(match('999')(s123)).toBe(false);
    expect(match('123')(bezId)).toBe(false);
  });

  it('bez rozlišení velikosti písmen a diakritiky (dnešní normalizace)', () => {
    const lesy = { ...objektovyTyp('LesPlocha', []), nazev: 'Lesní půda se stromy' };
    const z = zaznam({ id: 'x' });
    expect(searchMatcher(lesy, normalizeSearch('LESNÍ PŮDA'))(z)).toBe(true);
    expect(searchMatcher(lesy, normalizeSearch('lesni puda'))(z)).toBe(true);
    expect(searchMatcher(lesy, normalizeSearch('Půda Se'))(z)).toBe(true);
  });

  it('dotaz se musí předat normalizovaný — nenormalizovaný s diakritikou neprojde', () => {
    // searchMatcher sám dotaz nenormalizuje (volající to dělá jednou za render)
    const lesy = { ...objektovyTyp('LesPlocha', []), nazev: 'Lesní půda' };
    expect(searchMatcher(lesy, 'lesní')(zaznam({ id: 'x' }))).toBe(false);
  });
});
