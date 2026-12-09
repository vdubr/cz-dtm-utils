/**
 * Kontroly 3.6, 3.8 a 3.9 — Duplicita a blízkost prvků (IS DTM).
 *
 * - 3.6 Duplicitní liniové prvky uvnitř JVF souboru
 *   (identické XYZ → chyba, identické XY s |ΔZ| < DUPLICATE_Z_TOLERANCE → varování)
 * - 3.8 Duplicita bodových prvků uvnitř JVF souboru (XY pro defbody, XYZ pro ZPS)
 * - 3.9 Blízkost bodů stejného typu (vzdálenost < MIN_DISTANCE_TOLERANCE, 3D)
 */
import { DUPLICATE_Z_TOLERANCE, MIN_DISTANCE_TOLERANCE } from './constants.js';
import { collectCoordSets, dist3D, getLevel, isDefBodElementName, mkCtx, mkError, toPoints, } from './geometry-math.js';
/**
 * Dvojice záznamů s `ZapisObjektu = 'd'` + `'i'`/`'u'` nepředstavuje duplicitu —
 * jde o vzor změnového souboru, kde se starý záznam maže a vzápětí vkládá nový
 * (často jen se změnou atributů, geometrie zůstává stejná).
 *
 * Vrací `true`, když má dvojice být přeskočena z duplicitních kontrol.
 */
function isChangesetDeleteInsertPair(a, b) {
    const za = a.zapisObjektu;
    const zb = b.zapisObjektu;
    return ((za === 'd' && (zb === 'i' || zb === 'u')) ||
        (zb === 'd' && (za === 'i' || za === 'u')));
}
/**
 * Kontrola 3.6 (částečná): Duplicitní liniové objekty ve stejném objektovém typu
 * s identickými XY vrcholy uvnitř jednoho JVF souboru.
 *
 * - Pokud je rozdíl Z = 0 na všech vrcholech: `DUPLICATE_LINE_ERROR` (chyba)
 * - Pokud je rozdíl Z < 0,12 m na všech vrcholech: `DUPLICATE_LINE_WARNING` (varování)
 *
 * Kódy: `DUPLICATE_LINE_ERROR`, `DUPLICATE_LINE_WARNING`
 */
export function checkDuplicateLines(dtm) {
    const errors = [];
    for (const objTyp of dtm.objekty) {
        // Pracujeme jen s liniovými a multi-curve objekty
        const lineZaznamy = objTyp.zaznamy.filter(z => z.geometrie.some(g => g.type === 'LineString' || g.type === 'MultiCurve'));
        if (lineZaznamy.length < 2)
            continue;
        // Map-based grouping (konzistentní s `checkDuplicatePoints`): klíč je
        // LEVEL + normalizovaná XY reprezentace linie → O(n) místo O(n²).
        // Duplicitní kontrola dle spec. probíhá per LEVEL (objekty na různých
        // úrovních — podzemí vs. povrch — nejsou duplicitní).
        const seen = new Map();
        for (const zaznam of lineZaznamy) {
            const sets = lineCoordSets(zaznam);
            const xyKey = extractLineXYKey(sets);
            if (xyKey === '')
                continue;
            const level = getLevel(zaznam);
            const key = `${level === null ? 'null' : level}|${xyKey}`;
            const objectId = zaznam.commonAttributes.id;
            const zCoords = extractLineZCoords(sets);
            const prev = seen.get(key);
            if (prev !== undefined) {
                if (isChangesetDeleteInsertPair(prev.zaznam, zaznam))
                    continue;
                // Kontext reportuje první nalezený záznam skupiny (konzistentní
                // s dřívějším pairwise chováním, kde `a` bylo první v pořadí).
                const ctx = mkCtx(objTyp.elementName, prev.id, 0);
                const maxZDiff = maxZDifference(prev.zCoords, zCoords);
                if (maxZDiff === 0) {
                    errors.push(mkError(ctx, 'error', 'DUPLICATE_LINE_ERROR', `Duplicitní linie (identické XYZ) s objektem ${objectId ?? '(bez id)'}.`));
                }
                else if (maxZDiff < DUPLICATE_Z_TOLERANCE) {
                    errors.push(mkError(ctx, 'warning', 'DUPLICATE_LINE_WARNING', `Duplicitní linie (identické XY, max. rozdíl Z=${maxZDiff.toFixed(3)} m < ${DUPLICATE_Z_TOLERANCE} m) s objektem ${objectId ?? '(bez id)'}.`));
                }
            }
            else {
                seen.set(key, { zaznam, id: objectId, zCoords });
            }
        }
    }
    return errors;
}
/** Sady souřadnic liniových geometrií záznamu (LineString, segmenty MultiCurve). */
function lineCoordSets(zaznam) {
    const sets = [];
    for (const geom of zaznam.geometrie) {
        if (geom.type === 'LineString' || geom.type === 'MultiCurve') {
            sets.push(...collectCoordSets(geom));
        }
    }
    return sets;
}
/** Vrátí kanonický string z XY souřadnic linie (normalizováno: nejmenší směr). */
function extractLineXYKey(sets) {
    const allXY = [];
    for (const { coords, dim } of sets) {
        for (const p of toPoints(coords, dim))
            allXY.push(`${p.x},${p.y}`);
    }
    if (allXY.length === 0)
        return '';
    // Deduplikace sousedů (spojnice segmentů MultiCurve)
    const dedup = [];
    for (const k of allXY) {
        if (dedup[dedup.length - 1] !== k)
            dedup.push(k);
    }
    // Kanonická orientace: menší z (první, poslední)
    const fwd = dedup.join('|');
    const rev = [...dedup].reverse().join('|');
    return fwd < rev ? fwd : rev;
}
/**
 * Vrátí Z souřadnice linie jako pole čísel (bez sousedních duplikátů).
 * Má-li kterákoli sada dimenzi < 3, vrací prázdné pole.
 */
