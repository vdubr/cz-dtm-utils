import * as THREE from 'three';
import { toScene, toSjtsk } from './sceneCoords.js';
import type { ObjektovyTyp } from 'jvf-parser';
import { countLineSymbols3d } from './lineSymbols3d.js';
import { featureRefKey, type FeatureRef } from '../state/zaznamId.js';
import type { RecordTags } from '../state/recordVisibility.js';
import { getProjects } from '../state/projects.js';
import {
  loadTerrainMesh,
  updateTerrainZExaggeration,
  disposeTerrainMesh,
  clearTerrainCache,
  getTerrainRealBbox,
  applyBasemapToTerrain,
  removeBasemapFromTerrain,
  setTerrainDetail,
  setBasemapOpacityOnTerrain,
  type BBox,
} from './terrain.js';
import {
  loadTerrainTexture,
  clearBasemapTextureCache,
  configureTerrainTextures,
  getMaxTexturePx,
  type BasemapKind,
  type OverlayTextureLayer,
} from './basemapTexture.js';
import { themedLayerNames } from '../state/overlayCatalog.js';
import { getOverlayStates } from '../state/overlays.js';
import { trackMapMove } from '../analytics.js';
import { timed } from '../util/perf.js';
import { requestThreeRender, takeThreeRenderRequest } from './renderRequest.js';
import {
  DATA_TAG,
  HIGHLIGHT_TAG,
  TERRAIN_TAG,
  getSceneState,
  setSceneState,
  getSceneGeneration,
  nextSceneGeneration,
  isCurrentScene,
  getBackground,
  setBackgroundPref,
  getUseSvgSymbols,
  setUseSvgSymbolsPref,
  isTerrainVisible,
  setTerrainVisiblePref,
  getBasemap,
  setBasemapPref,
  getBasemapOpacity,
  setBasemapOpacityPref,
  getZExaggeration,
  setZExaggerationPref,
  type OrbitState,
  type SceneState,
} from './sceneState.js';
import { updateZapisHaloResolution } from './zapisHalo3d.js';
import { recordTagsOf } from './visibility3d.js';
import { svgSizeOf, updateSpriteVisibility } from './sprites3d.js';
import {
  buildSceneObjects,
  clearSceneObjects,
  collectGeomCoords,
  computeObjektyBbox,
} from './sceneBuilder.js';

// Veřejné funkce přesunutých částí scény — threeScene.ts zůstává vstupním
// bodem (R3 zadání rozdeleni-velkych-modulu).
export {
  getUseSvgSymbols,
  isTerrainVisible,
  getBasemap,
  getZExaggeration,
  isThreeSceneReady,
  getThreeCanvasSize,
} from './sceneState.js';
export { refreshThreeVisibility } from './visibility3d.js';

const HIGHLIGHT_COLOR = 0x39ff14;

/** Buffer kolem JVF dat pro stahovaný terén (m) — režim jednoho projektu. */
const TERRAIN_BUFFER_M = 300;
/**
 * Buffer kolem JVF dat pro stahovaný terén (m) — režim více projektů.
 * Při ≥2 projektech se terén stahuje pro KAŽDÝ projekt zvlášť (jeho bbox +
 * tohle okolí), nikoli pro společný bbox všech projektů. Dva projekty
 * napříč republikou by jinak vytvořily obří společný bbox a stáhly by se
 * megabajty rasteru přes prázdnou plochu mezi nimi.
 */
const TERRAIN_BUFFER_MULTI_M = 800;
/** Rozlišení terénního meshe (vertexů na hranu). */
const TERRAIN_RESOLUTION = 256;

/**
 * Probíhající načítání terénu aktuální scény — souběžná volání
 * `ensureTerrainLoaded` (automatické po startu scény + tlačítko Terén)
 * sdílí jeden běh, jinak by druhý přidal do scény druhou sadu meshů.
 */
let terrainLoad: { gen: number; promise: Promise<void> } | null = null;

/**
 * Rozšíření `WEBGL_lose_context` plátna — získává se při vzniku scény, dokud
 * kontext žije (na ztraceném kontextu `getExtension` vrací `null`). Plátno
 * je pořád stejné (`#three-canvas`), kontext i rozšíření sdílí všechny scény.
 */
const loseContextExts = new WeakMap<HTMLCanvasElement, WEBGL_lose_context>();

/** Posluchači ztráty / obnovy WebGL kontextu (R9). */
const contextLostListeners = new Set<() => void>();
const contextRestoredListeners = new Set<() => void>();

/**
 * Prohlížeč odebral 3D scéně WebGL kontext (uspání, přetížená grafika, mnoho
 * záložek) — plátno je černé, smyčka vykreslování stojí.
 */
