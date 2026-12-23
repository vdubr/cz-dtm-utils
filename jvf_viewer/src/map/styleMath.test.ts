import { describe, expect, it } from 'vitest';
import {
  HIDE_ICON_RESOLUTION,
  MM_TO_MAP_METERS,
  SVG_PX_TO_METERS,
  adaptiveIconScale,
  dashMmToPx,
  flatCoordsToRing,
  mmToPx,
} from './styleMath';

describe('konstanty', () => {
  it('1 mm v Katalogu = 0,5 m v terénu (1:500), 1 SVG-px = 5 mm', () => {
    expect(MM_TO_MAP_METERS).toBe(0.5);
    expect(SVG_PX_TO_METERS).toBe(0.005);
    expect(HIDE_ICON_RESOLUTION).toBe(4);
  });
});

describe('adaptiveIconScale', () => {
  it('měřítko = SVG_PX_TO_METERS / resolution', () => {
    expect(adaptiveIconScale(1)).toBe(0.005);
    expect(adaptiveIconScale(0.05)).toBeCloseTo(0.1, 12);
    expect(adaptiveIconScale(0.001)).toBeCloseTo(5, 12);
  });

  it('hranice HIDE_ICON_RESOLUTION: těsně pod ní značka, od ní tečka (null)', () => {
    expect(adaptiveIconScale(HIDE_ICON_RESOLUTION - 1e-9)).toBeCloseTo(SVG_PX_TO_METERS / HIDE_ICON_RESOLUTION, 9);
    expect(adaptiveIconScale(HIDE_ICON_RESOLUTION)).toBeNull();
    expect(adaptiveIconScale(100)).toBeNull();
  });

  it('resolution <= 0 → SVG_PX_TO_METERS (jako resolution 1)', () => {
    expect(adaptiveIconScale(0)).toBe(SVG_PX_TO_METERS);
    expect(adaptiveIconScale(-2)).toBe(SVG_PX_TO_METERS);
  });
});

describe('mmToPx', () => {
  it('1 mm ≈ 3,78 px, minimum 1 px', () => {
    expect(mmToPx(1)).toBeCloseTo(3.78, 12);
    expect(mmToPx(0.5)).toBeCloseTo(1.89, 12);
    expect(mmToPx(0.25)).toBe(1); // 0,945 px → minimum
    expect(mmToPx(0)).toBe(1);
    expect(mmToPx(-1)).toBe(1);
  });
});

describe('dashMmToPx', () => {
  it('mm na papíře → px při dané resolution (mm × 0,5 m / resolution)', () => {
    expect(dashMmToPx([2, 1], 0.1)).toEqual([10, 5]);
    expect(dashMmToPx([4, 8], 0.5)).toEqual([4, 8]);
  });

  it('minimum 2 px na každý prvek vzoru', () => {
    expect(dashMmToPx([2, 1], 1)).toEqual([2, 2]); // 1 px a 0,5 px → 2 px
    expect(dashMmToPx([10, 0.1], 1)).toEqual([5, 2]);
  });

  it('resolution <= 0 → vzor v mm beze změny (tentýž objekt)', () => {
    const dash = [2, 1];
    expect(dashMmToPx(dash, 0)).toBe(dash);
    expect(dashMmToPx(dash, -1)).toBe(dash);
  });

  it('prázdný vzor', () => {
    expect(dashMmToPx([], 1)).toEqual([]);
  });
});

describe('flatCoordsToRing', () => {
  it('2D: dvojice souřadnic', () => {
    expect(flatCoordsToRing([1, 2, 3, 4, 5, 6], 2)).toEqual([[1, 2], [3, 4], [5, 6]]);
  });

  it('3D: Z se zahodí', () => {
    expect(flatCoordsToRing([1, 2, 100, 3, 4, 200], 3)).toEqual([[1, 2], [3, 4]]);
  });

  it('neúplná poslední dvojice se vynechá', () => {
    expect(flatCoordsToRing([1, 2, 3], 2)).toEqual([[1, 2]]);
    expect(flatCoordsToRing([1, 2, 100, 3], 3)).toEqual([[1, 2]]);
    expect(flatCoordsToRing([], 2)).toEqual([]);
  });

  it('3D s neúplným posledním bodem (jen X, Y) bod ponechá', () => {
    expect(flatCoordsToRing([1, 2, 100, 3, 4], 3)).toEqual([[1, 2], [3, 4]]);
  });
});