function extractLineZCoords(sets) {
    const zs = [];
    for (const { coords, dim } of sets) {
        if (dim < 3)
            return [];
        for (let i = 2; i < coords.length; i += dim) {
            const z = coords[i];
            if (z !== undefined)
                zs.push(z);
        }
    }
    // Deduplikace sousedů
    const dedup = [];
    for (const z of zs) {
        if (dedup[dedup.length - 1] !== z)
            dedup.push(z);
    }
    return dedup;
}
function maxZDifference(a, b) {
    if (a.length !== b.length || a.length === 0)
        return Infinity;
    let max = 0;
    for (let i = 0; i < a.length; i++) {
        const az = a[i], bz = b[i];
        if (az === undefined || bz === undefined)
            return Infinity;
        max = Math.max(max, Math.abs(az - bz));
    }
    return max;
}
/**
 * Kontrola 3.8 (částečná): Podrobné body ZPS a bodové objekty ZPS musí mít
 * unikátní XYZ (3D) napříč záznamy uvnitř JVF souboru.
 * Definiční body musí mít unikátní XY (2D).
 *
 * Kód chyby: `DUPLICATE_POINT`
 */
export function checkDuplicatePoints(dtm) {
    const errors = [];
    for (const objTyp of dtm.objekty) {
        const isDefBod = isDefBodElementName(objTyp.elementName);
        // Sbíráme záznamy s Point geometrií
        const pointZaznamy = objTyp.zaznamy.filter(z => z.geometrie.some(g => g.type === 'Point'));
        if (pointZaznamy.length < 2)
            continue;
        const seen = new Map();
        for (const zaznam of pointZaznamy) {
            const objectId = zaznam.commonAttributes.id;
            const level = getLevel(zaznam);
            for (let gi = 0; gi < zaznam.geometrie.length; gi++) {
                const geom = zaznam.geometrie[gi];
                if (geom === undefined || geom.type !== 'Point')
                    continue;
                const { coordinates } = geom.data;
                const x = coordinates[0], y = coordinates[1], z = coordinates[2];
                if (x === undefined || y === undefined)
                    continue;
                // Klíč zahrnuje LEVEL — kontrola per úroveň umístění dle spec.
                const levelKey = level === null ? 'null' : String(level);
                const key = isDefBod
                    ? `${levelKey}|${x},${y}`
                    : `${levelKey}|${x},${y},${z ?? ''}`;
                const prev = seen.get(key);
                if (prev !== undefined) {
                    if (isChangesetDeleteInsertPair(prev.zaznam, zaznam))
                        continue;
                    const ctx = mkCtx(objTyp.elementName, objectId, gi);
                    errors.push(mkError(ctx, 'error', 'DUPLICATE_POINT', `Duplicitní bod ${isDefBod ? 'XY' : 'XYZ'} (${isDefBod ? `${x}, ${y}` : `${x}, ${y}, ${z ?? '?'}`}) ` +
                        `nalezen také v záznamu ${prev.id ?? '(bez id)'}.`));
                }
                else {
                    seen.set(key, { id: objectId, zaznam });
                }
            }
        }
    }
    return errors;
}
/**
 * Kontrola 3.9: Dva a více bodových objektů stejného typu ve vzdálenosti
 * menší než MIN_DISTANCE_TOLERANCE (3D). Výstup: varování.
 *
 * Kód: `POINTS_TOO_CLOSE`
 */
