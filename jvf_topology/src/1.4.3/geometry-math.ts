/**
 * Sdílené geometrické pomocné funkce pro topologické kontroly.
 *
 * - Tvorba chyb (`mkError`)
 * - Konverze mezi plochými souřadnicemi a poli bodů (`toPoints`)
 * - Geometrické předikáty (`segmentsIntersect`, `pointInPolygon`, `pointOnSegment`)
 * - Měření vzdálenosti (`dist3D`)
 * - Extrakce dat ze `JvfDtm` (`collectCoordSets`, `extractPolygons`, `buildIndex`)
 */

import type {
  Geometry,
  JvfDtm,
  ObjektovyTyp,
  ZaznamObjektu,
} from 'jvf-dtm-types';
import type {
  CoordSet,
  ErrorCtx,
  ExtractedPolygon,
  Point2D,
  TopologyError,
  TopologyErrorSeverity,
} from './types.js';

// ---------------------------------------------------------------------------
// Error helper
// ---------------------------------------------------------------------------

export function mkError(
  ctx: ErrorCtx,
  severity: TopologyErrorSeverity,
  code: string,
  message: string
): TopologyError {
  const err: TopologyError = {
    severity,
    code,
    message,
    objektovyTyp: ctx.objektovyTyp,
    geometryIndex: ctx.geometryIndex,
  };
  if (ctx.objectId !== undefined) {
    err.objectId = ctx.objectId;
  }
  return err;
}

/**
 * Sestaví kontext chyby. `objectId` se do objektu přidá jen, je-li definované
 * (žádný klíč `objectId: undefined`).
 */
export function mkCtx(
  objektovyTyp: string,
  objectId: string | undefined,
  geometryIndex: number
): ErrorCtx {
  return {
    objektovyTyp,
    ...(objectId !== undefined ? { objectId } : {}),
    geometryIndex,
  };
}

/**
 * Vrátí úroveň umístění objektu (LEVEL: −3 až +3) ze specifických atributů záznamu.
 *
 * DTM rozlišuje tři atributy podle obsahové části:
 * - `UrovenUmisteniObjektuZPS` (ZPS)
 * - `UrovenUmisteniObjektuTI` (technická infrastruktura)
 * - `UrovenUmisteniObjektuDI` (dopravní infrastruktura)
 *
 * Záznam může mít pouze jeden z nich. Pokud atribut chybí nebo není číslem,
 * vrací `null` — kontroly takové záznamy typicky zahrnou do společné skupiny.
 *
 * Topologické kontroly dle specifikace probíhají **per LEVEL** — dva prvky
 * v různých úrovních (např. povrch vs. podzemí) nejsou v kolizi.
 */
