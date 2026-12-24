/**
 * Souřadnice a pomocné objekty nad aktuální 3D scénou (měření, dotaz na
 * parcelu): převody S-JTSK ↔ scéna s aktuálním středem a převýšením (čistá
 * aritmetika je v `sceneCoords.ts`), promítnutí na obrazovku, položení bodů
 * na terén a přidání / odebrání pomocných objektů. Scéna: x = X − cx,
 * z = cy − Y, y = (Z − cz) · převýšení.
 */
import * as THREE from 'three';
import { toScene, toSjtsk } from './sceneCoords.js';
import { getSceneState, getZExaggeration } from './sceneState.js';
import { requestThreeRender } from './renderRequest.js';

/** Souřadnice scény → S-JTSK [X, Y, skutečné Z] (převod v `sceneCoords.ts`). */
export function sceneToSjtsk(v: THREE.Vector3): [number, number, number] | null {
  const state = getSceneState();
  if (!state) return null;
  return toSjtsk(state, getZExaggeration(), v.x, v.y, v.z);
}

/** S-JTSK [X, Y, Z] → souřadnice scény (s aktuálním převýšením; převod v `sceneCoords.ts`). */
export function sjtskToScene(x: number, y: number, z: number): THREE.Vector3 | null {
  const state = getSceneState();
  if (!state) return null;
  const [sx, sy, sz] = toScene(state, getZExaggeration(), x, y, z);
  return new THREE.Vector3(sx, sy, sz);
}

/** Promítne bod scény na souřadnice klienta (px); null, je-li za kamerou. */
export function projectSceneToClient(v: THREE.Vector3): { x: number; y: number } | null {
  const state = getSceneState();
  if (!state) return null;
  const p = v.clone().project(state.camera);
  if (p.z > 1 || p.z < -1) return null;
  const rect = state.renderer.domElement.getBoundingClientRect();
  return { x: rect.left + ((p.x + 1) / 2) * rect.width, y: rect.top + ((1 - p.y) / 2) * rect.height };
}

/** Přidá / odebere pomocný objekt (měření) do aktuální scény. */
export function addSceneOverlay(obj: THREE.Object3D): void {
  const state = getSceneState();
  if (state && obj.parent !== state.scene) {
    state.scene.add(obj);
    requestThreeRender();
  }
}
export function removeSceneOverlay(obj: THREE.Object3D): void {
  if (!obj.parent) return;
  obj.parent.remove(obj);
  requestThreeRender();
}

/**
 * Položí body (S-JTSK [x, y]) na povrch viditelného terénu: výška ze
 * svislého paprsku na povrch DMR; bez terénu (nebo mimo něj) skutečná výška
 * `fallbackZ`. Vrací body scény (s aktuálním převýšením).
 */
export function drapeOnTerrain(points: ReadonlyArray<readonly number[]>, fallbackZ: number): THREE.Vector3[] {
  const state = getSceneState();
  if (!state) return [];
  const surfaces: THREE.Object3D[] = [];
  for (const g of state.terrainMeshes) {
    if (!g.visible) continue;
    g.traverse((o) => { if (o.userData['isTerrainMesh'] === true && o.visible) surfaces.push(o); });
  }
  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const out: THREE.Vector3[] = [];
  for (const p of points) {
    const v = sjtskToScene(p[0] ?? 0, p[1] ?? 0, fallbackZ);
    if (!v) continue;
    if (surfaces.length > 0) {
      raycaster.set(new THREE.Vector3(v.x, 1e6, v.z), down);
      const hit = raycaster.intersectObjects(surfaces, false)[0];
      if (hit) v.y = hit.point.y;
    }
    out.push(v);
  }
  return out;
}
