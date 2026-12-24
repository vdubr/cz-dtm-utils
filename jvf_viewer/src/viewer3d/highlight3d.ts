/**
 * Zvýraznění prvku ve 3D scéně (klon linie, body na vrcholech, kroužek)
 * a přiblížení kamery na prvek nebo rozsah v S-JTSK. O tom, co a kdy se
 * zvýrazní, rozhoduje `view/highlight.ts`.
 */
import * as THREE from 'three';
import type { FeatureRef } from '../state/zaznamId.js';
import { DATA_TAG, HIGHLIGHT_TAG, getSceneState } from './sceneState.js';
import { animateCameraTo } from './camera3d.js';
import { requestThreeRender } from './renderRequest.js';

const HIGHLIGHT_COLOR = 0x39ff14;

// ── Highlight & zoom ─────────────────────────────────────────────────────────

/**
 * Najde všechny scene objekty odpovídající dvojici elementName + objectId.
 * Nejdřív přesná shoda klíče vieweru, jinak holé DTM ID (panel chyb zná jen
 * to — bez prefixu projektu a bez rozlišení duplicitních ID).
 */
function findSceneObjects(elementName: string, objectId: string): THREE.Object3D[] {
  const state = getSceneState();
  if (!state) return [];
  const scene = state.scene;
  for (const key of ['jvfObjectId', 'jvfDtmId'] as const) {
    const found: THREE.Object3D[] = [];
    scene.traverse((obj) => {
      if (
        obj.userData[DATA_TAG] === elementName &&
        obj.userData[key] === objectId &&
        obj.userData[HIGHLIGHT_TAG] !== true
      ) {
        found.push(obj);
      }
    });
    if (found.length > 0) return found;
  }
  return [];
}

/** Spočte svět. bounding box pro zadané objekty. */
function computeObjectsBox(objs: THREE.Object3D[]): THREE.Box3 | null {
  if (objs.length === 0) return null;
  const box = new THREE.Box3();
  let any = false;
  for (const obj of objs) {
    const b = new THREE.Box3().setFromObject(obj);
    if (!b.isEmpty()) {
      if (any) box.union(b);
      else { box.copy(b); any = true; }
    }
  }
  return any ? box : null;
}

/** Odstraní existující zvýrazňovací objekty ze scény. */
/** Záznam, který je ve scéně právě zvýrazněný (pro e2e přes `__jvfDebug`). */
let highlightedRef3d: FeatureRef | null = null;

export function clearThreeHighlight(): void {
  const state = getSceneState();
  highlightedRef3d = null;
  if (!state) return;
  const toRemove: THREE.Object3D[] = [];
  state.scene.traverse((obj) => {
    if (obj.userData[HIGHLIGHT_TAG] === true) toRemove.push(obj);
  });
  for (const obj of toRemove) {
    state.scene.remove(obj);
    const withGeom = obj as Partial<THREE.Line & THREE.Points & THREE.Mesh>;
    withGeom.geometry?.dispose();
    const mat = withGeom.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat?.dispose();
  }
  if (toRemove.length > 0) requestThreeRender();
}

/**
 * Vytvoří zvýrazňovací overlay pro daný objekt. WebGL ignoruje
 * `LineBasicMaterial.linewidth`, takže samotný klon linie by nebyl vidět přes
 * originál. Proto kombinujeme několik efektů:
 *   1. Klon linie/polygonu v HIGHLIGHT_COLOR (depthTest: false, renderOrder vysoký)
 *   2. Velké zelené body na všech vrcholech geometrie (spolehlivě viditelné)
 *   3. Billboard kruh kolem těžiště bboxu jako výrazný marker
 */