export function getLevel(zaznam: ZaznamObjektu): number | null {
  const a = zaznam.attributes ?? {};
  const v =
    a['UrovenUmisteniObjektuZPS'] ??
    a['UrovenUmisteniObjektuTI'] ??
    a['UrovenUmisteniObjektuDI'];
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string' && v !== '') {
    const n = Number(v);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

/**
 * Rozhodne, zda elementName v DTM označuje definiční bod.
 *
 * DTM používá konvenci `{Kořen}DefinicniBod` (např. `BudovaDefinicniBod`,
 * `LesDefinicniBod`). Pro robustnost se povoluje i zkrácená forma `DefBod`,
 * která se historicky vyskytovala v některých testech / interních dokumentech,
 * ale v reálných datech (JVF 1.4.3) se nepoužívá.
 *
 * Case-insensitive porovnání — XSD garantuje PascalCase, ale ověřujeme přes
 * lowercase pro odolnost vůči možným variacím.
 */
export function isDefBodElementName(elementName: string): boolean {
  const n = elementName.toLowerCase();
  return n.includes('definicnibod') || n.includes('defbod');
}

// ---------------------------------------------------------------------------
// Konverze souřadnic
// ---------------------------------------------------------------------------

/**
 * Vrátí pole 2D bodů z plochého pole koordinát s danou dimenzí.
 */
export function toPoints(coords: number[], dim: number): Point2D[] {
  const pts: Point2D[] = [];
  for (let i = 0; i + 1 < coords.length; i += dim) {
    const x = coords[i];
    const y = coords[i + 1];
    if (x !== undefined && y !== undefined) {
      pts.push({ x, y });
    }
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Vzdálenost
// ---------------------------------------------------------------------------

/**
 * Vzdálenost 3D mezi dvěma body (x1,y1,z1) a (x2,y2,z2).
 * Pokud není Z k dispozici, použije 2D vzdálenost.
 */
export function dist3D(
  x1: number, y1: number, z1: number | undefined,
  x2: number, y2: number, z2: number | undefined
): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const dz = (z1 !== undefined && z2 !== undefined) ? z2 - z1 : 0;
  return Math.sqrt(dx * dx + dy * dy + dz * dz);
}

// ---------------------------------------------------------------------------
// Geometrické předikáty
// ---------------------------------------------------------------------------

/** Tolerance pro rozpoznání "nulového" křížového součinu (kolinearita/dotyk). */
const CROSS_EPS = 1e-6;

/**
 * Zjistí, zda se dvě úsečky (ax,ay)→(bx,by) a (cx,cy)→(dx,dy) vzájemně kříží,
 * dotýkají (T-junction — vrchol jedné leží na druhé) nebo kolineárně překrývají.
 *
 * DTM spec. (kontrola 3.4) zakazuje linii jak křížení, tak překrytí — obojí
 * proto musí tato funkce detekovat.
 */
export function segmentsIntersect(
  ax: number, ay: number, bx: number, by: number,
  cx: number, cy: number, dx: number, dy: number
): boolean {
  const cross = (
    ox: number, oy: number,
    px: number, py: number,
    qx: number, qy: number
  ): number => (px - ox) * (qy - oy) - (py - oy) * (qx - ox);

  const d1 = cross(cx, cy, dx, dy, ax, ay);
  const d2 = cross(cx, cy, dx, dy, bx, by);
  const d3 = cross(ax, ay, bx, by, cx, cy);
  const d4 = cross(ax, ay, bx, by, dx, dy);

  // Běžný "čistý kříž" — oba páry koncových bodů leží na opačných stranách
  // druhé úsečky.
  if (
    ((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
    ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))
  ) {
    return true;
  }

  // Kolineární překryv a dotyk (T-junction): pokud je vrchol jedné úsečky
  // kolineární s druhou (d≈0), zjistí se, zda leží v jejím rozsahu.
  if (Math.abs(d1) <= CROSS_EPS && pointOnSegment(ax, ay, cx, cy, dx, dy)) return true;
  if (Math.abs(d2) <= CROSS_EPS && pointOnSegment(bx, by, cx, cy, dx, dy)) return true;
  if (Math.abs(d3) <= CROSS_EPS && pointOnSegment(cx, cy, ax, ay, bx, by)) return true;
  if (Math.abs(d4) <= CROSS_EPS && pointOnSegment(dx, dy, ax, ay, bx, by)) return true;

  return false;
}

// ---------------------------------------------------------------------------
// Předfiltr obálek (bbox) — čistě výkonnostní, výsledek predikátů nemění
// ---------------------------------------------------------------------------

/**
 * Rezerva obálky pro předfiltry. Musí být ≥ tolerancí, se kterými pracují
 * predikáty (`pointOnSegment` připouští 1e-9 mimo obálku úsečky) plus rezerva
 * na zaokrouhlení v plovoucí čárce (u S-JTSK souřadnic ~1e6 je ulp ≈ 1e-10).
 * Větší rezerva jen méně vyřazuje — nikdy nezmění výsledek.
 */
export const BBOX_MARGIN = 1e-6;

/** Obálky úseček polyčáry; `finite[k] = 0` → úsečka má NaN/Infinity, nefiltrovat. */
export interface SegmentBoxes {
  minX: Float64Array;
  minY: Float64Array;
  maxX: Float64Array;
  maxY: Float64Array;
  finite: Uint8Array;
}

/**
 * Obálky úseček `pts[k] → pts[(k + 1) % n]` pro k = 0 … count − 1
 * (ring: count = n, otevřená linie: count = n − 1).
 */
export function buildSegmentBoxes(pts: Point2D[], count: number): SegmentBoxes {
  const n = pts.length;
  const boxes: SegmentBoxes = {
    minX: new Float64Array(count),
    minY: new Float64Array(count),
    maxX: new Float64Array(count),
    maxY: new Float64Array(count),
    finite: new Uint8Array(count),
  };
  for (let k = 0; k < count; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % n];
    if (a === undefined || b === undefined) continue; // finite = 0 → nefiltrovat
    boxes.minX[k] = Math.min(a.x, b.x);
    boxes.maxX[k] = Math.max(a.x, b.x);
    boxes.minY[k] = Math.min(a.y, b.y);
    boxes.maxY[k] = Math.max(a.y, b.y);
    boxes.finite[k] =
      Number.isFinite(a.x) && Number.isFinite(a.y) &&
      Number.isFinite(b.x) && Number.isFinite(b.y) ? 1 : 0;
  }
  return boxes;
}

/**
 * True, pokud jsou obálky úseček i a j (konečné souřadnice) od sebe dál než
 * {@link BBOX_MARGIN} — pak `segmentsIntersect` nutně vrací false (čistý kříž
 * vyžaduje průnik, dotyk/překryv vyžaduje bod v obálce druhé úsečky ±1e-9).
 */
export function segmentBoxesDisjoint(b: SegmentBoxes, i: number, j: number): boolean {
  if (b.finite[i] !== 1 || b.finite[j] !== 1) return false;
  return (
    (b.maxX[i] as number) + BBOX_MARGIN < (b.minX[j] as number) ||
    (b.maxX[j] as number) + BBOX_MARGIN < (b.minX[i] as number) ||
    (b.maxY[i] as number) + BBOX_MARGIN < (b.minY[j] as number) ||
    (b.maxY[j] as number) + BBOX_MARGIN < (b.minY[i] as number)
  );
}

/**
 * Self-intersection uzavřeného ringu (O(n²), s předfiltrem obálek úseček).
 * Vstupem je otevřená posloupnost vrcholů (bez uzavíracího bodu).
 */
export function hasSelfIntersection(pts: Point2D[]): boolean {
  // Vstup: otevřený ring — n vrcholů, n úseček (0→1, 1→2, ..., (n-1)→0).
  // Kontolujeme každý pár (i, j) nesousedních úseček.
  const n = pts.length;
  if (n < 4) return false;
  const boxes = buildSegmentBoxes(pts, n);

  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 2; j < n; j++) {
      // Úsečky i a j jsou sousední, pokud sdílejí vrchol.
      // Přeskočit pár (0, n-1): úsečka 0→1 a (n-1)→0 sdílí vrchol 0.
      if (i === 0 && j === n - 1) continue;
      if (segmentBoxesDisjoint(boxes, i, j)) continue;

      const pi = pts[i];
      const pi1 = pts[(i + 1) % n];
      const pj = pts[j];
      const pj1 = pts[(j + 1) % n];
      if (
        pi === undefined || pi1 === undefined ||
        pj === undefined || pj1 === undefined
      ) continue;
      if (segmentsIntersect(pi.x, pi.y, pi1.x, pi1.y, pj.x, pj.y, pj1.x, pj1.y)) {
        return true;
      }
    }
  }
  return false;
}

