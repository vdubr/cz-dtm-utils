/**
 * Ekvivalence výkonnostních optimalizací s původními (naivními) algoritmy.
 *
 * Každá optimalizace (mřížka v `checkPointProximity` a `checkDanglingEnds`,
 * předfiltr obálek úseček v self-intersection, obálka ringu v `pointInPolygon`)
 * se porovnává s referenční implementací zkopírovanou z původní verze
 * (dvojité smyčky / bez předfiltru) na náhodných datech — včetně hraničních
 * vzdáleností přesně = tolerance, různých LEVELů, párů d + i/u a NaN/Infinity.
 */

import { describe, expect, it } from 'vitest';
import type { JvfDtm, ObjektovyTyp, ZapisObjektuType, ZaznamObjektu } from 'jvf-dtm-types';
import {
  checkDanglingEnds,
  checkLineSelfIntersection,
  checkPointProximity,
  getLevel,
  MIN_DISTANCE_TOLERANCE,
  SNAP_TOLERANCE,
  type TopologyError,
} from '../../../src/1.4.3/index.js';
import {
  dist3D,
  hasSelfIntersection,
  mkError,
  pointInPolygon,
  pointOnSegment,
  segmentsIntersect,
  toPoints,
} from '../../../src/1.4.3/geometry-math.js';
import type { Point2D } from '../../../src/1.4.3/types.js';

// ---------------------------------------------------------------------------
// Deterministický PRNG (mulberry32)
// ---------------------------------------------------------------------------

function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(r: () => number, items: readonly T[]): T {
  return items[Math.floor(r() * items.length)] as T;
}

// ---------------------------------------------------------------------------
// Factory
// ---------------------------------------------------------------------------

const LEVELS: ReadonlyArray<number | string | null> = [null, null, 0, 1, -1, '0', '2'];
const ZAPISY: ReadonlyArray<ZapisObjektuType> = ['i', 'u', 'd'] as ZapisObjektuType[];

function makeDtm(objekty: ObjektovyTyp[]): JvfDtm {
  return { verze: '1.4.3', datumZapisu: '2024-01-01', typZapisu: 'kompletní zápis', objekty };
}

function makeObjTyp(elementName: string, zaznamy: ZaznamObjektu[]): ObjektovyTyp {
  return {
    elementName, nazev: elementName, codeBase: 'T', codeSuffix: '00',
    kategorieObjektu: 'T', skupinaObjektu: 'T', obsahovaCast: 'ZPS', zaznamy,
  };
}

function makeZaznam(
  r: () => number,
  geometrie: ZaznamObjektu['geometrie'],
  idx: number
): ZaznamObjektu {
  const level = pick(r, LEVELS);
  const attrKey = pick(r, ['UrovenUmisteniObjektuZPS', 'UrovenUmisteniObjektuTI', 'UrovenUmisteniObjektuDI']);
  return {
    zapisObjektu: pick(r, ZAPISY),
    commonAttributes: r() < 0.9 ? { id: `ID${idx}` } : {},
    attributes: level === null ? {} : { [attrKey]: level },
    geometrie,
  };
}

/**
 * Náhodná souřadnice v malém okolí (aby vznikalo hodně blízkých párů), na
 * mřížce 0,01 m nebo zcela náhodně; občas NaN / Infinity. Báze kolem S-JTSK.
 */
function coord(r: () => number, base: number, span: number): number {
  const u = r();
  if (u < 0.005) return NaN;
  if (u < 0.01) return Infinity;
  if (u < 0.6) return base + Math.round(r() * span * 100) / 100;
  return base + r() * span;
}

// ---------------------------------------------------------------------------
// 3a — checkPointProximity
// ---------------------------------------------------------------------------

/** Původní implementace (dvojitá smyčka přes všechny páry). */
function isChangesetDeleteInsertPairRef(a: ZaznamObjektu, b: ZaznamObjektu): boolean {
  const za = a.zapisObjektu;
  const zb = b.zapisObjektu;
  return (
    (za === 'd' && (zb === 'i' || zb === 'u')) ||
    (zb === 'd' && (za === 'i' || za === 'u'))
  );
}