export function onContextLost(listener: () => void): () => void {
  contextLostListeners.add(listener);
  return () => contextLostListeners.delete(listener);
}

/** Prohlížeč WebGL kontext vrátil — scénu je třeba postavit znovu. */
export function onContextRestored(listener: () => void): () => void {
  contextRestoredListeners.add(listener);
  return () => contextRestoredListeners.delete(listener);
}

/** Je kontext aktuální 3D scény ztracený? */
export function isThreeContextLost(): boolean {
  const state = getSceneState();
  return state?.contextLost ?? false;
}

/**
 * Požádá o obnovu ztraceného WebGL kontextu (`WEBGL_lose_context.restoreContext`).
 * Po skutečné ztrátě ho prohlížeč obnoví i sám (díky `preventDefault`), žádost
 * je jen urychlí; při nepovolené obnově prohlížeč vrátí jen chybu WebGL.
 * Vrací `true`, pokud se o obnovu žádalo.
 */
export function requestThreeContextRestore(): boolean {
  const state = getSceneState();
  if (!state?.contextLost) return false;
  const ext = loseContextExts.get(state.renderer.domElement);
  if (!ext) return false;
  try {
    ext.restoreContext();
    return true;
  } catch (err) {
    console.warn('[3D] obnovu WebGL kontextu nejde vyžádat', err);
    return false;
  }
}

/** Jen e2e (dev háček `loseContext3d`): nasimuluje ztrátu WebGL kontextu. */
export function loseThreeContextForTest(): boolean {
  const state = getSceneState();
  if (!state || state.contextLost) return false;
  const ext = loseContextExts.get(state.renderer.domElement);
  if (!ext) return false;
  ext.loseContext();
  return true;
}

/** Posluchači selhání automatického načtení terénu po startu scény (R8). */
const terrainLoadFailedListeners = new Set<(err: unknown) => void>();

/**
 * Zaregistruje posluchače „terén se nepodařilo načíst" — volá se, když
 * selže automatické načtení terénu po startu 3D scény (terén byl zapnutý
 * z dřívějška). Terén je v tu chvíli už vypnutý (`isTerrainVisible()`).
 * Selhání ručního zapnutí (`setTerrainVisible`) hlásí volající sám.
 */
export function onTerrainLoadFailed(listener: (err: unknown) => void): () => void {
  terrainLoadFailedListeners.add(listener);
  return () => terrainLoadFailedListeners.delete(listener);
}

/** Čítač requestů podkladu — zahazuje zastaralé asynchronní výsledky
 *  při rychlém přepínání vrstev. */
let basemapRequestId = 0;

/** Je barva vnímaná jako světlá? (relativní luminance přes práh 0,5) */
function isLightColor(color: string): boolean {
  const c = new THREE.Color(color);
  return 0.299 * c.r + 0.587 * c.g + 0.114 * c.b > 0.5;
}

/**
 * Barvy mřížky (centerLine, grid) podle jasu pozadí. Mřížka má být jemná —
 * tmavě modrá varianta na tmavém pozadí by na světlém působila jako výrazné
 * černé čáry, proto na světlém pozadí používáme světle šedou.
 */
function gridColorsFor(background: string): [number, number] {
  return isLightColor(background)
    ? [0xb8b8c0, 0xd6d6dd]
    : [0x222244, 0x1a1a2e];
}

function createGrid(background: string): THREE.GridHelper {
  const [center, grid] = gridColorsFor(background);
  return new THREE.GridHelper(200000, 20, center, grid);
}

export function setThreeBackground(color: string): void {
  const state = getSceneState();
  setBackgroundPref(color);
  if (state) {
    state.scene.background = new THREE.Color(color);
    // Vyměnit mřížku za variantu čitelnou na novém pozadí (GridHelper má
    // barvy zapečené ve vertex colors — nelze je změnit na existující instanci).
    state.scene.remove(state.grid);
    state.grid.geometry.dispose();
    (state.grid.material as THREE.Material).dispose();
    state.grid = createGrid(color);
    state.scene.add(state.grid);
    requestThreeRender();
    // Překryvy: pozadí motivu pod nimi (bez podkladu) a varianty vrstev
    // pro tmavý motiv (bílý katastr) → přeskládat texturu.
    if (overlayTextureLayers().length > 0) {
      void applyCurrentBasemap().catch((err) => console.error('[překryv] přehoz na terén selhal', err));
    }
  }
}