/**
 * Vrátí true, pokud bod (px, py) leží přímo na hranici ringu (posloupnost
 * uzavřených hran, poslední bod se automaticky spojuje s prvním).
 */
function pointOnRing(px: number, py: number, pts: Point2D[]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    if (a === undefined || b === undefined) continue;
    if (pointOnSegment(px, py, a.x, a.y, b.x, b.y)) return true;
  }
  return false;
}

/**
 * Ray-casting test bez ošetření hranice: vrátí true pokud bod (px, py) leží
 * striktně uvnitř ringu (nekontroluje hraniční případ).
 */
function rayCastInRing(px: number, py: number, pts: Point2D[]): boolean {
  const n = pts.length;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const pi = pts[i];
    const pj = pts[j];
    if (pi === undefined || pj === undefined) continue;
    const xi = pi.x, yi = pi.y, xj = pj.x, yj = pj.y;
    const intersect =
      yi > py !== yj > py &&
      px < ((xj - xi) * (py - yi)) / (yj - yi) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/**
 * Ring předpřipravený pro opakované testy bodu: body + obálka. Obsahuje-li
 * ring NaN/Infinity, je obálka nekonečná (předfiltr se nepoužije).
 */
export interface PreparedRing {
  pts: Point2D[];
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}

/** Polygon předpřipravený pro {@link pointInPreparedPolygon}. */
export interface PreparedPolygon {
  exterior: PreparedRing;
  interiors: PreparedRing[];
}

function prepareRing(coords: number[], dim: number): PreparedRing {
  const pts = toPoints(coords, dim);
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  let finite = true;
  for (const p of pts) {
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) { finite = false; break; }
    if (p.x < minX) minX = p.x;
    if (p.x > maxX) maxX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.y > maxY) maxY = p.y;
  }
  if (!finite) {
    minX = -Infinity; minY = -Infinity; maxX = Infinity; maxY = Infinity;
  }
  return { pts, minX, minY, maxX, maxY };
}

/**
 * True, pokud bod leží mimo obálku ringu rozšířenou o {@link BBOX_MARGIN}.
 * Takový bod nemůže ležet na hranici (`pointOnSegment` připouští jen 1e-9
 * mimo obálku úsečky) a ray-casting pro něj dává sudý počet průsečíků
 * (nebo žádný) → mimo. NaN souřadnice bodu nikdy nevyřadí.
 */
function outsideRingBox(px: number, py: number, r: PreparedRing): boolean {
  return (
    px < r.minX - BBOX_MARGIN || px > r.maxX + BBOX_MARGIN ||
    py < r.minY - BBOX_MARGIN || py > r.maxY + BBOX_MARGIN
  );
}

