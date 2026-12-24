/**
 * Stavba datových objektů 3D scény z objektových typů JVF (body, linie,
 * obrysy ploch, SVG značky, lemy změn), jejich úklid a rozsah dat (bbox).
 * Vzhled bere ze `style/resolveStyle.ts` — stejná definice jako 2D a legenda.
 */
import * as THREE from 'three';
import { endConnectors, offsetPolyline, type ObjektovyTyp, type Geometry } from 'jvf-parser';
import {
  resolveStyleForZaznam,
  type ResolvedLineStroke,
  type ResolvedStyle,
} from '../style/resolveStyle.js';
import { isChangesetZapis } from '../state/changesetToggle.js';
import { dtmIdOf, resolveZaznamId } from '../state/zaznamId.js';
import { buildRecordTags, RECORD_TAGS_PROP } from '../state/recordVisibility.js';
import { addLineSymbols3d, addRepeatSymbols3d, lineSymbolDash3d } from './lineSymbols3d.js';
import type { BBox } from './terrain.js';
import { DATA_TAG, TERRAIN_TAG, getUseSvgSymbols } from './sceneState.js';
import { ZAPIS_HALO_TAG, addZapisHalo } from './zapisHalo3d.js';
import { computeObjectVisibility, lodVisible } from './visibility3d.js';
import {
  SVG_PX_TO_METERS,
  getSvgTexture,
  setSpriteRealSize,
  spritesByTexture,
  svgSizeOf,
} from './sprites3d.js';

// Build layerKey — unique identifier per ObjektovyTyp
function layerKey(ot: ObjektovyTyp): string {
  return ot.elementName;
}

/**
 * Materiálová cache pro jeden běh `buildSceneObjects` — klíč je kombinace
 * druhu materiálu a barvy (resp. souboru textury u sprite). Objekty se
 * stejnou barvou a stylem (typicky stovky záznamů stejného ObjektovyTyp) tak
 * sdílejí JEDNU instanci materiálu místo `new *Material()` na každý záznam.
 *
 * Sdílet lze pouze materiály záznamů, jejichž barva se po vytvoření nikdy
 * nemění (`!isChangesetZapis(zapisObjektu)`) — changeset záznamy (i/u/d)
 * mají barvu měněnou za běhu (`applyZapisColorToObject`/`restoreOriginalColor`
 * přes checkbox v panelu), takže dostávají vždy vlastní instanci, aby
 * mutace barvy jednoho záznamu neovlivnila ostatní se stejnou původní barvou.
 */
function getOrCreateMaterial<T extends THREE.Material>(
  cache: Map<string, THREE.Material>,
  key: string,
  factory: () => T
): T {
  const cached = cache.get(key);
  if (cached) return cached as T;
  const mat = factory();
  cache.set(key, mat);
  return mat;
}

/**
 * Linie ve 3D: u linií se značkou (Katalog — blesk vedení, třída silnice, …)
 * čárkování v metrech a značky do mezer (viewer3d/lineSymbols3d), jinak plná
 * čára. Materiály sdílené podle barvy a vzoru.
 */
function buildLine3d(
  pts: number[],
  s: ResolvedStyle,
  color: THREE.Color,
  materialCache: Map<string, THREE.Material>,
): THREE.Line {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  const dash = lineSymbolDash3d(s);
  const mat = dash
    ? getOrCreateMaterial(materialCache, `dashed:${color.getHex()}:${dash.dash}:${dash.gap}`, () =>
        new THREE.LineDashedMaterial({ color, dashSize: dash.dash, gapSize: dash.gap }))
    : getOrCreateMaterial(materialCache, `line:${color.getHex()}`, () => new THREE.LineBasicMaterial({ color }));
  // ŽXML linie bez osy (brzda — jen souběžné čáry): osa zůstane pro výběr
  // kliknutím a viditelnost potomků, ale nekreslí se.
  const line = new THREE.Line(g, s.lineNoAxis
    ? getOrCreateMaterial(materialCache, 'line:hidden', () => new THREE.LineBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }))
    : mat);
  if (dash) line.computeLineDistances();
  if (s.lineSymbolSvg) addLineSymbols3d(line, s, pts);
  for (const ls of s.lineStrokes ?? []) line.add(buildOffsetLine3d(pts, ls, materialCache));
  if (s.lineRepeat) addRepeatSymbols3d(line, s, pts);
  return line;
}