function checkPointProximityRef(dtm: JvfDtm): TopologyError[] {
  const errors: TopologyError[] = [];
  for (const objTyp of dtm.objekty) {
    const pointZaznamy = objTyp.zaznamy.filter(z => z.geometrie.some(g => g.type === 'Point'));
    if (pointZaznamy.length < 2) continue;
    const pts = pointZaznamy.map(z => {
      const geom = z.geometrie.find(g => g.type === 'Point');
      if (geom?.type !== 'Point') return undefined;
      const c = geom.data.coordinates;
      return { zaznam: z, id: z.commonAttributes.id, level: getLevel(z), x: c[0] ?? 0, y: c[1] ?? 0, z: c[2] };
    }).filter((p): p is NonNullable<typeof p> => p !== undefined);

    for (let i = 0; i < pts.length; i++) {
      for (let j = i + 1; j < pts.length; j++) {
        const a = pts[i], b = pts[j];
        if (a === undefined || b === undefined) continue;
        if (a.level !== b.level) continue;
        const d = dist3D(a.x, a.y, a.z, b.x, b.y, b.z);
        if (d > 0 && d < MIN_DISTANCE_TOLERANCE) {
          if (isChangesetDeleteInsertPairRef(a.zaznam, b.zaznam)) continue;
          errors.push(mkError(
            { objektovyTyp: objTyp.elementName, ...(a.id !== undefined ? { objectId: a.id } : {}), geometryIndex: 0 },
            'warning', 'POINTS_TOO_CLOSE',
            `Bod je ve vzdálenosti ${d.toFixed(4)} m od bodu ${b.id ?? '(bez id)'} — méně než tolerance ${MIN_DISTANCE_TOLERANCE} m (3D).`
          ));
        }
      }
    }
  }
  return errors;
}

function randomPointDtm(seed: number): JvfDtm {
  const r = rng(seed);
  const T = MIN_DISTANCE_TOLERANCE;
  const objekty: ObjektovyTyp[] = [];
  for (let t = 0; t < 3; t++) {
    const zaznamy: ZaznamObjektu[] = [];
    const n = 20 + Math.floor(r() * 150);
    const bx = -700000 - r() * 1000, by = -1100000 - r() * 1000;
    const span = 0.3 + r() * 2;
    for (let k = 0; k < n; k++) {
      let x = coord(r, bx, span), y = coord(r, by, span);
      // Hraniční vzdálenosti: posun předchozího bodu o přesně T (resp. T/2, těsně pod T)
      const prev = zaznamy[zaznamy.length - 1]?.geometrie[0];
      if (prev?.type === 'Point' && r() < 0.3) {
        const [px = 0, py = 0] = prev.data.coordinates;
        const off = pick(r, [T, T / 2, T - 1e-9, T + 1e-9, 0, 2 * T, T * Math.SQRT1_2]);
        x = px + (r() < 0.5 ? off : 0);
        y = py + (r() < 0.5 ? off : -off);
      }
      const dim = r() < 0.8 ? 3 : 2;
      const coords = dim === 3 ? [x, y, r() < 0.5 ? 300 : 300 + Math.round(r() * 10) / 100] : [x, y];
      const geometrie: ZaznamObjektu['geometrie'] = [];
      if (r() < 0.1) {
        geometrie.push({ type: 'LineString', data: { id: undefined, srsName: '', srsDimension: 2, coordinates: [0, 0, 1, 1] } });
      }
      geometrie.push({ type: 'Point', data: { id: `p${k}`, srsName: '', srsDimension: dim, coordinates: coords } });
      zaznamy.push(makeZaznam(r, geometrie, k));
    }
    objekty.push(makeObjTyp(`PodrobnyBod${t}`, zaznamy));
  }
  return makeDtm(objekty);
}

