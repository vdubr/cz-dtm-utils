/**
 * Kontroly 3.4, 3.5 a 3.10 — Validace jednotlivých segmentů linie (IS DTM).
 *
 * - 3.4 Self-intersection liniových prvků
 * - 3.5 Nulová délka segmentu
 * - 3.10 Minimální délka segmentu (> 0, < MIN_DISTANCE_TOLERANCE)
 */

import type { JvfDtm } from 'jvf-dtm-types';
import type { CoordSet, ErrorCtx, TopologyError } from './types.js';
import { MIN_DISTANCE_TOLERANCE } from './constants.js';
import {
  buildSegmentBoxes,
  collectCoordSets,
  dist3D,
  mkCtx,
  mkError,
  segmentBoxesDisjoint,
  segmentsIntersect,
  toPoints,
} from './geometry-math.js';

/**
 * Projde liniové geometrie (LineString, MultiCurve — ne Polygon/Point) všech
 * záznamů a pro každou zavolá `findError` postupně nad jejími sadami
 * souřadnic (LineString = 1 sada, MultiCurve = segmenty). Hlásí se jen
 * **první chyba na geometrii** (další segmenty MultiCurve se už nekontrolují).
 */
function checkLineGeometries(
  dtm: JvfDtm,
  findError: (set: CoordSet, ctx: ErrorCtx, isMultiCurve: boolean) => TopologyError | undefined
): TopologyError[] {
  const errors: TopologyError[] = [];

  for (const objTyp of dtm.objekty) {
    for (const zaznam of objTyp.zaznamy) {
      const objectId = zaznam.commonAttributes.id;

      for (let gi = 0; gi < zaznam.geometrie.length; gi++) {
        const geom = zaznam.geometrie[gi];
        if (geom === undefined) continue;
        if (geom.type !== 'LineString' && geom.type !== 'MultiCurve') continue;
        const ctx = mkCtx(objTyp.elementName, objectId, gi);
        const isMultiCurve = geom.type === 'MultiCurve';

        for (const set of collectCoordSets(geom)) {
          const err = findError(set, ctx, isMultiCurve);
          if (err !== undefined) { errors.push(err); break; }
        }
      }
    }
  }

  return errors;
}

/**
 * Kontrola 3.4: Liniové objekty (LineString, segmenty MultiCurve) se nesmí samy
 * křížit ani překrývat. Kontrola ve 2D.
 *
 * Kód chyby: `LINE_SELF_INTERSECTION`
 *
 * Pozn.: Uzavření (start == end) je povoleno — to není křížení.
 */
export function checkLineSelfIntersection(dtm: JvfDtm): TopologyError[] {
  return checkLineGeometries(dtm, ({ coords, dim }, ctx, isMultiCurve) => {
    if (!lineHasSelfIntersection(coords, dim)) return undefined;
    return mkError(ctx, 'error', 'LINE_SELF_INTERSECTION',
      isMultiCurve
        ? 'Segment MultiCurve se kříží nebo překrývá sám se sebou (2D).'
        : 'LineString se kříží nebo překrývá sám se sebou (2D).');
  });
}

function lineHasSelfIntersection(coords: number[], dim: number): boolean {
  const pts = toPoints(coords, dim);
  if (pts.length < 4) return false;
  // LineString: otevřená polyčára — úsečky i→i+1, žádná "uzavírací" hrana
  const n = pts.length;
  const first = pts[0];
  const last = pts[n - 1];
  // Uzavřená linie (obvod plochy): první a poslední úsečka se legitimně
  // dotýkají v uzavíracím vrcholu — tento pár se nekontroluje.
  const closed =
    first !== undefined && last !== undefined && first.x === last.x && first.y === last.y;
  // Předfiltr obálek úseček — pár s disjunktními obálkami se nemůže protínat.
  const boxes = buildSegmentBoxes(pts, n - 1);
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 2; j < n - 1; j++) {
      if (closed && i === 0 && j === n - 2) continue;
      if (segmentBoxesDisjoint(boxes, i, j)) continue;
      const pi = pts[i];
      const pi1 = pts[i + 1];
      const pj = pts[j];
      const pj1 = pts[j + 1];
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

/** První segment linie, jehož 3D délka splňuje `predicate`. */
interface FoundSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  length: number;
}

function findSegment(
  coords: number[],
  dim: number,
  predicate: (length: number) => boolean
): FoundSegment | undefined {
  for (let i = 0; i + dim < coords.length; i += dim) {
    const x1 = coords[i], y1 = coords[i + 1], z1 = dim >= 3 ? coords[i + 2] : undefined;
    const x2 = coords[i + dim], y2 = coords[i + dim + 1], z2 = dim >= 3 ? coords[i + dim + 2] : undefined;
    if (x1 === undefined || y1 === undefined || x2 === undefined || y2 === undefined) continue;
    const length = dist3D(x1, y1, z1, x2, y2, z2);
    if (predicate(length)) return { x1, y1, x2, y2, length };
  }
  return undefined;
}

/**
 * Kontrola 3.5: Délka každého segmentu linie ve 3D nesmí být 0.
 *
 * Kód chyby: `SEGMENT_ZERO_LENGTH`
 */
export function checkZeroLengthSegments(dtm: JvfDtm): TopologyError[] {
  return checkLineGeometries(dtm, ({ coords, dim }, ctx) => {
    const seg = findSegment(coords, dim, d => d === 0);
    if (seg === undefined) return undefined;
    return mkError(
      ctx, 'error', 'SEGMENT_ZERO_LENGTH',
      `Segment linie mezi body (${seg.x1}, ${seg.y1}) a (${seg.x2}, ${seg.y2}) má nulovou délku.`
    );
  });
}

/**
 * Kontrola 3.10: Délka segmentu linie > 0, ale < MIN_DISTANCE_TOLERANCE (3D).
 * Výstup: varování.
 *
 * Kód: `SEGMENT_TOO_SHORT`
 */
export function checkMinSegmentLength(dtm: JvfDtm): TopologyError[] {
  return checkLineGeometries(dtm, ({ coords, dim }, ctx) => {
    const seg = findSegment(coords, dim, d => d > 0 && d < MIN_DISTANCE_TOLERANCE);
    if (seg === undefined) return undefined;
    return mkError(
      ctx, 'warning', 'SEGMENT_TOO_SHORT',
      `Segment linie délky ${seg.length.toFixed(4)} m je kratší než tolerance ${MIN_DISTANCE_TOLERANCE} m (3D).`
    );
  });
}
