/**
 * Sdílený stav 3D scény (R4 zadání rozdeleni-velkych-modulu): stav běžící
 * scény (`SceneState`, `getSceneState` / `setSceneState`), generace scény
 * pro asynchronní načítání, značky objektů scény a předvolby, které
 * přežívají zrušení scény (pozadí, SVG značky, terén, podklad, převýšení).
 * Ostatní moduly `viewer3d/` čtou a mění stav jen přes funkce tohoto modulu.
 */
import type * as THREE from 'three';
import type { ObjektovyTyp } from 'jvf-parser';
import type { BBox } from './terrain.js';
import type { BasemapKind } from './basemapTexture.js';

// Tag for scene objects that can be rebuilt/toggled (excludes lights, grid, etc.)
export const DATA_TAG = 'jvfData';
// Značky záznamu pro viditelnost (`RecordTags`: klíč vrstvy kvalifikovaný
// projektem, typ změny, úroveň, …) jedním objektem pod `RECORD_TAGS_PROP`.
// DATA_TAG zůstává čistý elementName kvůli identifikaci prvků (highlight, pick).
// Tag for highlight objects (exclude from clearSceneObjects — they live in a parallel group)
export const HIGHLIGHT_TAG = 'jvfHighlight';
/** Tag pro terén — zůstává ve scéně i při rebuildSceneGeometry. */
export const TERRAIN_TAG = 'terrain';

export type DragMode = 'none' | 'orbit' | 'pan';

export interface OrbitState {
  dragMode: DragMode;
  prevMouse: { x: number; y: number };
  spherical: { theta: number; phi: number; radius: number };
  center: THREE.Vector3;
}

export interface SceneState {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  renderer: THREE.WebGLRenderer;
  animFrameId: number | null;
  initialRadius: number;
  cx: number;
  cy: number;
  cz: number;
  /** Bbox JVF dat v S-JTSK (před aplikací centroidu). Null pokud scéna nemá data. */
  dataBbox: BBox | null;
  /**
   * Bboxy (S-JTSK), pro které se stahuje terén. Jeden projekt → `[dataBbox]`.
   * Více projektů → jeden bbox PER projekt (viz `TERRAIN_BUFFER_MULTI_M`),
   * takže se nestahuje prázdná plocha mezi vzdálenými projekty.
   */
  terrainBboxes: BBox[];
  /** Buffer (okolí v m) přidaný ke každému `terrainBboxes` při stahování. */
  terrainBuffer: number;
  objekty: ObjektovyTyp[];
  orbit: OrbitState;
  pivotMarker: THREE.Object3D;
  /** Pomocná mřížka — vyměňuje se při změně pozadí (jiné barvy pro světlé/tmavé). */
  grid: THREE.GridHelper;
  /**
   * Terénní skupiny (mesh + vrstevnice) — jedna per `terrainBboxes`. Žijí
   * napříč rebuildSceneGeometry. Prázdné pole = terén ještě nenačten / vypnut.
   */
  terrainMeshes: THREE.Group[];
  /** AbortController pro odstranění všech DOM event listenerů při dispose */
  controlsAbort: AbortController;
  /**
   * Seznam SVG sprite objektů (Point features s `useSvgSymbols`) aktuálně
   * ve scéně. Udržuje se explicitně (naplňuje `buildSceneObjects`, maže
   * `clearSceneObjects`), aby `updateSpriteVisibility` — volaná při KAŽDÉM
   * pohybu kamery (orbit/pan/zoom) — nemusela dělat `scene.traverse` přes
   * celou scénu, jen iterovat tuto malou podmnožinu.
   */
  spriteObjects: THREE.Object3D[];
  /** Prohlížeč odebral WebGL kontext (`webglcontextlost`), scéna se nekreslí. */
  contextLost: boolean;
}

let state: SceneState | null = null;