/** Metry terénu na 1 mm papíru (1 : 500). */
const MM_TO_M_3D = 0.5;

/**
 * ŽXML: souběžná čára linie ve 3D — odsazení ve vodorovné rovině (kladně
 * vlevo ve směru linie, jako 2D), výška bodů osy, spojky s osou na koncích.
 * Scéna má z = jih (z = cy − Y), proto se odsazuje v souřadnicích (x, −z).
 */
function buildOffsetLine3d(pts: number[], ls: ResolvedLineStroke, materialCache: Map<string, THREE.Material>): THREE.Object3D {
  const map: number[][] = [];
  for (let i = 0; i + 2 < pts.length; i += 3) map.push([pts[i]!, -pts[i + 2]!, pts[i + 1]!]);
  const off = offsetPolyline(map, ls.offsetMm * MM_TO_M_3D);
  const toScene = (line: number[][]): number[] => line.flatMap((p) => [p[0]!, p[2]!, -p[1]!]);
  const color = new THREE.Color(ls.color);
  const dash = ls.dashMm && ls.dashMm.length >= 2 ? ls.dashMm : undefined;
  const mat = dash
    ? getOrCreateMaterial(materialCache, `dashed:${color.getHex()}:${dash.join(',')}`, () =>
        new THREE.LineDashedMaterial({ color, dashSize: dash[0]! * MM_TO_M_3D, gapSize: dash[1]! * MM_TO_M_3D }))
    : getOrCreateMaterial(materialCache, `line:${color.getHex()}`, () => new THREE.LineBasicMaterial({ color }));
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(toScene(off), 3));
  const line = new THREE.Line(g, mat);
  if (dash) line.computeLineDistances();
  if (ls.endTicks) {
    const cg = new THREE.BufferGeometry();
    cg.setAttribute('position', new THREE.Float32BufferAttribute(endConnectors(map, off).flatMap(toScene), 3));
    line.add(new THREE.LineSegments(cg, getOrCreateMaterial(materialCache, `line:${color.getHex()}`, () => new THREE.LineBasicMaterial({ color }))));
  }
  return line;
}

