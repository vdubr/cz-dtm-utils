/**
 * Vykreslování 3D scény jen při změně (zadání vykon-velkych-souboru, T5).
 *
 * Smyčka v `threeScene.ts` běží s `requestAnimationFrame` dál, ale
 * `renderer.render` volá jen tehdy, když o to od posledního snímku někdo
 * požádal. Kdo mění kameru, objekty scény, jejich viditelnost, materiál,
 * texturu nebo velikost plátna, zavolá `requestThreeRender()` — scéna se
 * překreslí v nejbližším snímku (jako dřív), v klidu se nekreslí vůbec.
 *
 * Samostatný modul bez závislostí: volají ho i moduly, které `threeScene.ts`
 * sám importuje (`lineSymbols3d.ts`), takže by import z `threeScene.ts`
 * udělal cyklus.
 */
let pending = true;

/** Požádá o překreslení 3D scény v příštím snímku. */
export function requestThreeRender(): void {
  pending = true;
}

/** Smyčka scény: má se v tomto snímku kreslit? (Žádost tím spotřebuje.) */
export function takeThreeRenderRequest(): boolean {
  const p = pending;
  pending = false;
  return p;
}

/**
 * Nastaví tlustým čarám (`LineMaterial` — šířka v px) rozlišení plátna;
 * při skutečné změně požádá o překreslení (jinak by po změně velikosti
 * zůstala čára překryvu ve staré tloušťce až do dalšího pohybu kamery).
 */
export function setLineResolution(
  materials: Iterable<{ resolution: { x: number; y: number; set(x: number, y: number): unknown } }>,
  size: { width: number; height: number },
): void {
  for (const m of materials) {
    if (m.resolution.x === size.width && m.resolution.y === size.height) continue;
    m.resolution.set(size.width, size.height);
    pending = true;
  }
}