/**
 * Generace 3D scény — zvyšuje se v `initThreeScene` i `disposeThreeScene`.
 * Asynchronní funkce, které po `await` sahají na `state`, si ji uloží na
 * začátku a po `await` při neshodě výsledky uvolní a skončí: `state` mezitím
 * mohl zaniknout, ale hlavně to může být **jiná** (novější) scéna — nový
 * soubor ve 3D dělá dispose + init — a samotné `if (!state)` to nepozná.
 */
let sceneGeneration = 0;

/** Je scéna generace `gen` pořád ta aktuální (a existuje)? */
export function isCurrentScene(gen: number): boolean {
  return gen === sceneGeneration && state !== null;
}

/** Aktuální barva pozadí 3D scény. Uchovává se mimo `state`, aby volba
 *  přežila re-init při přepnutí 2D ↔ 3D a při rebuildu geometrie.
 *  Výchozí je světlé pozadí — barvy prvků z Katalogu ČÚZK počítají se
 *  světlým podkladem (stejně jako 2D mapa). */
let currentBackground = '#ffffff';

/** Přepínač: renderovat Point features jako SVG sprity (true) nebo jako
 *  `THREE.Points` (false, původní chování). Platí jen pro 3D. */
let useSvgSymbols = false;

/** Přepínač zobrazení terénu (ČÚZK DMR5G). Persistuje přes re-init scény. */
let terrainVisible = false;

/** Zvolený podklad na terénu ('none' = hypsometrie). Persistuje přes re-init. */
let currentBasemap: BasemapKind | 'none' = 'none';

/** Průhlednost podkladové textury (0–1). Persistuje přes re-init. */
let basemapOpacity = 0.85;

export function getUseSvgSymbols(): boolean {
  return useSvgSymbols;
}

/** Naposledy použitá hodnota zExaggeration — potřebujeme ji, když
 *  rebuildujeme scénu mimo UI (např. při přepnutí SVG toggle). */
let lastZExaggeration = 1;

export function isTerrainVisible(): boolean {
  return terrainVisible;
}

export function getBasemap(): BasemapKind | 'none' {
  return currentBasemap;
}

/** Je 3D scéna inicializovaná? */
export function isThreeSceneReady(): boolean {
  return state !== null;
}

/** Aktuální převýšení Z ve scéně. */
export function getZExaggeration(): number {
  return lastZExaggeration;
}

/** Velikost vykreslovací plochy v px (pro tloušťku čar LineMaterial). */
export function getThreeCanvasSize(): { width: number; height: number } | null {
  if (!state) return null;
  const c = state.renderer.domElement;
  return { width: c.clientWidth, height: c.clientHeight };
}

// ── Přístup ke stavu (čtení a zápis) ─────────────────────────────────────────

/** Stav běžící 3D scény, nebo `null` bez scény. */
export function getSceneState(): SceneState | null {
  return state;
}

/** Nastaví stav scény (`initThreeScene`), `null` při zrušení (`disposeThreeScene`). */
export function setSceneState(next: SceneState | null): void {
  state = next;
}

/** Aktuální generace scény (viz `sceneGeneration`). */
export function getSceneGeneration(): number {
  return sceneGeneration;
}

/** Nová generace scény — volá `initThreeScene` i `disposeThreeScene`. */
export function nextSceneGeneration(): void {
  sceneGeneration++;
}

export function getBackground(): string {
  return currentBackground;
}

export function setBackgroundPref(color: string): void {
  currentBackground = color;
}

export function setUseSvgSymbolsPref(value: boolean): void {
  useSvgSymbols = value;
}

export function setTerrainVisiblePref(visible: boolean): void {
  terrainVisible = visible;
}

export function setBasemapPref(kind: BasemapKind | 'none'): void {
  currentBasemap = kind;
}

export function getBasemapOpacity(): number {
  return basemapOpacity;
}

export function setBasemapOpacityPref(value: number): void {
  basemapOpacity = value;
}

export function setZExaggerationPref(value: number): void {
  lastZExaggeration = value;
}
