/**
 * Výběr ve 3D scéně paprskem z bodu obrazovky: prvky pod kurzorem (klik,
 * najetí, karta „Prvky v tomto místě"), bod scény pod kurzorem (střed
 * otáčení) a paprsky pro měření a dotaz na parcelu (zásahy dat a terénu,
 * vodorovná rovina). Skryté objekty se vynechávají (`isShown`).
 */
import * as THREE from 'three';
import { featureRefKey, type FeatureRef } from '../state/zaznamId.js';
import { DATA_TAG, HIGHLIGHT_TAG, TERRAIN_TAG, getSceneState, type SceneState } from './sceneState.js';

/**
 * Sdílený setup pro raycasting z klientských (obrazovkových) souřadnic myši
 * do scény — používá ho `pickPointFromClient` i `pickFeatureFromClient`,
 * které se lišily jen v tom, co dělají s výsledným seznamem zásahů. Vrací
 * seřazené zásahy (nejbližší první) proti datovým objektům (`DATA_TAG` —
 * grid/lights/terén jsou vyloučené), nebo `null`, pokud scéna není
 * inicializovaná.
 */
function raycastDataObjectsFromClient(
  clientX: number,
  clientY: number
): THREE.Intersection[] | null {
  const state = getSceneState();
  if (!state) return null;
  const raycaster = raycasterFromClient(state, clientX, clientY, true);
  const { scene } = state;
  // Filtruj jen data objekty (ne grid/lights)
  const targets: THREE.Object3D[] = [];
  scene.traverse((o) => { if (o.userData[DATA_TAG] !== undefined) targets.push(o); });
  return raycaster.intersectObjects(targets, false);
}

/**
 * Raycaster z klientských (obrazovkových) souřadnic myši přes kameru scény.
 * `withThresholds` nastaví toleranci pro Line/Points úměrnou vzdálenosti
 * kamery — jinak se do linií a bodů skoro nikdy netrefíme.
 */
function raycasterFromClient(
  s: SceneState,
  clientX: number,
  clientY: number,
  withThresholds: boolean,
): THREE.Raycaster {
  const rect = s.renderer.domElement.getBoundingClientRect();
  const ndc = new THREE.Vector2(
    ((clientX - rect.left) / rect.width) * 2 - 1,
    -(((clientY - rect.top) / rect.height) * 2 - 1),
  );
  const raycaster = new THREE.Raycaster();
  if (withThresholds) {
    const threshold = s.orbit.spherical.radius * 0.01;
    raycaster.params.Line = { threshold };
    raycaster.params.Points = { threshold };
  }
  raycaster.setFromCamera(ndc, s.camera);
  return raycaster;
}

// Raycast z klienta obrazovky do scény, vrátí první zásah nebo null.
export function pickPointFromClient(clientX: number, clientY: number): THREE.Vector3 | null {
  const hits = raycastDataObjectsFromClient(clientX, clientY);
  return hits?.[0]?.point.clone() ?? null;
}

/**
 * Raycast z klienta obrazovky do scény a vrátí JVF feature (elementName + objectId)
 * prvního zasaženého objektu, nebo null. Hledá se po předkovi (line/sprite jsou
 * leaf objekty bez `jvfObjectId` — ten je na rodiči).
 */
export function pickFeatureFromClient(
  clientX: number,
  clientY: number,
): FeatureRef | null {
  return pickFeaturesFromClient(clientX, clientY, 1)[0] ?? null;
}

/** Je objekt i všichni jeho předci viditelní? (Raycaster skryté objekty nevynechá.) */
function isShown(obj: THREE.Object3D): boolean {
  for (let cur: THREE.Object3D | null = obj; cur; cur = cur.parent) {
    if (!cur.visible) return false;
  }
  return true;
}

/**
 * Všechny prvky pod bodem obrazovky, od nejbližšího ke kameře, bez duplicit
 * (jeden prvek má ve scéně víc objektů — linie, body, sprity). Skryté vrstvy
 * a prvky vyřazené filtrem se vynechají.
 */
export function pickFeaturesFromClient(
  clientX: number,
  clientY: number,
  limit = 50,
): FeatureRef[] {
  const hits = raycastDataObjectsFromClient(clientX, clientY);
  if (!hits) return [];
  const out: FeatureRef[] = [];
  const seen = new Set<string>();
  for (const hit of hits) {
    if (!isShown(hit.object)) continue;
    // Prošplhej po předcích, dokud nenajdeš jvfObjectId (sprity/podelementy ho nemusí mít)
    let cur: THREE.Object3D | null = hit.object;
    while (cur) {
      const objectId = cur.userData['jvfObjectId'];
      const elementName = cur.userData[DATA_TAG];
      if (typeof objectId === 'string' && objectId && typeof elementName === 'string') {
        const key = featureRefKey(elementName, objectId);
        if (!seen.has(key)) {
          seen.add(key);
          out.push({ elementName, objectId });
          if (out.length >= limit) return out;
        }
        break;
      }
      cur = cur.parent;
    }
  }
  return out;
}

// ── Podpora měření ve 3D (viewer3d/measure3d.ts) ─────────────────────────────
// Scéna: x = X − cx, z = cy − Y, y = (Z − cz) · převýšení. Měření drží body
// v S-JTSK se skutečnou výškou, scénu jen kreslí.

export interface MeasureHit {
  point: THREE.Vector3;
  object: THREE.Object3D;
  /** Datový objekt JVF (název elementu), nebo terén. */
  elementName: string | null;
  isTerrain: boolean;
}

/**
 * Paprsek pod kurzorem pro měření: zásahy VIDITELNÝCH datových objektů
 * a terénu, seřazené podle vzdálenosti. U linie je `point` přímo na úsečce
 * (Three.js), takže slouží jako přichycení k hraně.
 */
export function raycastForMeasure(clientX: number, clientY: number): MeasureHit[] {
  const state = getSceneState();
  if (!state) return [];
  const raycaster = raycasterFromClient(state, clientX, clientY, true);
  const { scene } = state;
  const targets: THREE.Object3D[] = [];
  scene.traverse((o) => {
    if (o.userData[DATA_TAG] !== undefined && o.userData[HIGHLIGHT_TAG] !== true) targets.push(o);
  });
  const terrain = state.terrainMeshes.filter((m) => m.visible);
  const hits = raycaster.intersectObjects([...targets, ...terrain], true);
  const out: MeasureHit[] = [];
  for (const h of hits) {
    if (!isShown(h.object)) continue;
    let isTerrain = false;
    let elementName: string | null = null;
    for (let o: THREE.Object3D | null = h.object; o; o = o.parent) {
      if (o.userData[TERRAIN_TAG] === true) { isTerrain = true; break; }
      const tag = o.userData[DATA_TAG];
      if (typeof tag === 'string') { elementName = tag; break; }
    }
    if (!isTerrain && elementName === null) continue;
    out.push({ point: h.point.clone(), object: h.object, elementName, isTerrain });
  }
  return out;
}

/** Bod na vodorovné rovině (výška scény `sceneY`) pod kurzorem. */
export function rayPlaneFromClient(clientX: number, clientY: number, sceneY: number): THREE.Vector3 | null {
  const state = getSceneState();
  if (!state) return null;
  const raycaster = raycasterFromClient(state, clientX, clientY, false);
  const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -sceneY);
  return raycaster.ray.intersectPlane(plane, new THREE.Vector3());
}