describe('checkPointProximity — mřížka ≡ dvojitá smyčka', () => {
  it('shoda na 200 náhodných datech (pořadí i zprávy)', () => {
    let total = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const dtm = randomPointDtm(seed);
      const expected = checkPointProximityRef(dtm);
      total += expected.length;
      expect(checkPointProximity(dtm)).toEqual(expected);
    }
    // Data musí skutečně generovat chyby, jinak test nic neověřuje.
    expect(total).toBeGreaterThan(100);
  });
});

// ---------------------------------------------------------------------------
// 3b — checkDanglingEnds
// ---------------------------------------------------------------------------

function extractLineStartRef(zaznam: ZaznamObjektu): Point2D | undefined {
  for (const geom of zaznam.geometrie) {
    if (geom.type === 'LineString') return toPoints(geom.data.coordinates, geom.data.srsDimension)[0];
    if (geom.type === 'MultiCurve' && geom.data.curves.length > 0) {
      const first = geom.data.curves[0];
      if (first !== undefined) return toPoints(first.coordinates, first.srsDimension)[0];
    }
  }
  return undefined;
}

function extractLineEndRef(zaznam: ZaznamObjektu): Point2D | undefined {
  for (const geom of zaznam.geometrie) {
    if (geom.type === 'LineString') {
      const pts = toPoints(geom.data.coordinates, geom.data.srsDimension);
      return pts[pts.length - 1];
    }
    if (geom.type === 'MultiCurve' && geom.data.curves.length > 0) {
      const last = geom.data.curves[geom.data.curves.length - 1];
      if (last !== undefined) {
        const pts = toPoints(last.coordinates, last.srsDimension);
        return pts[pts.length - 1];
      }
    }
  }
  return undefined;
}

/** Původní implementace (pro každý konec `some` přes všechny linie). */
function checkDanglingEndsRef(dtm: JvfDtm): TopologyError[] {
  const errors: TopologyError[] = [];
  for (const objTyp of dtm.objekty) {
    const lineZaznamy = objTyp.zaznamy.filter(z =>
      z.geometrie.some(g => g.type === 'LineString' || g.type === 'MultiCurve'));
    if (lineZaznamy.length < 2) continue;
    const endpoints = lineZaznamy.map(z => ({
      zaznam: z, level: getLevel(z), start: extractLineStartRef(z), end: extractLineEndRef(z),
    })).filter((e): e is { zaznam: ZaznamObjektu; level: number | null; start: Point2D; end: Point2D } =>
      e.start !== undefined && e.end !== undefined);
    if (endpoints.length < 2) continue;

    for (let i = 0; i < endpoints.length; i++) {
      const curr = endpoints[i];
      if (curr === undefined) continue;
      if (dist3D(curr.start.x, curr.start.y, undefined, curr.end.x, curr.end.y, undefined) <= SNAP_TOLERANCE) continue;
      const near = (p: Point2D) => endpoints.some((other, j) => {
        if (j === i || other === undefined) return false;
        if (other.level !== curr.level) return false;
        return (
          dist3D(p.x, p.y, undefined, other.start.x, other.start.y, undefined) <= SNAP_TOLERANCE ||
          dist3D(p.x, p.y, undefined, other.end.x, other.end.y, undefined) <= SNAP_TOLERANCE
        );
      });
      const startConnected = near(curr.start);
      const endConnected = near(curr.end);
      const objectId = curr.zaznam.commonAttributes.id;
      const ctx = { objektovyTyp: objTyp.elementName, ...(objectId !== undefined ? { objectId } : {}), geometryIndex: 0 };
      if (!startConnected) {
        errors.push(mkError(ctx, 'warning', 'LINE_DANGLING_END',
          `Volný začátek linie (${curr.start.x}, ${curr.start.y}) — žádná sousední linie ${objTyp.elementName} v toleranci ${SNAP_TOLERANCE} m.`));
      }
      if (!endConnected) {
        errors.push(mkError(ctx, 'warning', 'LINE_DANGLING_END',
          `Volný konec linie (${curr.end.x}, ${curr.end.y}) — žádná sousední linie ${objTyp.elementName} v toleranci ${SNAP_TOLERANCE} m.`));
      }
    }
  }
  return errors;
}

