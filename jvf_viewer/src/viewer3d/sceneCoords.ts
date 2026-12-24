/**
 * Převody souřadnic S-JTSK ↔ 3D scéna — čistá aritmetika bez three.js
 * (unit testy v `sceneCoords.test.ts`). Scéna má počátek ve středu dat
 * (`origin` = `cx`, `cy`, `cz` v S-JTSK), osa X scény = X S-JTSK, osa Y
 * scény = výška (Z × převýšení), osa Z scény = −Y S-JTSK. Obálky nad
 * aktuálním stavem scény (střed a převýšení) jsou v `sceneProjection.ts`.
 *
 * Převýšení musí být kladné konečné číslo (aplikace volí 1×, 2×, 5×, 10×).
 * Jinou hodnotu převody odmítnou (`RangeError`): při 0 by se výška nedala
 * vrátit zpět a náhradní hodnota by tiše rozešla výběr a měření od
 * geometrie scény, kterou `sceneBuilder` násobí převýšením přímo.
 */

/** Střed scény v S-JTSK (metry). */
export interface SceneOrigin {
  readonly cx: number;
  readonly cy: number;
  readonly cz: number;
}

function assertExaggeration(exaggeration: number): void {
  if (!(Number.isFinite(exaggeration) && exaggeration > 0)) {
    throw new RangeError(`Převýšení musí být kladné číslo, je ${exaggeration}`);
  }
}

/** S-JTSK [X, Y, Z] → souřadnice scény [x, y, z] (výška × převýšení). */
export function toScene(
  origin: SceneOrigin,
  exaggeration: number,
  x: number,
  y: number,
  z: number,
): [number, number, number] {
  assertExaggeration(exaggeration);
  return [x - origin.cx, (z - origin.cz) * exaggeration, origin.cy - y];
}

/** Souřadnice scény [x, y, z] → S-JTSK [X, Y, skutečné Z]. */
export function toSjtsk(
  origin: SceneOrigin,
  exaggeration: number,
  sx: number,
  sy: number,
  sz: number,
): [number, number, number] {
  assertExaggeration(exaggeration);
  return [sx + origin.cx, origin.cy - sz, sy / exaggeration + origin.cz];
}