export function checkPointProximity(dtm) {
    const errors = [];
    for (const objTyp of dtm.objekty) {
        const pointZaznamy = objTyp.zaznamy.filter(z => z.geometrie.some(g => g.type === 'Point'));
        if (pointZaznamy.length < 2)
            continue;
        // Extrahovat body s pozicí a úrovní umístění (LEVEL)
        const pts = pointZaznamy.map(z => {
            const geom = z.geometrie.find(g => g.type === 'Point');
            if (geom?.type !== 'Point')
                return undefined;
            const c = geom.data.coordinates;
            return {
                zaznam: z,
                id: z.commonAttributes.id,
                level: getLevel(z),
                x: c[0] ?? 0,
                y: c[1] ?? 0,
                z: c[2],
            };
        }).filter((p) => p !== undefined);
        // Mřížka podle LEVEL a XY buňky: pár s 3D vzdáleností < T má |Δx|, |Δy| < T,
        // tedy při buňce 2T leží v sousedních buňkách (3×3) i se značnou rezervou
        // na zaokrouhlení. Mřížka jen vybírá kandidáty — o chybě dál rozhoduje
        // původní podmínka, kandidáti j > i se prochází vzestupně → stejné pořadí
        // chyb jako u dvojité smyčky přes všechny páry.
        const grid = buildPointGrid(pts, PROXIMITY_CELL);
        for (let i = 0; i < pts.length; i++) {
            const a = pts[i];
            if (a === undefined)
                continue;
            for (const j of gridCandidatesAfter(grid, a, i, PROXIMITY_CELL)) {
                const b = pts[j];
                if (b === undefined)
                    continue;
                if (a.level !== b.level)
                    continue;
                const d = dist3D(a.x, a.y, a.z, b.x, b.y, b.z);
                if (d > 0 && d < MIN_DISTANCE_TOLERANCE) {
                    if (isChangesetDeleteInsertPair(a.zaznam, b.zaznam))
                        continue;
                    const ctx = mkCtx(objTyp.elementName, a.id, 0);
                    errors.push(mkError(ctx, 'warning', 'POINTS_TOO_CLOSE', `Bod je ve vzdálenosti ${d.toFixed(4)} m od bodu ${b.id ?? '(bez id)'} — méně než tolerance ${MIN_DISTANCE_TOLERANCE} m (3D).`));
                }
            }
        }
    }
    return errors;
}
// ---------------------------------------------------------------------------
// Mřížka pro checkPointProximity
// ---------------------------------------------------------------------------
/** Velikost buňky mřížky: 2× tolerance (viz komentář v `checkPointProximity`). */
const PROXIMITY_CELL = 2 * MIN_DISTANCE_TOLERANCE;
function cellKey(level, cx, cy) {
    return `${level === null ? 'null' : level}|${cx}|${cy}`;
}
/** Indexy bodů podle buňky (v rámci buňky vzestupně). */
function buildPointGrid(pts, cell) {
    const grid = new Map();
    for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (p === undefined)
            continue;
        const key = cellKey(p.level, Math.floor(p.x / cell), Math.floor(p.y / cell));
        const bucket = grid.get(key);
        if (bucket === undefined)
            grid.set(key, [i]);
        else
            bucket.push(i);
    }
    return grid;
}
/**
 * Indexy j > i bodů ve 3×3 okolních buňkách bodu `p` (stejný LEVEL),
 * seřazené vzestupně. Body s nekonečnou/NaN souřadnicí nemají sousedy
 * (vzdálenost k nim je NaN/Infinity, podmínka `d < T` nikdy neplatí).
 */
function gridCandidatesAfter(grid, p, i, cell) {
    const cx = Math.floor(p.x / cell);
    const cy = Math.floor(p.y / cell);
    if (!Number.isFinite(cx) || !Number.isFinite(cy))
        return [];
    const out = [];
    for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
            const bucket = grid.get(cellKey(p.level, cx + dx, cy + dy));
            if (bucket === undefined)
                continue;
            for (const j of bucket)
                if (j > i)
                    out.push(j);
        }
    }
    return out.sort((m, n) => m - n);
}
//# sourceMappingURL=duplicates.js.map