function randomLineDtm(seed: number): JvfDtm {
  const r = rng(seed);
  const T = SNAP_TOLERANCE;
  const objekty: ObjektovyTyp[] = [];
  for (let t = 0; t < 3; t++) {
    const zaznamy: ZaznamObjektu[] = [];
    const n = 10 + Math.floor(r() * 120);
    const bx = -700000 - r() * 1000, by = -1100000 - r() * 1000;
    const span = 0.5 + r() * 3;
    const ends: Array<[number, number]> = [];
    for (let k = 0; k < n; k++) {
      const pt = (): [number, number] => {
        const known = ends[Math.floor(r() * ends.length)];
        if (known !== undefined && r() < 0.5) {
          // Konec v hraniční vzdálenosti od existujícího konce
          const off = pick(r, [0, T, T / 2, T - 1e-9, T + 1e-9, T * Math.SQRT1_2, 2 * T]);
          return [known[0] + (r() < 0.5 ? off : 0), known[1] + (r() < 0.5 ? -off : 0)];
        }
        return [coord(r, bx, span), coord(r, by, span)];
      };
      const s = pt();
      const e = r() < 0.1 ? [s[0], s[1]] as [number, number] : pt();
      ends.push(s, e);
      const mid = [coord(r, bx, span), coord(r, by, span)];
      const geometrie: ZaznamObjektu['geometrie'] = [];
      if (r() < 0.1) {
        geometrie.push({ type: 'Point', data: { id: 'x', srsName: '', srsDimension: 2, coordinates: [1, 1] } });
      }
      const u = r();
      if (u < 0.6) {
        geometrie.push({ type: 'LineString', data: { id: undefined, srsName: '', srsDimension: 2, coordinates: [...s, ...mid, ...e] } });
      } else if (u < 0.95) {
        geometrie.push({
          type: 'MultiCurve', data: {
            id: undefined, srsName: '', srsDimension: 3, curves: [
              { id: undefined, srsName: '', srsDimension: 3, coordinates: [...s, 300, ...mid, 301] },
              { id: undefined, srsName: '', srsDimension: 3, coordinates: [...mid, 301, ...e, 302] },
            ],
          },
        });
      } else {
        // MultiCurve bez segmentů (přeskočí se na další geometrii) / prázdná linie
        geometrie.push({ type: 'MultiCurve', data: { id: undefined, srsName: '', srsDimension: 2, curves: [] } });
        if (r() < 0.5) {
          geometrie.push({ type: 'LineString', data: { id: undefined, srsName: '', srsDimension: 2, coordinates: [...s, ...e] } });
        }
      }
      zaznamy.push(makeZaznam(r, geometrie, k));
    }
    objekty.push(makeObjTyp(`HraniceStavby${t}`, zaznamy));
  }
  return makeDtm(objekty);
}

describe('checkDanglingEnds — mřížka ≡ původní smyčka', () => {
  it('shoda na 200 náhodných datech (pořadí i zprávy)', () => {
    let total = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const dtm = randomLineDtm(seed);
      const expected = checkDanglingEndsRef(dtm);
      total += expected.length;
      expect(checkDanglingEnds(dtm)).toEqual(expected);
    }
    expect(total).toBeGreaterThan(100);
  });
});

// ---------------------------------------------------------------------------
// 3c — self-intersection s předfiltrem obálek
// ---------------------------------------------------------------------------