// Add all data objects to the scene for given objekty, cx/cy/cz centroid, zExaggeration.
// `spriteObjects` je výstupní pole — každý vytvořený SVG sprite se do něj přidá,
// aby `updateSpriteVisibility` nemusela procházet celou scénu (viz jeho komentář).
export function buildSceneObjects(
  scene: THREE.Scene,
  objekty: ObjektovyTyp[],
  cx: number,
  cy: number,
  cz: number,
  zExaggeration: number,
  spriteObjects: THREE.Object3D[]
): void {
  // Fresh cache per build — sdílené materiály se zahodí spolu se starou scénou
  // v `clearSceneObjects` (dispose je idempotentní i při vícenásobném volání
  // na tutéž instanci) a znovu se založí zde.
  const materialCache = new Map<string, THREE.Material>();
  for (const ot of objekty) {
    const key = layerKey(ot);

    for (const zaz of ot.zaznamy) {
      // Styl záznamu — stejná definice jako ve 2D a v legendě (Katalog podle
      // geometrie a hodnoty atributu, u dialektů jejich vzhled).
      const s = resolveStyleForZaznam(ot, zaz);
      const color = new THREE.Color(s.strokeColor);
      // Identifikace záznamu: DTM ID, nebo interní UUID pro záznamy bez ID
      // (nové prvky `ZapisObjektu='i'` — bez něj by nešly pickovat/zvýraznit).
      const objectId = resolveZaznamId(zaz, ot.zaznamy);
      // Holé DTM ID — podle něj hledá prvek panel chyb (viz findSceneObjects).
      const dtmId = dtmIdOf(zaz);
      const zapisObjektu = zaz.zapisObjektu;
      // Materiály se sdílejí podle barvy (changeset záznamy se nepřebarvují —
      // typ změny ukazuje lem, viz `addZapisHalo`).
      const shareableMaterial = true;
      // Značky záznamu pro viditelnost (vrstva, typ změny, úroveň, projekt,
      // obsahová část, atributy) — jeden objekt sdílený všemi objekty záznamu.
      const tags = buildRecordTags(ot, zaz);
      for (const geom of zaz.geometrie) {
        let obj: THREE.Object3D | null = null;

        switch (geom.type) {
          case 'Point': {
            const c = geom.data.coordinates;
            const x = (c[0] ?? 0) - cx;
            // Sever-jih invertujeme: Three.js kamera při pohledu shora má +Z
            // směrem dolů na obrazovce. JVF Y (Northing) roste na sever, takže
            // bez inverze by sever vyšel dole. `cy - Y` srovná orientaci s 2D mapou.
            const z3 = cy - (c[1] ?? 0);
            const y3 = ((c[2] ?? 0) - cz) * zExaggeration;

            const makeDot = (): THREE.Points => {
              const geomPt = new THREE.BufferGeometry();
              geomPt.setAttribute('position', new THREE.Float32BufferAttribute([x, y3, z3], 3));
              const makePointsMaterial = (): THREE.PointsMaterial =>
                new THREE.PointsMaterial({ color, size: 5, sizeAttenuation: false });
              const mat = shareableMaterial
                ? getOrCreateMaterial(materialCache, `points:${color.getHex()}`, makePointsMaterial)
                : makePointsMaterial();
              return new THREE.Points(geomPt, mat);
            };
            if (getUseSvgSymbols() && s.pointSvg) {
              // Sprite s SVG texturou — fyzická velikost v metrech podle
              // nativních rozměrů SVG (konvence ČÚZK Katalog: 1 SVG-px =
              // 0,01 mm na papíře × 1:500 = 0,005 m v terénu).
              //
              // SVG se načítá asynchronně; při prvním vytvoření spritu
              // textura ještě nemá rozměry. Použijeme proto fallback scale
              // (0.5 m) a po načtení `getSvgTexture` přepočítá sprity
              // registrované v `spritesByTexture`.
              //
              // depthTest=true: sprite respektuje hloubku scény (nepřekrývá
              // všechno jako dřív s depthTest=false).
              const tex = getSvgTexture(s.pointSvg);
              const makeSpriteMaterial = (): THREE.SpriteMaterial => new THREE.SpriteMaterial({
                map: tex,
                transparent: true,
                depthTest: true,
                sizeAttenuation: true,
              });
              const mat = shareableMaterial
                ? getOrCreateMaterial(materialCache, `sprite:${s.pointSvg}`, makeSpriteMaterial)
                : makeSpriteMaterial();
              const sprite = new THREE.Sprite(mat);
              sprite.position.set(x, y3, z3);
              const size = svgSizeOf(tex);
              if (size) {
                setSpriteRealSize(sprite, size[0] * SVG_PX_TO_METERS, size[1] * SVG_PX_TO_METERS);
              } else {
                setSpriteRealSize(sprite, 0.5, 0.5); // placeholder, přepíše se po načtení
              }
              let registered = spritesByTexture.get(s.pointSvg);
              if (!registered) spritesByTexture.set(s.pointSvg, (registered = new Set()));
              registered.add(sprite);
              sprite.userData['jvfSprite'] = true;
              // Puntík místo ikony, když je na obrazovce malá (viz updateSpriteVisibility).
              const dot = makeDot();
              dot.userData['jvfDotFor'] = sprite;
              sprite.userData['jvfDot'] = dot;
              obj = sprite;
            } else {
              obj = makeDot();
            }
            break;
          }
          case 'LineString': {
            const dim = geom.data.srsDimension > 0 ? geom.data.srsDimension : 2;
            const pts: number[] = [];
            for (let i = 0; i < geom.data.coordinates.length; i += dim) {
              pts.push(
                (geom.data.coordinates[i] ?? 0) - cx,
                dim >= 3 ? ((geom.data.coordinates[i + 2] ?? 0) - cz) * zExaggeration : 0,
                cy - (geom.data.coordinates[i + 1] ?? 0)
              );
            }
            if (pts.length >= 6) obj = buildLine3d(pts, s, color, materialCache);
            break;
          }
          case 'Polygon': {
            const dim = geom.data.srsDimension > 0 ? geom.data.srsDimension : 2;
            const pts: number[] = [];
            for (let i = 0; i < geom.data.exterior.length; i += dim) {
              pts.push(
                (geom.data.exterior[i] ?? 0) - cx,
                dim >= 3 ? ((geom.data.exterior[i + 2] ?? 0) - cz) * zExaggeration : 0,
                cy - (geom.data.exterior[i + 1] ?? 0)
              );
            }
            if (pts.length >= 9) {
              const g = new THREE.BufferGeometry();
              g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
              // Obrys plochy v barvě obrysu — stejně jako ve 2D.
              const mat = shareableMaterial
                ? getOrCreateMaterial(materialCache, `line:${color.getHex()}`, () => new THREE.LineBasicMaterial({ color }))
                : new THREE.LineBasicMaterial({ color });
              obj = new THREE.LineLoop(g, mat);
            }
            break;
          }
          case 'MultiCurve': {
            for (const curve of geom.data.curves) {
              const dim = curve.srsDimension > 0 ? curve.srsDimension : 2;
              const pts: number[] = [];
              for (let i = 0; i < curve.coordinates.length; i += dim) {
                pts.push(
                  (curve.coordinates[i] ?? 0) - cx,
                  dim >= 3 ? ((curve.coordinates[i + 2] ?? 0) - cz) * zExaggeration : 0,
                  cy - (curve.coordinates[i + 1] ?? 0)
                );
              }
              if (pts.length >= 6) {
                const lineObj = buildLine3d(pts, s, color, materialCache);
                lineObj.userData[DATA_TAG] = key;
                lineObj.userData['jvfObjectId'] = objectId;
                lineObj.userData['jvfDtmId'] = dtmId;
                lineObj.userData[RECORD_TAGS_PROP] = tags;
                lineObj.visible = computeObjectVisibility(lineObj);
                if (isChangesetZapis(zapisObjektu)) addZapisHalo(lineObj, zapisObjektu);
                scene.add(lineObj);
              }
            }
            break;
          }
        }

        if (obj) {
          obj.userData[DATA_TAG] = key;
          obj.userData['jvfObjectId'] = objectId;
          obj.userData['jvfDtmId'] = dtmId;
          obj.userData[RECORD_TAGS_PROP] = tags;
          obj.visible = computeObjectVisibility(obj) && lodVisible(obj);
          if (isChangesetZapis(zapisObjektu)) addZapisHalo(obj, zapisObjektu);
          scene.add(obj);
          if (obj.userData['jvfSprite'] === true) spriteObjects.push(obj);
          const dot = obj.userData['jvfDot'] as THREE.Object3D | undefined;
          if (dot) {
            // Puntík nese identitu záznamu (výběr kliknutím, filtry, vrstvy).
            for (const k of [DATA_TAG, 'jvfObjectId', 'jvfDtmId', RECORD_TAGS_PROP]) {
              dot.userData[k] = obj.userData[k];
            }
            dot.visible = computeObjectVisibility(dot) && lodVisible(dot);
            scene.add(dot);
          }
        }
      }
    }
  }
}

