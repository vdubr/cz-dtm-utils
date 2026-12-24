/**
 * Kamera 3D scény: orbit kolem bodu otáčení (`OrbitState` v `sceneState.ts`),
 * ovládání myší a kolečkem, posun, navigace tlačítky a klávesami, nastavení
 * středu otáčení a animace přiblížení. Každý pohyb kamery prochází
 * `updateCamera` (překreslení scény, velikost značek, podrobná textura terénu).
 */
import * as THREE from 'three';
import { trackMapMove } from '../analytics.js';
import { getSceneState, type OrbitState } from './sceneState.js';
import { updateSpriteVisibility } from './sprites3d.js';
import { scheduleTerrainDetail } from './terrainController.js';
import { requestThreeRender } from './renderRequest.js';

export function updateCamera(camera: THREE.PerspectiveCamera, orbit: OrbitState): void {
  const state = getSceneState();
  const { spherical, center } = orbit;
  const x =
    center.x +
    spherical.radius * Math.sin(spherical.phi) * Math.sin(spherical.theta);
  const y = center.y + spherical.radius * Math.cos(spherical.phi);
  const z =
    center.z +
    spherical.radius * Math.sin(spherical.phi) * Math.cos(spherical.theta);
  camera.position.set(x, y, z);
  camera.lookAt(center);
  // Každý pohyb kamery (otáčení, posun, zoom, animace přiblížení) projde tudy.
  requestThreeRender();
  // Sync pivot marker
  if (state) {
    state.pivotMarker.position.copy(center);
    // Marker mění velikost se vzdáleností kamery, aby byl vždy viditelný
    const s = spherical.radius * 0.015;
    state.pivotMarker.scale.setScalar(s);
    // SVG ikony bodů: malé na obrazovce → puntík (čitelnost scény).
    updateSpriteVisibility(state.spriteObjects, camera, state.renderer.domElement.clientHeight);
    // Při přiblížení podrobnější textura okolí pohledu (po zastavení kamery).
    scheduleTerrainDetail();
  }
}

export function createPivotMarker(): THREE.Object3D {
  const group = new THREE.Group();
  // 3 barevné osy (Red=X, Green=Y, Blue=Z) — orientace
  const axes = new THREE.AxesHelper(1);
  (axes.material as THREE.Material).depthTest = false;
  axes.renderOrder = 999;
  group.add(axes);
  // Malá koule uprostřed, aby bod byl vidět i zdálky
  const sphere = new THREE.Mesh(
    new THREE.SphereGeometry(0.15, 12, 12),
    new THREE.MeshBasicMaterial({ color: 0xffdd33, depthTest: false })
  );
  sphere.renderOrder = 1000;
  group.add(sphere);
  return group;
}

// Posune orbit.center o zadaný vektor v obrazové rovině kamery.
// dxScreen, dyScreen: pixely kurzorem; převedou se na světové jednotky podle radius.
function panSceneByScreen(
  camera: THREE.PerspectiveCamera,
  orbit: OrbitState,
  dxScreen: number,
  dyScreen: number
): void {
  // Right a up vektor kamery (sloupce matrixe)
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
  const up = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 1);
  // Scale: pan se měřítkem podle vzdálenosti od scény (aby se v dálce hýbalo víc)
  const scale = orbit.spherical.radius * 0.0015;
  orbit.center.addScaledVector(right, -dxScreen * scale);
  orbit.center.addScaledVector(up, dyScreen * scale);
  updateCamera(camera, orbit);
}

export function attachOrbitControls(
  canvas: HTMLCanvasElement,
  camera: THREE.PerspectiveCamera,
  orbit: OrbitState,
  signal: AbortSignal
): void {
  const opts = { signal };

  // Blokuj kontextové menu na pravém tlačítku — používáme ho pro panning
  canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opts);

  canvas.addEventListener('mousedown', (e) => {
    // button 0 = levé (orbit), 2 = pravé (pan), shift+levé = pan
    if (e.button === 2 || (e.button === 0 && e.shiftKey)) {
      orbit.dragMode = 'pan';
    } else if (e.button === 0) {
      orbit.dragMode = 'orbit';
    } else {
      return;
    }
    orbit.prevMouse = { x: e.clientX, y: e.clientY };
  }, opts);

  canvas.addEventListener('mousemove', (e) => {
    if (orbit.dragMode === 'none') return;
    trackMapMove('3d');
    const dx = e.clientX - orbit.prevMouse.x;
    const dy = e.clientY - orbit.prevMouse.y;
    if (orbit.dragMode === 'orbit') {
      orbit.spherical.theta -= dx * 0.005;
      orbit.spherical.phi -= dy * 0.005;
      orbit.spherical.phi = Math.max(0.05, Math.min(Math.PI / 2 - 0.05, orbit.spherical.phi));
      updateCamera(camera, orbit);
    } else if (orbit.dragMode === 'pan') {
      panSceneByScreen(camera, orbit, dx, dy);
    }
    orbit.prevMouse = { x: e.clientX, y: e.clientY };
  }, opts);

  canvas.addEventListener('mouseup', () => { orbit.dragMode = 'none'; }, opts);
  canvas.addEventListener('mouseleave', () => { orbit.dragMode = 'none'; }, opts);

  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    trackMapMove('3d');
    orbit.spherical.radius *= 1 + e.deltaY * 0.001;
    orbit.spherical.radius = Math.max(1, orbit.spherical.radius);
    updateCamera(camera, orbit);
  }, { ...opts, passive: false });
}

