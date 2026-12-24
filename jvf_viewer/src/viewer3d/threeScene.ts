/**
 * 3D scéna — vstupní bod `viewer3d/`: životní cyklus scény (vznik, přestavba
 * geometrie, zrušení, změna velikosti, ztráta WebGL kontextu), pozadí
 * a mřížka, přepínač SVG značek a ladicí statistiky. Ostatní části jsou
 * v samostatných modulech (stav `sceneState`, stavba `sceneBuilder`,
 * viditelnost `visibility3d`, kamera `camera3d`, terén `terrainController`,
 * výběr `picking3d`, zvýraznění `highlight3d`, souřadnice `sceneProjection`,
 * značky `sprites3d`, lemy změn `zapisHalo3d`); jejich veřejné funkce tento
 * modul dál vyváží.
 */
import * as THREE from 'three';
import type { ObjektovyTyp } from 'jvf-parser';
import { countLineSymbols3d } from './lineSymbols3d.js';
import type { RecordTags } from '../state/recordVisibility.js';
import { getProjects } from '../state/projects.js';
import {
  updateTerrainZExaggeration,
  disposeTerrainMesh,
  type BBox,
} from './terrain.js';
import { configureTerrainTextures } from './basemapTexture.js';
import { timed } from '../util/perf.js';
import { requestThreeRender, takeThreeRenderRequest } from './renderRequest.js';
import {
  DATA_TAG,
  getSceneState,
  setSceneState,
  getSceneGeneration,
  nextSceneGeneration,
  getBackground,
  setBackgroundPref,
  getUseSvgSymbols,
  setUseSvgSymbolsPref,
  isTerrainVisible,
  setTerrainVisiblePref,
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
import {
  TERRAIN_BUFFER_M,
  TERRAIN_BUFFER_MULTI_M,
  applyCurrentBasemap,
  ensureTerrainLoaded,
  overlayTextureLayers,
} from './terrainController.js';
import { attachOrbitControls, createPivotMarker, updateCamera } from './camera3d.js';
import { clearThreeHighlight } from './highlight3d.js';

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
export {
  sceneToSjtsk,
  sjtskToScene,
  projectSceneToClient,
  addSceneOverlay,
  removeSceneOverlay,
  drapeOnTerrain,
} from './sceneProjection.js';
export {
  setTerrainVisible,
  setBasemap,
  refreshTerrainTexture,
  setBasemapOpacity,
  invalidateTerrainCache,
  getVisibleTerrainCount,
} from './terrainController.js';
export { walk3d, setPivot, zoom3d, rotate3d, resetThreeCamera } from './camera3d.js';
export {
  pickPointFromClient,
  pickFeatureFromClient,
  pickFeaturesFromClient,
  raycastForMeasure,
  rayPlaneFromClient,
  type MeasureHit,
} from './picking3d.js';
export {
  clearThreeHighlight,
  highlightThreeFeature,
  zoomToThreeExtent,
  zoomToThreeFeature,
  getThreeHighlightedRef,
  getThreeHighlightCount,
} from './highlight3d.js';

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
