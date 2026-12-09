/**
 * Vrstva 3 — Meziobjektová topologie.
 *
 * - 3A: Definiční bod leží v odpovídající ploše (`DEFBOD_PLOCHA_PAIRS`)
 * - 3B: Osa pozemní komunikace leží uvnitř Obvodu pozemní komunikace (`OSA_OBVOD_PAIRS`)
 * - 3C: Volné konce liniových prvků stejného objektového typu (`SNAP_TOLERANCE`)
 */

import type { JvfDtm, ZaznamObjektu } from 'jvf-dtm-types';
import type { Point2D, TopologyError } from './types.js';
import {
  DEFBOD_PLOCHA_PAIRS,
  OSA_OBVOD_PAIRS,
  SNAP_TOLERANCE,
} from './constants.js';
import {
  buildIndex,
  collectCoordSets,
  dist3D,
  extractPolygons,
  getLevel,
  mkCtx,
  mkError,
  pointInPreparedPolygon,
  preparePolygon,
  toPoints,
  type PreparedPolygon,
} from './geometry-math.js';

/** Polygony objektového typu předpřipravené pro opakované testy bodu. */
function preparedPolygonsOf(objTyp: Parameters<typeof extractPolygons>[0]): PreparedPolygon[] {
  return extractPolygons(objTyp).map(({ exterior, dim, interiors }) =>
    preparePolygon(exterior, dim, interiors)
  );
}

// ---------------------------------------------------------------------------
// Vrstva 3A — DefBod leží v odpovídající Ploše
// ---------------------------------------------------------------------------

/**
 * Vrstva 3A: Každý definiční bod musí ležet uvnitř (nebo na hranici) své
 * odpovídající plochy (2D, stejné LEVEL-agnostické párování dle elementName).
 *
 * Kódy:
 * - `DEFBOD_OUTSIDE_PLOCHA`   — bod leží mimo jakoukoliv plochu svého typu
 * - `DEFBOD_NO_PLOCHA`        — v JVF souboru není žádná plocha odpovídajícího typu
 */
export function checkDefBodInPlocha(
  dtm: JvfDtm,
  pairs: ReadonlyArray<{ defbod: string; plocha: string }> = DEFBOD_PLOCHA_PAIRS
): TopologyError[] {
  const errors: TopologyError[] = [];
  const index = buildIndex(dtm);

  for (const pair of pairs) {
    const defbodTyp = index.get(pair.defbod);
    const plochaTyp = index.get(pair.plocha);

    if (defbodTyp === undefined || defbodTyp.zaznamy.length === 0) continue;
    if (plochaTyp === undefined || plochaTyp.zaznamy.length === 0) {
      // Plocha chybí v souboru — ohlásit pro každý defbod
      for (const zaznam of defbodTyp.zaznamy) {
        const objectId = zaznam.commonAttributes.id;
        errors.push(mkError(
          mkCtx(pair.defbod, objectId, 0),
          'warning',
          'DEFBOD_NO_PLOCHA',
          `Pro definiční bod ${pair.defbod} není v JVF souboru žádná plocha ${pair.plocha}.`
        ));
      }
      continue;
    }

    // Předpřipravit polygony plochy
    const polygons = preparedPolygonsOf(plochaTyp);

    for (const zaznam of defbodTyp.zaznamy) {
      const objectId = zaznam.commonAttributes.id;
      const ptGeom = zaznam.geometrie.find(g => g.type === 'Point');
      if (ptGeom?.type !== 'Point') continue;

      const coords = ptGeom.data.coordinates;
      const px = coords[0], py = coords[1];
      if (px === undefined || py === undefined) continue;

      const inside = polygons.some(poly => pointInPreparedPolygon(px, py, poly));

      if (!inside) {
        errors.push(mkError(
          mkCtx(pair.defbod, objectId, 0),
          'error',
          'DEFBOD_OUTSIDE_PLOCHA',
          `Definiční bod (${px}, ${py}) neleží uvnitř žádné plochy ${pair.plocha} v JVF souboru.`
        ));
      }
    }
  }

  return errors;
}

// ---------------------------------------------------------------------------
// Vrstva 3B — Osa pozemní komunikace leží uvnitř Obvodu PK
// ---------------------------------------------------------------------------

/**
 * Vrstva 3B: Všechny vrcholy linie Osy musí ležet uvnitř (nebo na hranici)
 * alespoň jednoho Obvodu stejné DI skupiny (2D).
 *
 * Kódy:
 * - `OSA_OUTSIDE_OBVOD`  — bod osy leží mimo jakýkoliv obvod
 * - `OSA_NO_OBVOD`       — v JVF souboru není žádný obvod odpovídajícího typu
 */