/** Předpřipraví polygon (body + obálky ringů) pro opakované testy bodu. */
export function preparePolygon(
  exterior: number[], dim: number, interiors?: number[][]
): PreparedPolygon {
  return {
    exterior: prepareRing(exterior, dim),
    interiors: (interiors ?? []).map(r => prepareRing(r, dim)),
  };
}

/**
 * {@link pointInPolygon} nad předpřipraveným polygonem — stejná sémantika
 * (hranice exterioru i díry = uvnitř, striktně v díře = mimo), navíc rychlé
 * vyřazení bodu mimo obálku ringu.
 */
export function pointInPreparedPolygon(px: number, py: number, poly: PreparedPolygon): boolean {
  const ext = poly.exterior;
  if (ext.pts.length < 3) return false;
  if (outsideRingBox(px, py, ext)) return false;

  if (pointOnRing(px, py, ext.pts)) return true;
  if (!rayCastInRing(px, py, ext.pts)) return false;

  for (const hole of poly.interiors) {
    if (hole.pts.length < 3) continue;
    if (outsideRingBox(px, py, hole)) continue;
    if (pointOnRing(px, py, hole.pts)) return true;
    if (rayCastInRing(px, py, hole.pts)) return false;
  }

  return true;
}

/**
 * Ray-casting algoritmus: vrátí true pokud bod (px, py) leží uvnitř polygonu.
 * `exterior` je plochý seznam [x0,y0, x1,y1, ...] (2D, uzavřený nebo ne).
 *
 * Volitelné `interiors` (díry polygonu, GML `interiors`) se z výsledku
 * odečítají — bod striktně uvnitř díry se považuje za "mimo" polygon.
 * Bod na hranici (exterioru i libovolné díry) je považován za "uvnitř"
 * (vrací true) — hranice náleží polygonu.
 *
 * Pro opakované testy proti stejnému polygonu použij {@link preparePolygon}
 * + {@link pointInPreparedPolygon}.
 */
export function pointInPolygon(
  px: number, py: number,
  exterior: number[], dim: number,
  interiors?: number[][]
): boolean {
  return pointInPreparedPolygon(px, py, preparePolygon(exterior, dim, interiors));
}

/**
 * Vrátí true pokud bod (px, py) leží na úsečce (ax,ay)→(bx,by)
 * s tolerancí pro numerické chyby.
 */
export function pointOnSegment(
  px: number, py: number,
  ax: number, ay: number,
  bx: number, by: number,
): boolean {
  // Křížový součin nula → kolineární
  const cross = (bx - ax) * (py - ay) - (by - ay) * (px - ax);
  if (Math.abs(cross) > 1e-6) return false;
  // Bod musí být v bounding boxu úsečky
  return (
    Math.min(ax, bx) - 1e-9 <= px && px <= Math.max(ax, bx) + 1e-9 &&
    Math.min(ay, by) - 1e-9 <= py && py <= Math.max(ay, by) + 1e-9
  );
}

// ---------------------------------------------------------------------------
// Extrakce souřadnic z geometrií
// ---------------------------------------------------------------------------

/**
 * Vrátí seznam dvojic (coords, dim) pro všechny souřadnicové pole dané geometrie.
 * U Polygonu vrací exterior + všechny interiors, u MultiCurve všechny segmenty.
 */
export function collectCoordSets(geom: Geometry): CoordSet[] {
  switch (geom.type) {
    case 'Point':
    case 'LineString':
      return [{ coords: geom.data.coordinates, dim: geom.data.srsDimension }];
    case 'Polygon': {
      const d = geom.data;
      const sets: CoordSet[] = [{ coords: d.exterior, dim: d.srsDimension }];
      for (const interior of d.interiors) {
        sets.push({ coords: interior, dim: d.srsDimension });
      }
      return sets;
    }
    case 'MultiCurve':
      return geom.data.curves.map(c => ({ coords: c.coordinates, dim: c.srsDimension }));
    default:
      return [];
  }
}

/**
 * Extrahuje exterior + interiors (díry) všech polygonů daného objektového typu.
 * Používáno ve Vrstvě 3 (DefBod↔Plocha, Osa↔Obvod).
 */
export function extractPolygons(objTyp: ObjektovyTyp): ExtractedPolygon[] {
  const result: ExtractedPolygon[] = [];
  for (const zaznam of objTyp.zaznamy) {
    for (const geom of zaznam.geometrie) {
      if (geom.type === 'Polygon') {
        result.push({
          exterior: geom.data.exterior,
          dim: geom.data.srsDimension,
          interiors: geom.data.interiors,
        });
      }
    }
  }
  return result;
}

/** Plochý index: elementName → ObjektovyTyp */
export function buildIndex(dtm: JvfDtm): Map<string, ObjektovyTyp> {
  const idx = new Map<string, ObjektovyTyp>();
  for (const objTyp of dtm.objekty) {
    idx.set(objTyp.elementName, objTyp);
  }
  return idx;
}
