import { describe, expect, it } from 'vitest';
import { toScene, toSjtsk, type SceneOrigin } from './sceneCoords';

const origin: SceneOrigin = { cx: -742500, cy: -1043500, cz: 270 };

describe('toScene', () => {
  it('střed dat → počátek scény', () => {
    expect(toScene(origin, 1, -742500, -1043500, 270)).toEqual([0, 0, 0]);
  });

  it('osy: X → x, výška → y (× převýšení), Y S-JTSK → −z', () => {
    expect(toScene(origin, 1, -742490, -1043480, 275)).toEqual([10, 5, -20]);
    expect(toScene(origin, 3, -742490, -1043480, 275)).toEqual([10, 15, -20]);
  });

  it('převýšení ≤ 0 nebo nekonečné se nepřijme (RangeError)', () => {
    for (const ex of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => toScene(origin, ex, -742490, -1043480, 275)).toThrow(RangeError);
    }
  });
});

describe('toSjtsk', () => {
  it('počátek scény → střed dat', () => {
    expect(toSjtsk(origin, 1, 0, 0, 0)).toEqual([-742500, -1043500, 270]);
  });

  it('výška se dělí převýšením', () => {
    expect(toSjtsk(origin, 2, 10, 10, -20)).toEqual([-742490, -1043480, 275]);
  });

  it('převýšení ≤ 0 nebo nekonečné se nepřijme (RangeError)', () => {
    for (const ex of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(() => toSjtsk(origin, ex, 10, 5, -20)).toThrow(RangeError);
    }
  });

  it('kladné desetinné převýšení je platné', () => {
    expect(toSjtsk(origin, 0.5, 10, 2.5, -20)).toEqual([-742490, -1043480, 275]);
  });
});

describe('převod tam a zpět', () => {
  const points: [number, number, number][] = [
    [-742500, -1043500, 270],
    [-742123.45, -1043987.65, 268.31],
    [-750000, -1050000, 0],
    [-430000, -935000, 1602.5],
  ];

  for (const ex of [1, 1.5, 3, 10]) {
    it(`vrací původní souřadnice (převýšení ${ex})`, () => {
      for (const [x, y, z] of points) {
        const [sx, sy, sz] = toScene(origin, ex, x, y, z);
        const back = toSjtsk(origin, ex, sx, sy, sz);
        expect(back[0]).toBeCloseTo(x, 6);
        expect(back[1]).toBeCloseTo(y, 6);
        expect(back[2]).toBeCloseTo(z, 6);
      }
    });
  }

  it('převýšení 0 výšku nezahodí potichu — převod se odmítne', () => {
    // dřív toScene násobil 0 a toSjtsk dělil 1 → výška = střed dat
    expect(() => toScene(origin, 0, -742123, -1043987, 300)).toThrow(RangeError);
  });
});
