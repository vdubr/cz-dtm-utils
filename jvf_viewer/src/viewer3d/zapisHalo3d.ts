/**
 * Lemy záznamů změnových vět (`ZapisObjektu` ∈ {i, u, d}) ve 3D scéně —
 * průsvitná tlustá čára / kruh v barvě typu změny pod objektem. Zapínání
 * a vypínání řeší `refreshThreeVisibility`.
 */
import * as THREE from 'three';
import { Line2 } from 'three/examples/jsm/lines/Line2.js';
import { LineGeometry } from 'three/examples/jsm/lines/LineGeometry.js';
import { LineMaterial } from 'three/examples/jsm/lines/LineMaterial.js';
import { ZAPIS_HIGHLIGHT_COLORS } from '../style/resolveStyle.js';
import { shouldHighlightZapis, type ChangesetZapisType } from '../state/changesetToggle.js';
import { getThreeCanvasSize } from './sceneState.js';
import { requestThreeRender } from './renderRequest.js';

/**
 * Barvy pro vizualizaci changeset záznamů (`ZapisObjektu` ∈ {i, u, d})
 * ve 3D scéně: 'i' — nové zeleně, 'u' — editované oranžově, 'd' — mazané
 * sytě červeně. Odvozené z 2D barev (`ZAPIS_HIGHLIGHT_COLORS` v
 * `style/resolveStyle.ts`), aby uživatel poznal stejné objekty napříč režimy.
 */
const ZAPIS_HIGHLIGHT_HEX = Object.fromEntries(
  Object.entries(ZAPIS_HIGHLIGHT_COLORS).map(([z, c]) => [z, parseInt(c.stroke.slice(1), 16)]),
) as Record<ChangesetZapisType, number>;

/**
 * Lem changeset záznamu ve 3D (obdoba 2D): prvek si ponechá styl Katalogu
 * (jako v legendě) a pod ním se kreslí průsvitný lem v barvě typu změny —
 * u linií a obrysů tlustá čára (Line2), u bodů kruh. Lem je potomkem
 * objektu (dědí viditelnost), nereaguje na raycast (výběr, měření)
 * a zapíná / vypíná se v `refreshThreeVisibility`.
 */
export const ZAPIS_HALO_TAG = 'jvfZapisHalo';
const ZAPIS_HALO_WIDTH_PX = 6;
const ZAPIS_HALO_POINT_PX = 18;
const zapisHaloLineMaterials = new Map<ChangesetZapisType, LineMaterial>();
const zapisHaloPointMaterials = new Map<ChangesetZapisType, THREE.PointsMaterial>();
let zapisHaloDot: THREE.Texture | null = null;

function zapisHaloLineMaterial(zapis: ChangesetZapisType): LineMaterial {
  let m = zapisHaloLineMaterials.get(zapis);
  if (!m) {
    m = new LineMaterial({
      color: ZAPIS_HIGHLIGHT_HEX[zapis],
      linewidth: ZAPIS_HALO_WIDTH_PX,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    const size = getThreeCanvasSize();
    if (size) m.resolution.set(size.width, size.height);
    zapisHaloLineMaterials.set(zapis, m);
  }
  return m;
}

function zapisHaloPointMaterial(zapis: ChangesetZapisType): THREE.PointsMaterial {
  let m = zapisHaloPointMaterials.get(zapis);
  if (!m) {
    if (!zapisHaloDot) {
      // Kulatá tečka (PointsMaterial jinak kreslí čtverce).
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const ctx = c.getContext('2d');
      if (ctx) {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.arc(32, 32, 30, 0, Math.PI * 2);
        ctx.fill();
      }
      zapisHaloDot = new THREE.CanvasTexture(c);
    }
    m = new THREE.PointsMaterial({
      color: ZAPIS_HIGHLIGHT_HEX[zapis],
      size: ZAPIS_HALO_POINT_PX,
      sizeAttenuation: false,
      map: zapisHaloDot,
      transparent: true,
      opacity: 0.5,
      depthWrite: false,
    });
    zapisHaloPointMaterials.set(zapis, m);
  }
  return m;
}

/** Tloušťka lemu v px závisí na velikosti plátna — po změně velikosti. */
export function updateZapisHaloResolution(width: number, height: number): void {
  for (const m of zapisHaloLineMaterials.values()) m.resolution.set(width, height);
  requestThreeRender();
}

/** Přidá objektu (linie, obrys, bod, symbol) lem v barvě typu změny. */
export function addZapisHalo(obj: THREE.Object3D, zapis: ChangesetZapisType): void {
  let halo: THREE.Object3D | null = null;
  if (obj instanceof THREE.Line) {
    const pos = obj.geometry.getAttribute('position');
    if (!pos || pos.count < 2) return;
    const pts = Array.from(pos.array as ArrayLike<number>).slice(0, pos.count * 3);
    if (obj instanceof THREE.LineLoop) pts.push(pts[0]!, pts[1]!, pts[2]!);
    const g = new LineGeometry();
    g.setPositions(pts);
    halo = new Line2(g, zapisHaloLineMaterial(zapis));
  } else if (obj instanceof THREE.Points || obj instanceof THREE.Sprite) {
    const g = new THREE.BufferGeometry();
    // Points: poloha v geometrii; Sprite: poloha objektu (lem v jeho počátku).
    const at: number[] =
      obj instanceof THREE.Points
        ? Array.from(obj.geometry.getAttribute('position').array as ArrayLike<number>).slice(0, 3)
        : [0, 0, 0];
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    halo = new THREE.Points(g, zapisHaloPointMaterial(zapis));
  }
  if (!halo) return;
  halo.userData[ZAPIS_HALO_TAG] = true;
  halo.raycast = () => {};
  halo.renderOrder = -1;
  halo.visible = shouldHighlightZapis(zapis);
  obj.add(halo);
}
