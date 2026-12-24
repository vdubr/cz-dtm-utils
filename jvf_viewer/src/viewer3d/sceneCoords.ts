/**
 * Převody souřadnic S-JTSK ↔ 3D scéna — čistá aritmetika bez three.js
 * (unit testy v `sceneCoords.test.ts`). Scéna má počátek ve středu dat
 * (`origin` = `cx`, `cy`, `cz` v S-JTSK), osa X scény = X S-JTSK, osa Y
 * scény = výška (Z × převýšení), osa Z scény = −Y S-JTSK. Obálky nad
 * aktuálním stavem scény (střed a převýšení) jsou v `sceneProjection.ts`.
 */

/** Střed scény v S-JTSK (metry). */
export interface SceneOrigin {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
}

/** S-JTSK [X, Y, Z] → souřadnice scény [x, y, z] (výška × převýšení). */
export function toScene(
  origin: SceneOrigin,
  exaggeration: number,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  return [x - origin.cx, (z - origin.cz) * exaggeration, origin.cy - y];
}

/**
 * Souřadnice scény [x, y, z] → S-JTSK [X, Y, skutečné Z]. Převýšení 0 se
 * při zpětném převodu bere jako 1 (dělení nulou).
 */
export function toSjtsk(
  origin: SceneOrigin,
  exaggeration: number,
  sx: number,
  sy: number,
  sz: number,
): [number, number, number] {
  const ex = exaggeration || 1;
  return [sx + origin.cx, origin.cy - sz, sy / ex + origin.cz];
}
