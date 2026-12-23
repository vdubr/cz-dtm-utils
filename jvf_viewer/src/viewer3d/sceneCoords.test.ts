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

  it('převýšení 0 zploští výšku na 0 (jako dnes v 3D scéně)', () => {
    expect(toScene(origin, 0, -742490, -1043480, 275)).toEqual([10, 0, -20]);
  });
});

describe('toSjtsk', () => {
  it('počátek scény → střed dat', () => {
    expect(toSjtsk(origin, 1, 0, 0, 0)).toEqual([-742500, -1043500, 270]);
  });

  it('výška se dělí převýšením', () => {
    expect(toSjtsk(origin, 2, 10, 10, -20)).toEqual([-742490, -1043480, 275]);
  });

  it('převýšení 0 se bere jako 1 (`|| 1`)', () => {
    expect(toSjtsk(origin, 0, 10, 5, -20)).toEqual(toSjtsk(origin, 1, 10, 5, -20));
    expect(toSjtsk(origin, 0, 10, 5, -20)).toEqual([-742490, -1043480, 275]);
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

  it('převýšení 0: X a Y se vrátí, výška se ztratí (= střed dat)', () => {
    // dnešní chování — viz resume T8: toScene násobí 0, toSjtsk dělí 1
    const [sx, sy, sz] = toScene(origin, 0, -742123, -1043987, 300);
    expect(toSjtsk(origin, 0, sx, sy, sz)).toEqual([-742123, -1043987, 270]);
  });
});