/** Původní `hasSelfIntersection` (ring) bez předfiltru. */
function hasSelfIntersectionRef(pts: Point2D[]): boolean {
  const n = pts.length;
  if (n < 4) return false;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const pi = pts[i]!, pi1 = pts[(i + 1) % n]!, pj = pts[j]!, pj1 = pts[(j + 1) % n]!;
      if (segmentsIntersect(pi.x, pi.y, pi1.x, pi1.y, pj.x, pj.y, pj1.x, pj1.y)) return true;
    }
  }
  return false;
}

/** Původní `lineStringHasSelfIntersection` (otevřená linie) bez předfiltru. */
function lineHasSelfIntersectionRef(coords: number[], dim: number): boolean {
  const pts = toPoints(coords, dim);
  if (pts.length < 4) return false;
  const n = pts.length;
  const first = pts[0]!, last = pts[n - 1]!;
  const closed = first.x === last.x && first.y === last.y;
  for (let i = 0; i < n - 1; i++) {
    for (let j = i + 2; j < n - 1; j++) {
      if (closed && i === 0 && j === n - 2) continue;
      const pi = pts[i]!, pi1 = pts[i + 1]!, pj = pts[j]!, pj1 = pts[j + 1]!;
      if (segmentsIntersect(pi.x, pi.y, pi1.x, pi1.y, pj.x, pj.y, pj1.x, pj1.y)) return true;
    }
  }
  return false;
}

/** Náhodná polyčára: celočíselná mřížka (dotyky, kolineární překryvy), drobné posuny o 1e-9…1e-6. */
function randomPolyline(r: () => number, base: number): Point2D[] {
  const n = 4 + Math.floor(r() * 12);
  const span = pick(r, [3, 10, 1000]);
  const pts: Point2D[] = [];
  for (let k = 0; k < n; k++) {
    const u = r();
    let x = base + Math.floor(r() * span), y = base + Math.floor(r() * span);
    if (u < 0.2) { x += pick(r, [1e-9, -1e-9, 1e-7, 1e-6, -1e-6, 2e-6]); }
    if (u > 0.98) x = NaN;
    else if (u > 0.96) y = Infinity;
    pts.push({ x, y });
  }
  if (r() < 0.3) pts.push({ ...pts[0]! }); // uzavřená linie
  return pts;
}

describe('self-intersection — předfiltr obálek ≡ bez předfiltru', () => {
  it('hasSelfIntersection (ring) a checkLineSelfIntersection na 3000 náhodných polyčarách', () => {
    const r = rng(42);
    let hits = 0, misses = 0;
    const zaznamy: ZaznamObjektu[] = [];
    const expected: TopologyError[] = [];
    for (let k = 0; k < 3000; k++) {
      const base = pick(r, [0, -700000, -1100000.37]);
      const pts = randomPolyline(r, base);
      const ref = hasSelfIntersectionRef(pts);
      expect(hasSelfIntersection(pts)).toBe(ref);

      const coords = pts.flatMap(p => [p.x, p.y]);
      const lineRef = lineHasSelfIntersectionRef(coords, 2);
      if (lineRef) hits++; else misses++;
      zaznamy.push({
        zapisObjektu: 'i', commonAttributes: { id: `L${k}` }, attributes: {},
        geometrie: [{ type: 'LineString', data: { id: undefined, srsName: '', srsDimension: 2, coordinates: coords } }],
      });
      if (lineRef) {
        expected.push(mkError({ objektovyTyp: 'Linie', objectId: `L${k}`, geometryIndex: 0 }, 'error',
          'LINE_SELF_INTERSECTION', 'LineString se kříží nebo překrývá sám se sebou (2D).'));
      }
    }
    expect(checkLineSelfIntersection(makeDtm([makeObjTyp('Linie', zaznamy)]))).toEqual(expected);
    expect(hits).toBeGreaterThan(100);
    expect(misses).toBeGreaterThan(100);
  });
});

// ---------------------------------------------------------------------------
// 3d — pointInPolygon s obálkou ringu
// ---------------------------------------------------------------------------