export function highlightThreeFeature(elementName: string, objectId: string): void {
  const state = getSceneState();
  if (!state) return;
  clearThreeHighlight();
  const objs = findSceneObjects(elementName, objectId);
  if (objs.length === 0) return;
  highlightedRef3d = { elementName, objectId };

  // Sběrný box pro umístění marker-kroužku
  const overallBox = new THREE.Box3();
  let boxAny = false;

  for (const src of objs) {
    const srcGeom = (src as THREE.Line | THREE.Points).geometry;
    if (!srcGeom) continue;

    // Aktualizovat bounding box pro marker
    srcGeom.computeBoundingBox();
    if (srcGeom.boundingBox) {
      if (boxAny) overallBox.union(srcGeom.boundingBox);
      else { overallBox.copy(srcGeom.boundingBox); boxAny = true; }
    }

    // 1) Klon linie/polygonu — přinejhorším nebude vidět, ale nepřekáží
    if (src instanceof THREE.LineLoop || src instanceof THREE.Line) {
      const lineGeom = srcGeom.clone();
      const lineObj = src instanceof THREE.LineLoop
        ? new THREE.LineLoop(lineGeom, new THREE.LineBasicMaterial({
            color: HIGHLIGHT_COLOR, depthTest: false, transparent: true,
          }))
        : new THREE.Line(lineGeom, new THREE.LineBasicMaterial({
            color: HIGHLIGHT_COLOR, depthTest: false, transparent: true,
          }));
      lineObj.userData[HIGHLIGHT_TAG] = true;
      lineObj.renderOrder = 9998;
      state.scene.add(lineObj);
    }

    // 2) Body na vrcholech — WebGL linewidth je ignorován, ale PointsMaterial.size funguje.
    //    Tohle je hlavní viditelná stopa highlightu pro linie i polygony.
    const vertsGeom = srcGeom.clone();
    const vertsObj = new THREE.Points(
      vertsGeom,
      new THREE.PointsMaterial({
        color: HIGHLIGHT_COLOR,
        size: src instanceof THREE.Points ? 16 : 10,
        sizeAttenuation: false,
        depthTest: false,
        transparent: true,
      })
    );
    vertsObj.userData[HIGHLIGHT_TAG] = true;
    vertsObj.renderOrder = 9999;
    state.scene.add(vertsObj);
  }

  // 3) Marker kroužek (sprite) kolem středu bboxu — vždy viditelný z jakékoliv vzdálenosti
  if (boxAny) {
    const center = new THREE.Vector3();
    overallBox.getCenter(center);
    const size = new THREE.Vector3();
    overallBox.getSize(size);
    const radius = Math.max(size.x, size.y, size.z, 1);

    const marker = createRingMarker(radius * 1.3);
    marker.position.copy(center);
    marker.userData[HIGHLIGHT_TAG] = true;
    marker.renderOrder = 10000;
    state.scene.add(marker);
  }
  requestThreeRender();
}

/**
 * Kroužek ze `LineLoop` (mnohoúhelník aproximující kruh) ve stejné rovině XZ
 * — slouží jako výrazný marker nad terénem.
 */
function createRingMarker(radius: number): THREE.Object3D {
  const segments = 64;
  const pts: number[] = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(Math.cos(a) * radius, 0, Math.sin(a) * radius);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineLoop(
    g,
    new THREE.LineBasicMaterial({ color: HIGHLIGHT_COLOR, depthTest: false, transparent: true })
  );
}

/**
 * Animovaný zoom 3D kamery na extent v S-JTSK (minX/minY/maxX/maxY).
 * Používá se pro zoom na projekt — extent se převede do scene souřadnic
 * stejnou konvencí jako geometrie (x = X−cx, z = cy−Y, tedy osa Z
 * převrací min/max Northingu).
 */
export function zoomToThreeExtent(
  minX: number,
  minY: number,
  maxX: number,
  maxY: number
): void {
  const state = getSceneState();
  if (!state) return;
  const box = new THREE.Box3(
    new THREE.Vector3(minX - state.cx, 0, state.cy - maxY),
    new THREE.Vector3(maxX - state.cx, 0, state.cy - minY)
  );

  const center = new THREE.Vector3();
  box.getCenter(center);
  const size = new THREE.Vector3();
  box.getSize(size);

  const maxDim = Math.max(size.x, size.z);
  const fov = (state.camera.fov * Math.PI) / 180;
  const fitRadius = Math.max(10, (maxDim * 0.6) / Math.tan(fov / 2) + maxDim * 0.5);

  animateCameraTo(center, fitRadius);
}

/** Právě zvýrazněný záznam ve 3D scéně (pro e2e přes `__jvfDebug`); `null` bez scény / zvýraznění. */
export function getThreeHighlightedRef(): FeatureRef | null {
  const state = getSceneState();
  return state ? highlightedRef3d : null;
}

/** Počet zvýrazňovacích objektů ve 3D scéně (pro e2e přes `__jvfDebug`); `null` bez scény. */
export function getThreeHighlightCount(): number | null {
  const state = getSceneState();
  if (!state) return null;
  let n = 0;
  state.scene.traverse((obj) => {
    if (obj.userData[HIGHLIGHT_TAG] === true) n++;
  });
  return n;
}

/**
 * Animovaný zoom 3D kamery na bounding box objektu. Nastavuje orbit.center
 * do středu bboxu a upravuje radius dle velikosti.
 */

export function zoomToThreeFeature(elementName: string, objectId: string): void {
  const state = getSceneState();
  if (!state) return;
  const objs = findSceneObjects(elementName, objectId);
  const box = computeObjectsBox(objs);
  if (!box) return;

  const center = new THREE.Vector3();
  box.getCenter(center);
  const size = new THREE.Vector3();
  box.getSize(size);

  const maxDim = Math.max(size.x, size.y, size.z);
  // fov je v stupních; převod pomocí tan(fov/2)
  const fov = (state.camera.fov * Math.PI) / 180;
  // min radius, aby byl bod / malý objekt rozumně daleko
  const fitRadius = Math.max(10, (maxDim * 0.6) / Math.tan(fov / 2) + maxDim * 0.5);

  animateCameraTo(center, fitRadius);
}