// Remove all data objects from scene (leaves lights, grid, terrain) and release GPU resources.
// `spriteObjects` je udržovaný seznam sprite objektů (viz `SceneState.spriteObjects`)
// — je potřeba ho vyprázdnit současně s odstraněním objektů ze scény, jinak by
// `updateSpriteVisibility` po rebuildu operovala nad odpojenými (dispose'd) objekty.
// Pozn.: materiály mohou být sdílené mezi více objekty (viz materialCache
// v `buildSceneObjects`) — `Material.dispose()` je idempotentní, takže
// vícenásobné volání na tutéž instanci je neškodné.
export function clearSceneObjects(scene: THREE.Scene, spriteObjects: THREE.Object3D[]): void {
  spritesByTexture.clear();
  const toRemove: THREE.Object3D[] = [];
  scene.traverse((obj) => {
    // Terén má vlastní TERRAIN_TAG a NEMÁ DATA_TAG — nepromazat ho.
    if (obj.userData[DATA_TAG] !== undefined && obj.userData[TERRAIN_TAG] !== true) {
      toRemove.push(obj);
    }
  });
  for (const obj of toRemove) {
    scene.remove(obj);
    for (const child of obj.children) {
      if (child.userData[ZAPIS_HALO_TAG] === true) (child as THREE.Line | THREE.Points).geometry.dispose();
    }
    const withGeom = obj as Partial<THREE.Line & THREE.Points>;
    withGeom.geometry?.dispose();
    const mat = withGeom.material;
    if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
    else mat?.dispose();
  }
  spriteObjects.length = 0;
}

