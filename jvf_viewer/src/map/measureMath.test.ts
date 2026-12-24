import { describe, expect, it } from 'vitest';
import {
  dedupeConsecutive,
  formatArea,
  formatHeightDelta,
  formatLength,
  heightDelta,
  isClosedRing,
  openRing,
  polygonArea,
  polylineLength,
  polylineLength3d,
  samePoint,
  segmentLength,
} from './measureMath';

/** Oddělovač tisíců v `cs-CZ` je nezlomitelná mezera. */
const NBSP = ' ';

describe('délky', () => {
  it('segmentLength: XY, Z se ignoruje, chybějící složka = 0', () => {
    expect(segmentLength([0, 0], [3, 4])).toBe(5);
    expect(segmentLength([0, 0, 0], [3, 4, 100])).toBe(5);
    expect(segmentLength([-750000, -1050000], [-750000, -1050000])).toBe(0);
    expect(segmentLength([], [3, 4])).toBe(5);
  });

  it('polylineLength: součet úseků, pod 2 body 0', () => {
    expect(polylineLength([])).toBe(0);
    expect(polylineLength([[1, 1]])).toBe(0);
    expect(polylineLength([[0, 0], [3, 4], [3, 10]])).toBe(11);
  });

  it('polylineLength3d: šikmá délka se Z, bez Z = rovinná', () => {
    expect(polylineLength3d([[0, 0, 0], [3, 4, 12]])).toBe(13);
    expect(polylineLength3d([[0, 0], [3, 4]])).toBe(5);
    expect(polylineLength3d([[0, 0, 0]])).toBe(0);
  });

  it('heightDelta: Z posledního minus prvního bodu, pod 2 body 0', () => {
    expect(heightDelta([[0, 0, 250.5], [1, 1, 260], [2, 2, 249]])).toBeCloseTo(-1.5, 10);
    expect(heightDelta([[0, 0, 10]])).toBe(0);
    expect(heightDelta([[0, 0], [1, 1, 5]])).toBe(5);
  });
});

describe('plocha', () => {
  it('polygonArea: čtverec, trojúhelník, nezávisle na směru obíhání', () => {
    const square = [[0, 0], [10, 0], [10, 10], [0, 10]];
    expect(polygonArea(square)).toBe(100);
    expect(polygonArea([...square].reverse())).toBe(100);
    expect(polygonArea([[0, 0], [4, 0], [0, 3]])).toBe(6);
  });

  it('polygonArea: s uzavíracím bodem stejný výsledek, pod 3 body 0', () => {
    expect(polygonArea([[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]])).toBe(100);
    expect(polygonArea([[0, 0], [10, 0]])).toBe(0);
  });

  it('polygonArea v souřadnicích S-JTSK (velká záporná čísla)', () => {
    const x = -742000;
    const y = -1043000;
    expect(polygonArea([[x, y], [x + 20, y], [x + 20, y + 5], [x, y + 5]])).toBe(100);
  });
});

describe('body a prstence', () => {
  it('samePoint: tolerance 1e-6, chybějící bod → false', () => {
    expect(samePoint([1, 2], [1, 2])).toBe(true);
    expect(samePoint([1, 2], [1 + 5e-7, 2])).toBe(true);
    expect(samePoint([1, 2], [1 + 2e-6, 2])).toBe(false);
    expect(samePoint([1, 2, 0], [1, 2, 99])).toBe(true); // Z se ignoruje
    expect(samePoint(undefined, [1, 2])).toBe(false);
    expect(samePoint([1, 2], undefined)).toBe(false);
  });

  it('isClosedRing: aspoň 4 body a poslední = první', () => {
    expect(isClosedRing([[0, 0], [1, 0], [1, 1], [0, 0]])).toBe(true);
    expect(isClosedRing([[0, 0], [1, 0], [0, 0]])).toBe(false);
    expect(isClosedRing([[0, 0], [1, 0], [1, 1], [0, 1]])).toBe(false);
  });

  it('openRing: odebere uzavírací bod, jinak kopie', () => {
    const closed = [[0, 0], [1, 0], [1, 1], [0, 0]];
    expect(openRing(closed)).toEqual([[0, 0], [1, 0], [1, 1]]);
    const open = [[0, 0], [1, 0]];
    const copy = openRing(open);
    expect(copy).toEqual(open);
    expect(copy).not.toBe(open);
  });

  it('dedupeConsecutive: odstraní jen po sobě jdoucí shodné body (přesná shoda XY)', () => {
    expect(dedupeConsecutive([[0, 0], [0, 0], [1, 1], [1, 1, 5], [0, 0]])).toEqual([[0, 0], [1, 1], [0, 0]]);
    expect(dedupeConsecutive([[0, 0], [0, 1e-9]])).toHaveLength(2);
    expect(dedupeConsecutive([])).toEqual([]);
  });
});

describe('formátování (cs-CZ)', () => {
  it('formatLength: do 1 km metry na cm, od 1 km kilometry na metry', () => {
    expect(formatLength(0)).toBe('0,00 m');
    expect(formatLength(12.345)).toBe('12,35 m');
    expect(formatLength(999.99)).toBe('999,99 m');
    expect(formatLength(1000)).toBe('1,000 km');
    expect(formatLength(12345.6)).toBe('12,346 km');
    expect(formatLength(1234567)).toBe(`1${NBSP}234,567 km`);
  });

  it('formatLength: hranice 1 km se rozhoduje po zaokrouhlení na cm', () => {
    expect(formatLength(999.994)).toBe('999,99 m');
    expect(formatLength(999.996)).toBe('1,000 km');
    expect(formatLength(999.999)).toBe('1,000 km');
  });

  it('formatHeightDelta: znaménko + / − (minus), pod 5 mm bez znaménka', () => {
    expect(formatHeightDelta(1.234)).toBe('+1,23 m');
    expect(formatHeightDelta(-0.5)).toBe('−0,50 m');
    expect(formatHeightDelta(0)).toBe('0,00 m');
    expect(formatHeightDelta(0.004)).toBe('0,00 m');
    expect(formatHeightDelta(-0.004)).toBe('0,00 m');
    expect(formatHeightDelta(0.005)).toBe('+0,01 m');
    expect(formatHeightDelta(1234.5)).toBe(`+1${NBSP}234,50 m`);
  });

  it('formatArea: m², od 1 ha navíc ha, od 1 km² km²', () => {
    expect(formatArea(0)).toBe('0,00 m²');
    expect(formatArea(9999.994)).toBe(`9${NBSP}999,99 m²`);
    expect(formatArea(10000)).toBe(`10${NBSP}000 m² (1,00 ha)`);
    expect(formatArea(123456.7)).toBe(`123${NBSP}457 m² (12,35 ha)`);
    expect(formatArea(999999)).toBe(`999${NBSP}999 m² (100,00 ha)`);
    expect(formatArea(1_000_000)).toBe('1,000 km²');
    expect(formatArea(2_500_000)).toBe('2,500 km²');
  });
});
