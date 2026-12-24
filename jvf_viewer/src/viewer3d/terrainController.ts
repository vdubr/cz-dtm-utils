/**
 * Terén ve 3D scéně (ČÚZK DMR5G): zapnutí / vypnutí a načtení dlaždic
 * terénu (jeden běh na scénu, zastaralé výsledky zahazuje generace scény),
 * podkladová mapa a překryvy na terénu, jejich průhlednost a podrobný výřez
 * textury kolem pohledu. Předvolby (terén, podklad, průhlednost) drží
 * `sceneState.ts`, aby přežily zrušení scény.
 */
import * as THREE from 'three';
import {
  loadTerrainMesh,
  disposeTerrainMesh,
  clearTerrainCache,
  getTerrainRealBbox,
  applyBasemapToTerrain,
  removeBasemapFromTerrain,
  setTerrainDetail,
  setBasemapOpacityOnTerrain,
} from './terrain.js';
import {
  loadTerrainTexture,
  clearBasemapTextureCache,
  getMaxTexturePx,
  type BasemapKind,
  type OverlayTextureLayer,
} from './basemapTexture.js';
import { themedLayerNames } from '../state/overlayCatalog.js';
import { getOverlayStates } from '../state/overlays.js';
import { requestThreeRender } from './renderRequest.js';
import {
  TERRAIN_TAG,
  getSceneState,
  getSceneGeneration,
  isCurrentScene,
  getBackground,
  getBasemap,
  setBasemapPref,
  getBasemapOpacity,
  setBasemapOpacityPref,
  getZExaggeration,
  setTerrainVisiblePref,
} from './sceneState.js';
import { sceneToSjtsk } from './sceneProjection.js';

/** Buffer kolem JVF dat pro stahovaný terén (m) — režim jednoho projektu. */
export const TERRAIN_BUFFER_M = 300;
/**
 * Buffer kolem JVF dat pro stahovaný terén (m) — režim více projektů.
 * Při ≥2 projektech se terén stahuje pro KAŽDÝ projekt zvlášť (jeho bbox +
 * tohle okolí), nikoli pro společný bbox všech projektů. Dva projekty
 * napříč republikou by jinak vytvořily obří společný bbox a stáhly by se
 * megabajty rasteru přes prázdnou plochu mezi nimi.
 */
export const TERRAIN_BUFFER_MULTI_M = 800;
/** Rozlišení terénního meshe (vertexů na hranu). */
const TERRAIN_RESOLUTION = 256;

/**
 * Probíhající načítání terénu aktuální scény — souběžná volání
 * `ensureTerrainLoaded` (automatické po startu scény + tlačítko Terén)
 * sdílí jeden běh, jinak by druhý přidal do scény druhou sadu meshů.
 */
let terrainLoad: { gen: number; promise: Promise<void> } | null = null;

/** Čítač requestů podkladu — zahazuje zastaralé asynchronní výsledky
 *  při rychlém přepínání vrstev. */
let basemapRequestId = 0;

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
export function ensureTerrainLoaded(): Promise<void> {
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
export async function applyCurrentBasemap(): Promise<void> {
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
export function overlayTextureLayers(): OverlayTextureLayer[] {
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

export function scheduleTerrainDetail(): void {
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

/** Počet viditelných načtených dílů terénu (změna = přepočítat výšky přehozů). */
export function getVisibleTerrainCount(): number {
  const state = getSceneState();
  return state ? state.terrainMeshes.filter((g) => g.visible).length : 0;
}