export function checkOsaInObvod(
  dtm: JvfDtm,
  pairs: ReadonlyArray<{ osa: string; obvod: string }> = OSA_OBVOD_PAIRS
): TopologyError[] {
  const errors: TopologyError[] = [];
  const index = buildIndex(dtm);

  for (const pair of pairs) {
    const osaTyp = index.get(pair.osa);
    const obvodTyp = index.get(pair.obvod);

    if (osaTyp === undefined || osaTyp.zaznamy.length === 0) continue;

    if (obvodTyp === undefined || obvodTyp.zaznamy.length === 0) {
      for (const zaznam of osaTyp.zaznamy) {
        const objectId = zaznam.commonAttributes.id;
        errors.push(mkError(
          mkCtx(pair.osa, objectId, 0),
          'warning',
          'OSA_NO_OBVOD',
          `Pro osu ${pair.osa} není v JVF souboru žádný obvod ${pair.obvod}.`
        ));
      }
      continue;
    }

    const polygons = preparedPolygonsOf(obvodTyp);

    for (const zaznam of osaTyp.zaznamy) {
      const objectId = zaznam.commonAttributes.id;

      for (let gi = 0; gi < zaznam.geometrie.length; gi++) {
        const geom = zaznam.geometrie[gi];
        if (geom === undefined) continue;
        if (geom.type !== 'LineString' && geom.type !== 'MultiCurve') continue;

        const ctx = mkCtx(pair.osa, objectId, gi);

        for (const { coords, dim } of collectCoordSets(geom)) {
          const outsidePt = findPointOutsidePolygons(coords, dim, polygons);
          if (outsidePt !== undefined) {
            errors.push(mkError(
              ctx,
              'error',
              'OSA_OUTSIDE_OBVOD',
              `Bod osy (${outsidePt.x}, ${outsidePt.y}) neleží uvnitř žádného obvodu ${pair.obvod}.`
            ));
            break;
          }
        }
      }
    }
  }

  return errors;
}

function findPointOutsidePolygons(
  coords: number[],
  dim: number,
  polygons: PreparedPolygon[]
): Point2D | undefined {
  for (let i = 0; i + 1 < coords.length; i += dim) {
    const x = coords[i], y = coords[i + 1];
    if (x === undefined || y === undefined) continue;
    const inside = polygons.some(poly => pointInPreparedPolygon(x, y, poly));
    if (!inside) return { x, y };
  }
  return undefined;
}

// ---------------------------------------------------------------------------
// Vrstva 3C — Volné konce liniových prvků
// ---------------------------------------------------------------------------

/**
 * Vrstva 3C: Sdílené body sousedních linií stejného objektového typu.
 * Konec jedné linie musí být ve snap toleranci od začátku nebo konce jiné linie.
 * Volný konec = žádná jiná linie ze stejného objektového typu v JVF souboru
 * nezačíná ani nekončí blíže než SNAP_TOLERANCE.
 *
 * Samostatná uzavřená smyčka (start ≈ end v toleranci `SNAP_TOLERANCE`) se
 * nehlásí — oba konce jsou spojené samy se sebou.
 *
 * Kód: `LINE_DANGLING_END`
 *
 * Závažnost: warning — DTM spec. neřeší linie jako topologicky uzavřené sítě
 * na úrovni JVF souboru (to je DB záležitost), ale v praxi jsou volné konce
 * indikátorem chyby digitalizace.
 */