/**
 * Projde všechny souřadnice geometrie a zavolá `add(x, y, z)` pro každý bod.
 * Sdíleno výpočtem centroidu/bboxu scény i per-projekt bboxem terénu
 * (`computeObjektyBbox`).
 */
export function collectGeomCoords(geom: Geometry, add: (x: number, y: number, z: number) => void): void {
  switch (geom.type) {
    case 'Point': {
      const c = geom.data.coordinates;
      add(c[0] ?? 0, c[1] ?? 0, c[2] ?? 0);
      break;
    }
    case 'LineString': {
      const dim = geom.data.srsDimension > 0 ? geom.data.srsDimension : 2;
      for (let i = 0; i < geom.data.coordinates.length; i += dim) {
        add(geom.data.coordinates[i] ?? 0, geom.data.coordinates[i + 1] ?? 0, dim >= 3 ? (geom.data.coordinates[i + 2] ?? 0) : 0);
      }
      break;
    }
    case 'Polygon': {
      const dim = geom.data.srsDimension > 0 ? geom.data.srsDimension : 2;
      for (let i = 0; i < geom.data.exterior.length; i += dim) {
        add(geom.data.exterior[i] ?? 0, geom.data.exterior[i + 1] ?? 0, dim >= 3 ? (geom.data.exterior[i + 2] ?? 0) : 0);
      }
      break;
    }
    case 'MultiCurve': {
      for (const curve of geom.data.curves) {
        const dim = curve.srsDimension > 0 ? curve.srsDimension : 2;
        for (let i = 0; i < curve.coordinates.length; i += dim) {
          add(curve.coordinates[i] ?? 0, curve.coordinates[i + 1] ?? 0, dim >= 3 ? (curve.coordinates[i + 2] ?? 0) : 0);
        }
      }
      break;
    }
  }
}

/**
 * Spočítá bbox (S-JTSK) ze všech geometrií daných objektových typů, nebo
 * `null`, pokud neobsahují žádný bod. Používá se pro per-projekt terén při
 * více načtených projektech.
 */
export function computeObjektyBbox(objekty: ObjektovyTyp[]): BBox | null {
  let minX = +Infinity, minY = +Infinity, maxX = -Infinity, maxY = -Infinity, n = 0;
  for (const ot of objekty) {
    for (const zaz of ot.zaznamy) {
      for (const geom of zaz.geometrie) {
        collectGeomCoords(geom, (x, y) => {
          n++;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        });
      }
    }
  }
  return n > 0 ? { minX, minY, maxX, maxY } : null;
}
