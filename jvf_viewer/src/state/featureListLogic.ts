/**
 * Čistá logika Přehledu prvků (`ui/featuresPanel.ts`) — fulltext nad typy
 * a záznamy, úrovně umístění přítomné v datech a výšky záznamu. Bez DOM
 * (panel sahá na DOM už při načtení modulu), unit testy ve
 * `featureListLogic.test.ts`.
 */
import type { ObjektovyTyp, ZaznamObjektu } from 'jvf-parser';
import { matchesSearch as matchesQuery } from '../util/search.js';
import { LEVEL_NONE, resolveLevelKey, type LevelKey } from './featureFilter.js';

/**
 * Predikát fulltextu pro záznamy typu `ot` — dotaz `query` (hledaný výraz
 * už normalizovaný přes `normalizeSearch`) normalizuje volající jednou za
 * render a název / element typu se porovná jednou za typ, ne pro každý
 * záznam. Prázdný dotaz = projde vše; shoda názvu nebo elementu typu =
 * projdou všechny záznamy typu; jinak rozhoduje DTM ID záznamu.
 */
export function searchMatcher(ot: ObjektovyTyp, query: string): (z: ZaznamObjektu) => boolean {
  if (!query) return () => true;
  if (matchesQuery(query, ot.nazev, ot.elementName)) return () => true;
  return (z) => matchesQuery(query, z.commonAttributes?.id);
}

/**
 * Zjistí úrovně umístění přítomné v datech, seřazené vzestupně; skupina
 * „bez úrovně" (`LEVEL_NONE`) je vždy poslední.
 */
export function collectPresentLevelKeys(objekty: ObjektovyTyp[]): LevelKey[] {
  const present = new Set<LevelKey>();
  for (const ot of objekty) {
    for (const z of ot.zaznamy) present.add(resolveLevelKey(z));
  }
  const numeric = [...present]
    .filter((k) => k !== LEVEL_NONE)
    .sort((a, b) => Number(a) - Number(b));
  if (present.has(LEVEL_NONE)) numeric.push(LEVEL_NONE);
  return numeric;
}

/**
 * Vytáhne Z-souřadnice (nadmořské výšky) ze všech geometrií záznamu. Z je
 * 3. složka souřadnic (index i+2) u geometrií s `srsDimension >= 3`. Plochy
 * mají dvojí geometrii (2D Polygon + 3D MultiCurve) — Polygon je obvykle 2D,
 * takže výšky pocházejí hlavně z MultiCurve/linií/bodů. Vrací jen konečné
 * hodnoty (bez NaN/Infinity).
 */
export function extractElevations(z: ZaznamObjektu): number[] {
  const out: number[] = [];
  const fromFlat = (coords: number[], srsDim: number): void => {
    const dim = srsDim > 0 ? srsDim : 2;
    if (dim < 3) return;
    for (let i = 0; i < coords.length; i += dim) {
      const zv = coords[i + 2];
      if (zv !== undefined && Number.isFinite(zv)) out.push(zv);
    }
  };
  for (const geom of z.geometrie ?? []) {
    switch (geom.type) {
      case 'Point': {
        const zv = geom.data.coordinates[2];
        if (zv !== undefined && Number.isFinite(zv)) out.push(zv);
        break;
      }
      case 'LineString':
        fromFlat(geom.data.coordinates, geom.data.srsDimension);
        break;
      case 'Polygon':
        fromFlat(geom.data.exterior, geom.data.srsDimension);
        break;
      case 'MultiCurve':
        for (const c of geom.data.curves) fromFlat(c.coordinates, c.srsDimension);
        break;
    }
  }
  return out;
}