export function checkDanglingEnds(dtm: JvfDtm): TopologyError[] {
  const errors: TopologyError[] = [];

  for (const objTyp of dtm.objekty) {
    // Pracujeme jen s liniovými typy
    const lineZaznamy = objTyp.zaznamy.filter(z =>
      z.geometrie.some(g => g.type === 'LineString' || g.type === 'MultiCurve')
    );
    if (lineZaznamy.length < 2) continue;

    // Extrahovat start/end každé linie a její úroveň umístění (LEVEL)
    const endpoints = lineZaznamy.map(z => {
      const start = extractLineStart(z);
      const end = extractLineEnd(z);
      return { zaznam: z, level: getLevel(z), start, end };
    }).filter((e): e is { zaznam: ZaznamObjektu; level: number | null; start: Point2D; end: Point2D } =>
      e.start !== undefined && e.end !== undefined
    );

    if (endpoints.length < 2) continue;

    // Mřížka koncových bodů (start i end, s indexem linie) podle LEVEL a XY
    // buňky. Spojení vyžaduje 2D vzdálenost ≤ SNAP_TOLERANCE, tedy |Δx|, |Δy|
    // ≤ T — při buňce 2T leží partner v sousedních buňkách (3×3) i s rezervou
    // na zaokrouhlení. Mřížka jen vybírá kandidáty, rozhoduje původní podmínka;
    // vnější smyčka zůstává → stejné pořadí chyb.
    const grid = new Map<string, number[]>();
    const addEndpoint = (p: Point2D, level: number | null, idx: number): void => {
      const key = endpointCellKey(level, Math.floor(p.x / DANGLING_CELL), Math.floor(p.y / DANGLING_CELL));
      const bucket = grid.get(key);
      if (bucket === undefined) grid.set(key, [idx]);
      else bucket.push(idx);
    };
    endpoints.forEach((e, idx) => {
      addEndpoint(e.start, e.level, idx);
      addEndpoint(e.end, e.level, idx);
    });

    /** Existuje jiná linie (j ≠ i, stejný LEVEL), jejíž start/end je ≤ T od `p`? */
    const isConnected = (p: Point2D, i: number, level: number | null): boolean => {
      const cx = Math.floor(p.x / DANGLING_CELL);
      const cy = Math.floor(p.y / DANGLING_CELL);
      // NaN/Infinity: vzdálenost je NaN/Infinity → nikdy ≤ T (stejně jako dřív).
      if (!Number.isFinite(cx) || !Number.isFinite(cy)) return false;
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const bucket = grid.get(endpointCellKey(level, cx + dx, cy + dy));
          if (bucket === undefined) continue;
          for (const j of bucket) {
            const other = endpoints[j];
            if (j === i || other === undefined) continue;
            if (other.level !== level) continue;
            if (
              dist3D(p.x, p.y, undefined, other.start.x, other.start.y, undefined) <= SNAP_TOLERANCE ||
              dist3D(p.x, p.y, undefined, other.end.x, other.end.y, undefined) <= SNAP_TOLERANCE
            ) return true;
          }
        }
      }
      return false;
    };

    for (let i = 0; i < endpoints.length; i++) {
      const curr = endpoints[i];
      if (curr === undefined) continue;

      // Samostatná uzavřená smyčka (start ≈ end) není volný konec — oba
      // konce jsou spojené samy se sebou, i když linie nemá žádné sousedy.
      if (dist3D(curr.start.x, curr.start.y, undefined, curr.end.x, curr.end.y, undefined) <= SNAP_TOLERANCE) {
        continue;
      }

      // Start / end tohoto prvku — jen sousedé na stejné úrovni umístění
      const startConnected = isConnected(curr.start, i, curr.level);
      const endConnected = isConnected(curr.end, i, curr.level);

      const ctx = mkCtx(objTyp.elementName, curr.zaznam.commonAttributes.id, 0);

      if (!startConnected) {
        errors.push(mkError(
          ctx,
          'warning',
          'LINE_DANGLING_END',
          `Volný začátek linie (${curr.start.x}, ${curr.start.y}) — žádná sousední linie ${objTyp.elementName} v toleranci ${SNAP_TOLERANCE} m.`
        ));
      }
      if (!endConnected) {
        errors.push(mkError(
          ctx,
          'warning',
          'LINE_DANGLING_END',
          `Volný konec linie (${curr.end.x}, ${curr.end.y}) — žádná sousední linie ${objTyp.elementName} v toleranci ${SNAP_TOLERANCE} m.`
        ));
      }
    }
  }

  return errors;
}

/** První sada souřadnic první liniové geometrie záznamu (s ≥ 1 sadou). */
function firstLineGeometrySets(zaznam: ZaznamObjektu): { coords: number[]; dim: number }[] | undefined {
  for (const geom of zaznam.geometrie) {
    if (geom.type !== 'LineString' && geom.type !== 'MultiCurve') continue;
    const sets = collectCoordSets(geom);
    if (sets.length > 0) return sets;
  }
  return undefined;
}

function extractLineStart(zaznam: ZaznamObjektu): Point2D | undefined {
  const first = firstLineGeometrySets(zaznam)?.[0];
  if (first === undefined) return undefined;
  return toPoints(first.coords, first.dim)[0];
}

function extractLineEnd(zaznam: ZaznamObjektu): Point2D | undefined {
  const sets = firstLineGeometrySets(zaznam);
  const last = sets?.[sets.length - 1];
  if (last === undefined) return undefined;
  const pts = toPoints(last.coords, last.dim);
  return pts[pts.length - 1];
}

/** Velikost buňky mřížky koncových bodů: 2× SNAP_TOLERANCE. */
const DANGLING_CELL = 2 * SNAP_TOLERANCE;

function endpointCellKey(level: number | null, cx: number, cy: number): string {
  return `${level === null ? 'null' : level}|${cx}|${cy}`;
}
