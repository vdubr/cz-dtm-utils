/**
 * SVG značky bodů ve 3D scéně (sprity): textury SVG (sdílená mezipaměť,
 * rastr s omezenou velikostí), fyzická velikost spritu (1 : 500) a jeho
 * velikost / viditelnost podle vzdálenosti kamery (ikona, nebo puntík).
 */
import * as THREE from 'three';
import { MAX_SYMBOL_PX } from '../style/resolveStyle.js';
import { SVG_BASE } from '../util/symbols.js';
import { getSceneState } from './sceneState.js';
import { computeObjectVisibility } from './visibility3d.js';
import { requestThreeRender } from './renderRequest.js';

/** Cache SVG textur: klíč = název SVG souboru. Sdíleno napříč scénami. */
const svgTextureCache = new Map<string, THREE.Texture>();

/**
 * Konverze nativní pixelové velikosti SVG na metry v terénu.
 * Stejná konvence jako ve 2D (`SVG_PX_TO_METERS` v map/styleMath.ts):
 * 1 SVG-px = 0,01 mm na papíře × měřítko 1:500 = 0,005 m v terénu.
 *
 * Sprite.scale ve three.js je v world units (metrech, díky `sizeAttenuation`).
 */
export const SVG_PX_TO_METERS = 0.005;

/**
 * Nejdelší strana rastru značky v px. SVG mají nativní velikost v jednotkách
 * 0,01 mm papíru (značka SŽ se stožárem i přes 2 000 px) — rastr v plné
 * velikosti by zahltil paměť GPU (vzorník SŽ ~0,6 GB, ztráta kontextu WebGL).
 * Sprite na obrazovce víc nezabere; fyzická velikost se bere z rozměrů SVG.
 */
const MAX_SPRITE_TEXTURE_PX = 256;

/** Sprity podle SVG — po načtení textury dostanou fyzickou velikost (bez procházení scény). */
export const spritesByTexture = new Map<string, Set<THREE.Sprite>>();

/**
 * Skutečná (fyzická, 1:500) velikost spritu v metrech. `scale` spritu se
 * z ní odvozuje v `updateSpriteVisibility` se stropem `MAX_SYMBOL_PX`.
 */
export function setSpriteRealSize(sprite: THREE.Sprite, w: number, h: number): void {
  sprite.userData['jvfRealSize'] = [w, h];
  sprite.scale.set(w, h, 1);
}

/** Nativní rozměry SVG (jednotky 0,01 mm) načtené textury, jinak `undefined`. */
export function svgSizeOf(tex: THREE.Texture): [number, number] | undefined {
  return tex.userData['svgSize'] as [number, number] | undefined;
}

/**
 * Načte SVG jako texturu (rastr nejvýš `MAX_SPRITE_TEXTURE_PX`). Vrací
 * cachovanou instanci pro opakované volání; po načtení nastaví sprity
 * registrované v `spritesByTexture` na fyzickou velikost SVG.
 */
export function getSvgTexture(svgFile: string): THREE.Texture {
  const cached = svgTextureCache.get(svgFile);
  if (cached) return cached;

  const placeholder = document.createElement('canvas');
  placeholder.width = placeholder.height = 1;
  const tex = new THREE.CanvasTexture(placeholder);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearFilter;
  const img = new Image();
  img.onload = () => {
    const w = img.naturalWidth;
    const h = img.naturalHeight;
    if (!(w > 0 && h > 0)) return;
    const k = Math.min(1, MAX_SPRITE_TEXTURE_PX / Math.max(w, h));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w * k));
    canvas.height = Math.max(1, Math.round(h * k));
    canvas.getContext('2d')?.drawImage(img, 0, 0, canvas.width, canvas.height);
    // Textura už mohla být nahraná v GPU v rozměru zástupce (1×1) — three.js
    // ji při změně rozměru jen přepisuje (glCopySubTexture → GL_INVALID_VALUE);
    // dispose uvolní starou, při dalším vykreslení se alokuje v nové velikosti.
    tex.image = canvas;
    tex.dispose();
    tex.userData['svgSize'] = [w, h];
    tex.needsUpdate = true;
    for (const sprite of spritesByTexture.get(svgFile) ?? []) {
      setSpriteRealSize(sprite, w * SVG_PX_TO_METERS, h * SVG_PX_TO_METERS);
    }
    // Strop velikosti na obrazovce i bez pohybu kamery.
    const state = getSceneState();
    if (state) updateSpriteVisibility(state.spriteObjects, state.camera, state.renderer.domElement.clientHeight);
    requestThreeRender(); // načtená textura značky
  };
  img.src = SVG_BASE + svgFile;
  svgTextureCache.set(svgFile, tex);
  return tex;
}

/**
 * Nejmenší výška SVG ikony bodu na obrazovce (px). Menší ikona by byla
 * nečitelná a při oddálení by sprity pokrývaly scénu jako mozaika — místo
 * ní se kreslí puntík (jako 2D, kde ikonu při oddálení nahradí tečka).
 */
const MIN_SPRITE_PX = 6;

/**
 * SVG ikona bodu, nebo puntík místo ní — podle výšky ikony na obrazovce
 * (`MIN_SPRITE_PX`). Každý sprite má dvojici puntík (`userData.jvfDot`).
 * Volá se z `updateCamera` při KAŽDÉ změně kamery — proto jen přes
 * `state.spriteObjects` (udržovaný seznam spritů), ne `scene.traverse`.
 */
export function updateSpriteVisibility(spriteObjects: THREE.Object3D[], camera: THREE.PerspectiveCamera, viewportPx: number): void {
  // px obrazovky na 1 m ve vzdálenosti 1 m (perspektiva, svislé FOV).
  const pxPerMeter = (viewportPx || 600) / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2));
  for (const obj of spriteObjects) {
    const dist = camera.position.distanceTo(obj.position) || 1;
    const pxPerUnit = pxPerMeter / dist;
    const [realW, realH] = (obj.userData['jvfRealSize'] as [number, number] | undefined) ?? [obj.scale.x, obj.scale.y];
    // Puntík podle skutečné velikosti, strop `MAX_SYMBOL_PX` při přiblížení.
    const big = realH * pxPerUnit >= MIN_SPRITE_PX;
    const f = Math.min(1, MAX_SYMBOL_PX / (Math.max(realW, realH) * pxPerUnit));
    obj.scale.set(realW * f, realH * f, 1);
    obj.userData['jvfSpriteBig'] = big;
    // AND s ostatními přepínači (vrstvy / changeset / filtr prvků) —
    // oddálení a přiblížení kamery nesmí od-skrýt jinak skrytý bod.
    const visible = computeObjectVisibility(obj);
    obj.visible = visible && big;
    const dot = obj.userData['jvfDot'] as THREE.Object3D | undefined;
    if (dot) dot.visible = visible && !big;
  }
}