function pointOnRingRef(px: number, py: number, pts: Point2D[]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    const a = pts[i]!, b = pts[(i + 1) % n]!;
    if (pointOnSegment(px, py, a.x, a.y, b.x, b.y)) return true;
  }
  return false;
}

function rayCastInRingRef(px: number, py: number, pts: Point2D[]): boolean {
  const n = pts.length;
  let inside = false;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = pts[i]!.x, yi = pts[i]!.y, xj = pts[j]!.x, yj = pts[j]!.y;
    if (yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Původní `pointInPolygon` bez obálky. */
function pointInPolygonRef(px: number, py: number, exterior: number[], dim: number, interiors?: number[][]): boolean {
  const pts = toPoints(exterior, dim);
  if (pts.length < 3) return false;
  if (pointOnRingRef(px, py, pts)) return true;
  if (!rayCastInRingRef(px, py, pts)) return false;
  for (const interior of interiors ?? []) {
    const holePts = toPoints(interior, dim);
    if (holePts.length < 3) continue;
    if (pointOnRingRef(px, py, holePts)) return true;
    if (rayCastInRingRef(px, py, holePts)) return false;
  }
  return true;
}

describe('pointInPolygon — obálka ringu ≡ bez obálky', () => {
  it('shoda na náhodných polygonech s dírami a bodech na hranici / u obálky', () => {
    const r = rng(7);
    let inside = 0, outside = 0;
    for (let k = 0; k < 600; k++) {
      const base = pick(r, [0, -700000.5, -1100000]);
      const ring = (cx: number, cy: number, rad: number): number[] => {
        const n = 3 + Math.floor(r() * 8);
        const out: number[] = [];
        for (let v = 0; v < n; v++) {
          const ang = (v / n) * 2 * Math.PI;
          const rr = rad * (0.4 + r() * 0.6);
          let x = Math.round(cx + Math.cos(ang) * rr), y = Math.round(cy + Math.sin(ang) * rr);
          if (r() < 0.01) x = NaN;
          if (r() < 0.01) y = -Infinity;
          out.push(x, y);
        }
        if (r() < 0.7) out.push(out[0]!, out[1]!);
        return out;
      };
      const dim = 2;
      const exterior = ring(base, base, 20);
      const interiors = r() < 0.5 ? [ring(base, base, 5), ...(r() < 0.3 ? [[base, base, base + 1]] : [])] : undefined;
      const allRings = [exterior, ...(interiors ?? [])];

      for (let q = 0; q < 60; q++) {
        let px: number, py: number;
        const u = r();
        const rg = pick(r, allRings);
        const vi = 2 * Math.floor(r() * (rg.length / 2));
        const vx = rg[vi] ?? base, vy = rg[vi + 1] ?? base;
        if (u < 0.2) { px = vx; py = vy; } // vrchol
        else if (u < 0.4) { // střed hrany
          const wx = rg[(vi + 2) % rg.length] ?? vx, wy = rg[(vi + 3) % rg.length] ?? vy;
          px = (vx + wx) / 2; py = (vy + wy) / 2;
        } else if (u < 0.6) { // těsně za obálkou ±tolerance
          const ext = exterior.filter((_, idx) => idx % 2 === 0).filter(Number.isFinite);
          const m = pick(r, [0, 1e-9, 2e-9, 1e-7, 1e-6, 2e-6]);
          px = (r() < 0.5 ? Math.min(...ext) - m : Math.max(...ext) + m);
          py = vy;
        } else if (u < 0.65) { px = NaN; py = base; }
        else if (u < 0.7) { px = pick(r, [Infinity, -Infinity]); py = base; }
        else { px = base + (r() - 0.5) * 50; py = base + (r() - 0.5) * 50; }

        const ref = pointInPolygonRef(px, py, exterior, dim, interiors);
        if (ref) inside++; else outside++;
        expect(pointInPolygon(px, py, exterior, dim, interiors)).toBe(ref);
      }
    }
    expect(inside).toBeGreaterThan(1000);
    expect(outside).toBeGreaterThan(1000);
  });
});