// Walk-through: posune orbit.center (a tedy i kameru) podél horizontálního
// směru kamery. forward/back = podél pohledu promítnutého do vodorovné roviny,
// left/right = strafe kolmo na pohled, up/down = svisle.
export function walk3d(direction: 'forward' | 'back' | 'left' | 'right' | 'up' | 'down'): void {
  const state = getSceneState();
  if (!state) return;
  const { camera, orbit } = state;
  // Kamerový forward (normalizovaný) a right vektor
  const fwd = new THREE.Vector3();
  camera.getWorldDirection(fwd);
  // Pro horizontální pohyb: vynuluj y složku (scéna má y=up)
  if (direction === 'forward' || direction === 'back' || direction === 'left' || direction === 'right') {
    fwd.y = 0;
    if (fwd.lengthSq() > 1e-9) fwd.normalize();
  }
  const right = new THREE.Vector3().setFromMatrixColumn(camera.matrix, 0);
  right.y = 0;
  if (right.lengthSq() > 1e-9) right.normalize();

  const step = orbit.spherical.radius * 0.08; // 8 % aktuální vzdálenosti kamery
  switch (direction) {
    case 'forward': orbit.center.addScaledVector(fwd, step); break;
    case 'back':    orbit.center.addScaledVector(fwd, -step); break;
    case 'right':   orbit.center.addScaledVector(right, step); break;
    case 'left':    orbit.center.addScaledVector(right, -step); break;
    case 'up':      orbit.center.y += step; break;
    case 'down':    orbit.center.y -= step; break;
  }
  updateCamera(camera, orbit);
}

// Nastav nový pivot (bod, kolem kterého se orbit toci) — zachová polohu kamery
// a jen přesměruje pohled + přepočítá sférické souřadnice.
export function setPivot(worldX: number, worldY: number, worldZ: number): void {
  const state = getSceneState();
  if (!state) return;
  const { camera, orbit } = state;
  orbit.center.set(worldX, worldY, worldZ);
  // Dopočti novou theta/phi/radius tak, aby kamera zůstala tam, kde je
  const dx = camera.position.x - orbit.center.x;
  const dy = camera.position.y - orbit.center.y;
  const dz = camera.position.z - orbit.center.z;
  const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
  if (r < 1e-6) return;
  orbit.spherical.radius = r;
  orbit.spherical.phi = Math.acos(Math.max(-1, Math.min(1, dy / r)));
  orbit.spherical.theta = Math.atan2(dx, dz);
  camera.lookAt(orbit.center);
  // Sync markeru i bez updateCamera (kamera už je na místě)
  state.pivotMarker.position.copy(orbit.center);
  const s = orbit.spherical.radius * 0.015;
  state.pivotMarker.scale.setScalar(s);
  requestThreeRender();
}

export function zoom3d(direction: 'in' | 'out'): void {
  const state = getSceneState();
  if (!state) return;
  const factor = direction === 'in' ? 0.85 : 1.18;
  state.orbit.spherical.radius = Math.max(1, state.orbit.spherical.radius * factor);
  updateCamera(state.camera, state.orbit);
}

export function rotate3d(axis: 'yaw-left' | 'yaw-right' | 'tilt-up' | 'tilt-down'): void {
  const state = getSceneState();
  if (!state) return;
  const step = Math.PI / 24; // 7.5°
  const sph = state.orbit.spherical;
  if (axis === 'yaw-left') sph.theta += step;
  else if (axis === 'yaw-right') sph.theta -= step;
  else if (axis === 'tilt-up') sph.phi = Math.max(0.05, sph.phi - step);
  else if (axis === 'tilt-down') sph.phi = Math.min(Math.PI / 2 - 0.05, sph.phi + step);
  updateCamera(state.camera, state.orbit);
}

export function resetThreeCamera(): void {
  const state = getSceneState();
  if (!state) return;
  state.orbit.spherical.theta = 0;
  state.orbit.spherical.phi = Math.PI / 3;
  state.orbit.spherical.radius = state.initialRadius;
  state.orbit.center.set(0, 0, 0);
  updateCamera(state.camera, state.orbit);
}

/** Plynulá animace orbit.center a radius. */
export function animateCameraTo(target: THREE.Vector3, targetRadius: number, durationMs = 500): void {
  const state = getSceneState();
  if (!state) return;
  const startCenter = state.orbit.center.clone();
  const startRadius = state.orbit.spherical.radius;
  const startTime = performance.now();

  function step(): void {
    const state = getSceneState();
    if (!state) return;
    const t = Math.min(1, (performance.now() - startTime) / durationMs);
    // easeInOutCubic
    const e = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    state.orbit.center.lerpVectors(startCenter, target, e);
    state.orbit.spherical.radius = startRadius + (targetRadius - startRadius) * e;
    updateCamera(state.camera, state.orbit);
    if (t < 1) requestAnimationFrame(step);
  }
  step();
}