export function setUseSvgSymbols(value: boolean): void {
  const state = getSceneState();
  if (getUseSvgSymbols() === value) return;
  setUseSvgSymbolsPref(value);
  // Při běžící scéně znovu postav objekty (kamera zůstane).
  if (state) rebuildSceneGeometry(getZExaggeration());
}

function updateCamera(camera: THREE.PerspectiveCamera, orbit: OrbitState): void {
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

function createPivotMarker(): THREE.Object3D {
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

function attachOrbitControls(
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

export function initThreeScene(
  canvas: HTMLCanvasElement,
  objekty: ObjektovyTyp[],
  zExaggeration = 1
): void {
  disposeThreeScene();
  nextSceneGeneration();

  // Fresh orbit state per session (žádné module-level globals, aby HMR a reinit
  // neskládali starou a novou scénu dohromady).
  const orbit: OrbitState = {
    dragMode: 'none',
    prevMouse: { x: 0, y: 0 },
    spherical: { theta: 0, phi: Math.PI / 3, radius: 50000 },
    center: new THREE.Vector3(0, 0, 0),
  };

  const width = canvas.clientWidth;
  const height = canvas.clientHeight;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(getBackground());

  const camera = new THREE.PerspectiveCamera(60, width / height, 1, 10000000);
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  // updateStyle = false: nech CSS (`width/height: 100%`) řídit display rozměr
  // canvasu. setSize jinak přepíše inline style a canvas se přestane chovat
  // responzivně — drží si první velikost a po zúžení rodiče vyčuhuje pod
  // sousedy. Synchronizujeme jen framebuffer (atributy width/height).
  renderer.setSize(width, height, false);
  renderer.setPixelRatio(window.devicePixelRatio);
  if (!loseContextExts.has(canvas)) {
    const ext = renderer.getContext().getExtension('WEBGL_lose_context');
    if (ext) loseContextExts.set(canvas, ext);
  }
  // Textury terénu (podklad + překryvy) v co nejlepší kvalitě, kterou GPU zvládne.
  configureTerrainTextures({
    maxTextureSize: renderer.capabilities.maxTextureSize,
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy(),
  });

  // Ambient + directional light
  scene.add(new THREE.AmbientLight(0xffffff, 0.6));
  const dirLight = new THREE.DirectionalLight(0xffffff, 0.8);
  dirLight.position.set(1, 2, 1);
  scene.add(dirLight);

  // Grid helper — barvy podle aktuálního pozadí (světlé/tmavé)
  const grid = createGrid(getBackground());
  scene.add(grid);

  // Compute centroid AND bbox from all points
  let sumX = 0, sumY = 0, sumZ = 0, count = 0;
  let minX = +Infinity, maxX = -Infinity, minY = +Infinity, maxY = -Infinity;

  function addCoord(x: number, y: number, z: number): void {
    sumX += x; sumY += y; sumZ += z; count++;
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
  }

  for (const ot of objekty) {
    for (const zaz of ot.zaznamy) {
      for (const geom of zaz.geometrie) {
        collectGeomCoords(geom, addCoord);
      }
    }
  }

  const cx = count > 0 ? sumX / count : 0;
  const cy = count > 0 ? sumY / count : 0;
  const cz = count > 0 ? sumZ / count : 0;

  setZExaggerationPref(zExaggeration);
  const spriteObjects: THREE.Object3D[] = [];
  timed('scene3d', () => buildSceneObjects(scene, objekty, cx, cy, cz, zExaggeration, spriteObjects));

  // Set initial camera radius from bounding box
  if (count > 0) {
    let maxSpread = 0;

    function measureCoords(coords: number[], dim: number): void {
      for (let i = 0; i < coords.length; i += dim) {
        const dx = (coords[i] ?? 0) - cx;
        const dz = (coords[i + 1] ?? 0) - cy;
        maxSpread = Math.max(maxSpread, Math.sqrt(dx * dx + dz * dz));
      }
    }

    for (const ot of objekty) {
      for (const zaz of ot.zaznamy) {
        for (const geom of zaz.geometrie) {
          if (geom.type === 'Point') {
            const dx = (geom.data.coordinates[0] ?? 0) - cx;
            const dz = (geom.data.coordinates[1] ?? 0) - cy;
            maxSpread = Math.max(maxSpread, Math.sqrt(dx * dx + dz * dz));
          } else if (geom.type === 'LineString') {
            measureCoords(geom.data.coordinates, geom.data.srsDimension > 0 ? geom.data.srsDimension : 2);
          } else if (geom.type === 'Polygon') {
            measureCoords(geom.data.exterior, geom.data.srsDimension > 0 ? geom.data.srsDimension : 2);
          } else if (geom.type === 'MultiCurve') {
            for (const curve of geom.data.curves) {
              measureCoords(curve.coordinates, curve.srsDimension > 0 ? curve.srsDimension : 2);
            }
          }
        }
      }
    }

    orbit.spherical.radius = maxSpread > 0 ? maxSpread * 2 : 5000;
  }

  const controlsAbort = new AbortController();
  attachOrbitControls(canvas, camera, orbit, controlsAbort.signal);

  let animFrameId: number | null = null;

  // Kreslí se jen po změně (`requestThreeRender`, viewer3d/renderRequest.ts) —
  // v klidu scéna nezatěžuje GPU ani CPU; smyčka jen zkontroluje příznak.
  function animate(): void {
    animFrameId = requestAnimationFrame(animate);
    if (takeThreeRenderRequest()) renderer.render(scene, camera);
  }

  requestThreeRender();
  animate();

  // Ztráta WebGL kontextu (R9): `preventDefault` je nutný, jinak ho prohlížeč
  // nikdy neobnoví. Smyčka vykreslování se zastaví a posluchači (toggle3d)
  // nabídnou obnovení nebo návrat do 2D. Po obnově se scéna staví znovu
  // (posluchači `onContextRestored`); do té doby se aspoň znovu rozběhne
  // smyčka (three.js si kontext po obnově inicializuje sám).
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    if (animFrameId !== null) cancelAnimationFrame(animFrameId);
    animFrameId = null;
    const state = getSceneState();
    if (state) state.contextLost = true;
    console.warn('[3D] WebGL kontext ztracen');
    for (const listener of contextLostListeners) listener();
  }, { signal: controlsAbort.signal });
  canvas.addEventListener('webglcontextrestored', () => {
    const state = getSceneState();
    if (state) state.contextLost = false;
    requestThreeRender();
    if (animFrameId === null) animate();
    for (const listener of contextRestoredListeners) listener();
  }, { signal: controlsAbort.signal });

  const pivotMarker = createPivotMarker();
  scene.add(pivotMarker);

  const dataBbox: BBox | null = count > 0
    ? { minX, minY, maxX, maxY }
    : null;

  // Terén: při ≥2 projektech stahuj zvlášť kolem KAŽDÉHO projektu (jeho bbox +
  // TERRAIN_BUFFER_MULTI_M), ne přes společný bbox — dva projekty napříč
  // republikou by jinak stáhly obří raster přes prázdnou plochu mezi nimi.
  const projects = getProjects();
  const terrainMulti = projects.length >= 2;
  const terrainBboxes: BBox[] = terrainMulti
    ? projects
        .map((p) => computeObjektyBbox(p.dtm.objekty))
        .filter((b): b is BBox => b !== null)
    : dataBbox
      ? [dataBbox]
      : [];
  const terrainBuffer = terrainMulti ? TERRAIN_BUFFER_MULTI_M : TERRAIN_BUFFER_M;

  const state: SceneState = {
    scene,
    camera,
    renderer,
    animFrameId: null,
    initialRadius: orbit.spherical.radius,
    cx,
    cy,
    cz,
    dataBbox,
    terrainBboxes,
    terrainBuffer,
    objekty,
    orbit,
    pivotMarker,
    grid,
    terrainMeshes: [],
    controlsAbort,
    spriteObjects,
    contextLost: false,
  };
  setSceneState(state);
  Object.defineProperty(state, 'animFrameId', {
    get() { return animFrameId; },
    set(v) { animFrameId = v; },
  });
  // Počáteční synchronizace kamery + markeru
  updateCamera(camera, orbit);

  // Pokud byl terén zapnutý z předchozí relace, načti ho pro aktuální bboxy.
  // Scéna se kreslí hned, terén dobíhá na pozadí. Selhání se ohlásí
  // posluchačům (`onTerrainLoadFailed`) a terén se vypne; výsledek zaniklé
  // scény `ensureTerrainLoaded` zahodí bez chyby, takže se nehlásí.
  if (isTerrainVisible() && terrainBboxes.length > 0) {
    const gen = getSceneGeneration();
    ensureTerrainLoaded().catch((err: unknown) => {
      if (gen !== getSceneGeneration()) return;
      console.error('[terén] automatické načtení selhalo', err);
      setTerrainVisiblePref(false);
      for (const listener of terrainLoadFailedListeners) listener(err);
    });
  }
}

// Rebuild only geometry (preserves camera). Terén zůstává ve scéně, jen
// přepočítáme Y souřadnice jeho vertexů dle nového zExaggeration.
export function rebuildSceneGeometry(zExaggeration: number): void {
  const state = getSceneState();
  if (!state) return;
  setZExaggerationPref(zExaggeration);
  clearThreeHighlight();
  clearSceneObjects(state.scene, state.spriteObjects);
  buildSceneObjects(state.scene, state.objekty, state.cx, state.cy, state.cz, zExaggeration, state.spriteObjects);
  updateSpriteVisibility(state.spriteObjects, state.camera, state.renderer.domElement.clientHeight);
  for (const mesh of state.terrainMeshes) {
    updateTerrainZExaggeration(mesh, zExaggeration);
  }
  requestThreeRender();
}

export function disposeThreeScene(): void {
  const state = getSceneState();
  // Nová generace i bez scény — rozběhnuté načítání patří k zaniklé scéně.
  nextSceneGeneration();
  if (!state) return;
  if (state.animFrameId !== null) {
    cancelAnimationFrame(state.animFrameId);
  }
  // Odpojit všechny DOM event listenery registrované v attachOrbitControls
  state.controlsAbort.abort();
  // Uvolnit highlight overlay (má vlastní klonované geometrie/materiály)
  clearThreeHighlight();
  // Uvolnit geometrie + materiály všech datových objektů
  clearSceneObjects(state.scene, state.spriteObjects);
  // Uvolnit terénní meshe (cache rasteru zůstává — znovupoužitelné při re-initu)
  for (const mesh of state.terrainMeshes) {
    state.scene.remove(mesh);
    disposeTerrainMesh(mesh);
  }
  state.terrainMeshes = [];
  state.renderer.dispose();
  setSceneState(null);
}

// ── Terén (ČÚZK DMR5G) ───────────────────────────────────────────────────────

/**
 * Zapne/vypne terén. Při zapnutí (a existujících datech) asynchronně stáhne
 * raster a sestaví mesh. Při vypnutí jen skryje mesh (cache zachována).
 *
 * @throws při síťové/parsing chybě — volající (toggle3d.ts) handluje alert +
 *         uncheck checkboxu.
 */
export async function setTerrainVisible(visible: boolean): Promise<void> {
  const state = getSceneState();
  setTerrainVisiblePref(visible);
  if (!state) return;
  if (visible) {
    await ensureTerrainLoaded();
  } else {
    for (const mesh of state.terrainMeshes) mesh.visible = false;
    requestThreeRender();
  }
}

/**
 * Načte terén, pokud ještě není ve scéně. Idempotentní. Při více projektech
 * načítá jednu terénní dlaždici PER projekt (viz `terrainBboxes`), jinak jednu
 * pro celý bbox dat. Jednotlivé dlaždice se stahují paralelně a nezávisle —
 * selhání jedné (např. jeden projekt mimo pokrytí DMR5G) neshodí ostatní.
 */
function ensureTerrainLoaded(): Promise<void> {
  const state = getSceneState();
  if (!state || state.terrainBboxes.length === 0) return Promise.resolve();
  if (state.terrainMeshes.length > 0) {
    for (const mesh of state.terrainMeshes) mesh.visible = true;
    requestThreeRender();
    return Promise.resolve();
  }
  const gen = getSceneGeneration();
  if (terrainLoad?.gen === gen) return terrainLoad.promise;
  const promise = loadTerrainForScene(gen).finally(() => {
    if (terrainLoad?.promise === promise) terrainLoad = null;
  });
  terrainLoad = { gen, promise };
  return promise;
}

/** Stáhne a vloží terén do scény generace `gen` (jeden běh, viz `ensureTerrainLoaded`). */
async function loadTerrainForScene(gen: number): Promise<void> {
  let state = getSceneState();
  if (!state) return;
  const centroid: [number, number, number] = [state.cx, state.cy, state.cz];
  const buffer = state.terrainBuffer;
  const results = await Promise.allSettled(
    state.terrainBboxes.map((bbox) =>
      loadTerrainMesh(bbox, {
        buffer,
        resolution: TERRAIN_RESOLUTION,
        centroid,
        zExaggeration: getZExaggeration(),
      })
    )
  );
  state = getSceneState();
  // Scéna mohla mezitím zaniknout nebo být nahrazená novou (přepnutí 2D/3D,
  // nový soubor) — zahodit výsledky a nehlásit chybu (patří k zaniklé scéně).
  if (!isCurrentScene(gen) || !state) {
    for (const r of results) if (r.status === 'fulfilled') disposeTerrainMesh(r.value);
    return;
  }
  const meshes: THREE.Group[] = [];
  const failures: unknown[] = [];
  for (const r of results) {
    if (r.status === 'fulfilled') {
      const mesh = r.value;
      mesh.userData[TERRAIN_TAG] = true;
      // Terén záměrně nedostává DATA_TAG — pro pick (pickPointFromClient) není
      // cílem (nemá jvfObjectId), `clearSceneObjects` ho vynechá dle TERRAIN_TAG.
      state.scene.add(mesh);
      meshes.push(mesh);
    } else {
      failures.push(r.reason);
    }
  }
  state.terrainMeshes = meshes;
  requestThreeRender();
  // Selhaly-li VŠECHNY dlaždice, propaguj chybu — toggle3d ukáže alert a
  // odškrtne checkbox. Uspěla-li aspoň jedna, jen zaloguj ty neúspěšné.
  if (meshes.length === 0) {
    throw failures[0] instanceof Error ? failures[0] : new Error('Terén se nepodařilo načíst.');
  }
  if (failures.length > 0) {
    console.warn(`[terén] ${failures.length} z ${results.length} dlaždic terénu se nepodařilo načíst`, failures);
  }
  // Byl-li zvolen podklad, aplikuj ho na nové meshe. Fire-and-forget:
  // selhání podkladu nesmí rozbít terén ani scénu.
  if (getBasemap() !== 'none' || overlayTextureLayers().length > 0) {
    void applyCurrentBasemap().catch((err) => {
      console.error('[basemap] načtení podkladu selhalo', err);
    });
  }
}

// ── Podkladová mapa na terénu (ČÚZK ZM / Ortofoto) ──────────────────────────

/**
 * Zvolí podkladovou mapu texturovanou na terén DMR. `'none'` vrátí
 * hypsometrické obarvení. Volba persistuje přes re-init scény; texturu
 * aplikuje, jakmile je terén načtený (viz `ensureTerrainLoaded`).
 *
 * @throws při síťové chybě (žádná dlaždice) — volající handluje UI stav.
 */
export async function setBasemap(kind: BasemapKind | 'none'): Promise<void> {
  setBasemapPref(kind);
  await applyCurrentBasemap();
}

/**
 * Aplikuje aktuálně zvolený podklad na existující terénní meshe. Každá dlaždice
 * má vlastní bbox → skládá se pro ni vlastní textura (viz `getTerrainRealBbox`).
 * Dlaždice se zpracují paralelně; zastaralý výsledek zahodí `reqId`.
 */
async function applyCurrentBasemap(): Promise<void> {
  const state = getSceneState();
  const reqId = ++basemapRequestId;
  const gen = getSceneGeneration();
  if (!state || state.terrainMeshes.length === 0) return;
  const overlays = overlayTextureLayers();
  if (getBasemap() === 'none' && overlays.length === 0) {
    for (const mesh of state.terrainMeshes) {
      removeBasemapFromTerrain(mesh); // odebere i podrobný výřez
      detailKeys.delete(mesh);
    }
    requestThreeRender();
    return;
  }
  const request = {
    basemap: getBasemap(),
    overlays,
    background: getBackground(),
  };
  // Bez podkladu (jen překryvy přes pozadí) plná sytost textury.
  const opacity = getBasemap() === 'none' ? 1 : getBasemapOpacity();
  await Promise.all(
    state.terrainMeshes.map(async (mesh) => {
      const bbox = getTerrainRealBbox(mesh);
      if (!bbox) return;
      const texture = await loadTerrainTexture(bbox, request);
      // Mezitím mohl uživatel přepnout podklad nebo scéna zanikla / byla
      // nahrazena (mesh patří staré scéně) — zahodit.
      if (reqId !== basemapRequestId || !isCurrentScene(gen)) {
        if (texture.userData['ownedComposite'] === true) texture.dispose();
        return;
      }
      applyBasemapToTerrain(mesh, texture, opacity);
      requestThreeRender();
    })
  );
  // Podrobný výřez kolem pohledu podle nového podkladu / překryvů.
  if (isCurrentScene(gen)) scheduleTerrainDetail();
}

/**
 * Vybrané služby zapnutých překryvů (DTM ČR, katastr) pro přehoz na terén,
 * v pořadí vykreslování; vrstvy už podle motivu (bílý katastr v tmavém).
 */
function overlayTextureLayers(): OverlayTextureLayer[] {
  const out: OverlayTextureLayer[] = [];
  for (const state of getOverlayStates()) {
    if (!state.isEnabled()) continue;
    for (const svc of state.def.services) {
      const names = state.getSelection(svc.id);
      if (names.length === 0) continue;
      out.push({ url: svc.wmsUrl, layers: themedLayerNames(svc, names), opacity: state.getOpacity() });
    }
  }
  return out;
}

// ── Podrobný výřez textury terénu kolem pohledu ───────────────────────────────
// Celková textura terénu (až 4096 px na celý výřez dat) je hrubé pozadí.
// Při přiblížení se kolem středu pohledu (orbit.center) stáhne podrobnější
// výřez — podklad i překryvy v rozlišení podle vzdálenosti kamery — a nanese
// se přes terén. Stahuje se jen „rozumné okolí pohledu": velikost podle
// radiusu orbitu, zaokrouhlená na mocninu 2 a střed na mřížku (drobné posuny
// nic nestahují), jen když je výrazně jemnější než celková textura,
// a až po zastavení kamery.

/** Delší strana textury podrobného výřezu (px). */
const DETAIL_PX = 2048;
/** Polovina strany výřezu = radius orbitu × tento koeficient (pokryje pohled). */
const DETAIL_HALF_PER_RADIUS = 1.2;
const DETAIL_MIN_HALF_M = 32;
let detailTimer: ReturnType<typeof setTimeout> | null = null;
let detailRequestId = 0;
/** Klíč aktuálního výřezu per terénní mesh (bez změny se nic nestahuje). */
const detailKeys = new WeakMap<THREE.Group, string>();

function scheduleTerrainDetail(): void {
  if (detailTimer) clearTimeout(detailTimer);
  detailTimer = setTimeout(() => {
    detailTimer = null;
    void updateTerrainDetail().catch((err) => console.error('[terén] podrobný výřez selhal', err));
  }, 400);
}

function clearTerrainDetail(mesh: THREE.Group): void {
  if (detailKeys.has(mesh)) {
    setTerrainDetail(mesh, null, null, 1);
    detailKeys.delete(mesh);
    requestThreeRender();
  }
}

async function updateTerrainDetail(): Promise<void> {
  const state = getSceneState();
  if (!state || state.terrainMeshes.length === 0) return;
  const reqId = ++detailRequestId;
  const gen = getSceneGeneration();
  const overlays = overlayTextureLayers();
  if (getBasemap() === 'none' && overlays.length === 0) {
    for (const mesh of state.terrainMeshes) clearTerrainDetail(mesh);
    return;
  }
  const center = sceneToSjtsk(state.orbit.center);
  if (!center) return;
  const half = 2 ** Math.ceil(Math.log2(Math.max(DETAIL_MIN_HALF_M, state.orbit.spherical.radius * DETAIL_HALF_PER_RADIUS)));
  const grid = half / 2;
  const cx = Math.round(center[0] / grid) * grid;
  const cy = Math.round(center[1] / grid) * grid;
  const opacity = getBasemap() === 'none' ? 1 : getBasemapOpacity();
  const signature = JSON.stringify([getBasemap(), overlays, getBackground()]);

  await Promise.all(state.terrainMeshes.map(async (mesh) => {
    const real = getTerrainRealBbox(mesh);
    if (!real) return;
    const span = Math.max(real.maxX - real.minX, real.maxY - real.minY);
    const baseRes = span / getMaxTexturePx();
    const patch = {
      minX: Math.max(real.minX, cx - half),
      minY: Math.max(real.minY, cy - half),
      maxX: Math.min(real.maxX, cx + half),
      maxY: Math.min(real.maxY, cy + half),
    };
    const patchRes = Math.max(patch.maxX - patch.minX, patch.maxY - patch.minY) / DETAIL_PX;
    // Mimo terén, nebo výřez není výrazně jemnější než celková textura → bez výřezu.
    if (patch.maxX <= patch.minX || patch.maxY <= patch.minY || patchRes > baseRes * 0.6) {
      clearTerrainDetail(mesh);
      return;
    }
    const key = `${signature}|${patch.minX},${patch.minY},${patch.maxX},${patch.maxY}`;
    if (detailKeys.get(mesh) === key) return;
    const texture = await loadTerrainTexture(patch, {
      basemap: getBasemap(),
      overlays,
      background: getBackground(),
      maxPx: DETAIL_PX,
      transparentBorder: true,
    });
    if (reqId !== detailRequestId || !isCurrentScene(gen) || !getSceneState()?.terrainMeshes.includes(mesh)) {
      texture.dispose();
      return;
    }
    setTerrainDetail(mesh, texture, patch, opacity);
    detailKeys.set(mesh, key);
    requestThreeRender();
  }));
}

/**
 * Přeskládá texturu terénu po změně překryvu (zapnutí, výběr, sytost).
 * Bez načteného terénu nic nedělá — překryvy se nanesou po jeho načtení.
 */
export async function refreshTerrainTexture(): Promise<void> {
  await applyCurrentBasemap();
}

/** Nastaví průhlednost podkladové textury (0–1). */
export function setBasemapOpacity(value: number): void {
  const state = getSceneState();
  setBasemapOpacityPref(Math.max(0, Math.min(1, value)));
  if (!state) return;
  for (const mesh of state.terrainMeshes) {
    setBasemapOpacityOnTerrain(mesh, getBasemapOpacity());
  }
  requestThreeRender();
}

/**
 * Zahodí cache rasterů (volat při nahrání nového JVF souboru).
 * Terénní meshe jsou v disposeThreeScene uvolněny automaticky při re-init scény.
 */
export function invalidateTerrainCache(): void {
  const state = getSceneState();
  clearTerrainCache();
  clearBasemapTextureCache();
  if (!state) return;
  for (const mesh of state.terrainMeshes) {
    state.scene.remove(mesh);
    disposeTerrainMesh(mesh);
  }
  state.terrainMeshes = [];
  requestThreeRender();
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

export function resizeThreeScene(canvas: HTMLCanvasElement): void {
  const state = getSceneState();
  if (!state) return;
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (width === 0 || height === 0) return;
  state.camera.aspect = width / height;
  state.camera.updateProjectionMatrix();
  state.renderer.setSize(width, height, false);
  updateZapisHaloResolution(width, height);
}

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

/**
 * Animovaný zoom 3D kamery na bounding box objektu. Nastavuje orbit.center
 * do středu bboxu a upravuje radius dle velikosti.
 */
/** Počet značek v liniích ve 3D scéně (0 bez scény) — ladění, e2e. */
export function getLineSymbol3dCount(): number {
  const state = getSceneState();
  return state ? countLineSymbols3d(state.scene) : 0;
}

/**
 * Velikost 3D scény (objekty, volání kreslení posledního snímku, SVG sprity
 * a z nich ty s načtenou texturou) a počet vykreslených snímků od vzniku
 * rendereru (`frames`) — ladění, e2e, měření výkonu.
 */
export function getScene3dStats(): {
  objects: number; drawCalls: number; frames: number; sprites: number; spritesLoaded: number; spritesVisible: number;
  dotsVisible: number; maxSpritePx: number;
} | null {
  const state = getSceneState();
  if (!state) return null;
  const { camera } = state;
  const pxPerMeter = (state.renderer.domElement.clientHeight || 600) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  let maxSpritePx = 0;
  let objects = 0;
  let sprites = 0;
  let spritesLoaded = 0;
  let spritesVisible = 0;
  let dotsVisible = 0;
  state.scene.traverse((o) => {
    objects++;
    if (o.userData['jvfDotFor'] && o.visible) dotsVisible++;
    if (!(o instanceof THREE.Sprite)) return;
    sprites++;
    if (o.visible) {
      spritesVisible++;
      const dist = camera.position.distanceTo(o.position) || 1;
      maxSpritePx = Math.max(maxSpritePx, (Math.max(o.scale.x, o.scale.y) * pxPerMeter) / dist);
    }
    const map = (o.material as THREE.SpriteMaterial).map;
    if (map && svgSizeOf(map) && (map.image as HTMLCanvasElement).width > 1) spritesLoaded++;
  });
  const { calls: drawCalls, frame: frames } = state.renderer.info.render;
  return { objects, drawCalls, frames, sprites, spritesLoaded, spritesVisible, dotsVisible, maxSpritePx };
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
 * Viditelné záznamy ve 3D scéně: klíč `vrstva::id` → značky záznamu
 * (pro e2e kontrolu filtrů přes `__jvfDebug`). `null` bez scény.
 */
export function getVisibleRecords3d(): Map<string, RecordTags | undefined> | null {
  const state = getSceneState();
  if (!state) return null;
  const out = new Map<string, RecordTags | undefined>();
  state.scene.traverse((o) => {
    if (o.userData[DATA_TAG] === undefined || !o.visible) return;
    out.set(`${o.userData[DATA_TAG]}::${o.userData['jvfObjectId']}`, recordTagsOf(o));
  });
  return out;
}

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

/** Plynulá animace orbit.center a radius. */
function animateCameraTo(target: THREE.Vector3, targetRadius: number, durationMs = 500): void {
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

// ── Podpora měření ve 3D (viewer3d/measure3d.ts) ─────────────────────────────
// Scéna: x = X − cx, z = cy − Y, y = (Z − cz) · převýšení. Měření drží body
// v S-JTSK se skutečnou výškou, scénu jen kreslí.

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

/** Počet viditelných načtených dílů terénu (změna = přepočítat výšky přehozů). */
export function getVisibleTerrainCount(): number {
  const state = getSceneState();
  return state ? state.terrainMeshes.filter((g) => g.visible).length : 0;
}
