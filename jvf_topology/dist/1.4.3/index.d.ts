/**
 * Topologická validace JVF DTM objektů — barrel modul.
 *
 * Tři vrstvy kontrol (viz CLAUDE.md):
 *  - Vrstva 1: Geometrická validita (bez závislostí mezi objekty)   → `validity.ts`
 *  - Vrstva 2: Konzistence uvnitř záznamu (Polygon ↔ MultiCurve)    → `consistency.ts`
 *  - Vrstva 3: Meziobjektová topologie                              → `relations.ts`
 *
 * IS DTM 1.5+1.6 (rozsah a přesnost souřadnic)                      → `bounds.ts`
 * IS DTM 3.4+3.5+3.10 (self-intersection, nulový/krátký segment)    → `segments.ts`
 * IS DTM 3.6+3.8+3.9 (duplicitní linie/body, blízkost bodů)         → `duplicates.ts`
 */
import { type JvfDtm } from 'jvf-dtm-types';
import type { TopologyCheck, TopologyError } from './types.js';
export type { TopologyCheck, TopologyError, TopologyErrorSeverity } from './types.js';
export { DEFBOD_PLOCHA_PAIRS, DEFBOD_PLOCHA_PAIRS_1501, DUPLICATE_Z_TOLERANCE, MIN_DISTANCE_TOLERANCE, OSA_OBVOD_PAIRS, OSA_OBVOD_PAIRS_1501, SJTSK_BOUNDS, SNAP_TOLERANCE, Z_BOUNDS_DEFBOD, Z_BOUNDS_ZPS, } from './constants.js';
export { checkGeometricValidity } from './validity.js';
export { checkPolygonMultiCurveConsistency } from './consistency.js';
export { checkCoordinateBounds, checkCoordinatePrecision } from './bounds.js';
export { checkLineSelfIntersection, checkMinSegmentLength, checkZeroLengthSegments, } from './segments.js';
export { checkDuplicateLines, checkDuplicatePoints, checkPointProximity, } from './duplicates.js';
export { checkDanglingEnds, checkDefBodInPlocha, checkOsaInObvod, } from './relations.js';
export { checkDelAreaContainsDefBodPlocha } from './del-areas.js';
/** Úroveň umístění objektu (LEVEL −3 … +3) ze záznamu; viz `geometry-math.ts`. */
export { getLevel } from './geometry-math.js';
/**
 * Režim validace — určuje, které kontroly jsou smysluplné.
 *
 * - `'complete'`: kompletní JVF soubor obsahující celou ZPS v rámci území.
 *   Lze spouštět všechny kontroly včetně meziobjektové topologie.
 * - `'changeset'`: změnový JVF (TypZapisu="změnové věty") obsahující jen
 *   insert/update/delete záznamy. Meziobjektové kontroly (Vrstva 3) by
 *   generovaly false positives, protože sousední objekty jsou v databázi
 *   ZPS, kterou náš balíček nevidí.
 * - `'auto'`: detekce z `dtm.typZapisu`.
 */
export type ValidationMode = 'complete' | 'changeset' | 'auto';
/** Volby validace: režim + explicitní verze (jinak se odvodí z `dtm.verze`). */
export interface RunAllChecksOptions {
    mode?: ValidationMode;
    /** Verze specifikace; default = `dtm.verze`. Řídí výběr párové tabulky. */
    version?: string;
}
/**
 * Tabulka párů DefBod ↔ Plocha pro verzi souboru — jediné místo výběru,
 * sdílené meziobjektovou kontrolou (Vrstva 3A) i kontrolou DEL oblastí.
 *
 * - chybějící verze, JVF 1.4.3 a dialekty nad 1.4.3 (ŽXML 1.4.2.1) → `DEFBOD_PLOCHA_PAIRS`
 * - JVF 1.5.0.1 / 1.5.0.2 a dialekty nad nimi (ŽXML 1.5.1.6, UDM 2.1.1) → `DEFBOD_PLOCHA_PAIRS_1501`
 * - neznámá verze → `DEFBOD_PLOCHA_PAIRS` (pro DEL kontrolu zachová dřívější chování;
 *   meziobjektové kontroly se pro neznámou verzi nespouštějí vůbec)
 */
export declare function defBodPlochaPairsForVersion(version: string | undefined): ReadonlyArray<{
    defbod: string;
    plocha: string;
}>;
/**
 * Spustí zadané kontroly nad DTM dokumentem a vrátí souhrnný seznam chyb.
 */
export declare function runTopologyChecks(dtm: JvfDtm, checks: TopologyCheck[]): TopologyError[];
/**
 * Spustí všechny implementované kontroly.
 *
 * @param dtm  Parsovaný JVF DTM dokument.
 * @param mode Režim validace:
 *   - `'complete'` — kompletní ZPS, běží všechny vrstvy (default pro starší volající).
 *   - `'changeset'` — jen změnový soubor, Vrstva 3 se přeskočí.
 *   - `'auto'` — detekce z `dtm.typZapisu` (doporučeno).
 *
 * Vrstva 1: Geometrická validita
 * Vrstva 2: Konzistence Polygon ↔ MultiCurve
 * IS DTM 1.5: Rozsah souřadnic S-JTSK
 * IS DTM 1.6: Přesnost souřadnic na cm
 * IS DTM 3.4: Self-intersection liniových prvků
 * IS DTM 3.5: Nulová délka segmentu
 * IS DTM 3.6: Duplicity liniových prvků (v rámci JVF)
 * IS DTM 3.8: Duplicita bodů (v rámci JVF)
 * IS DTM 3.9: Blízkost bodů
 * IS DTM 3.10: Minimální délka segmentu
 * DEL oblasti: Definiční bod uvnitř DEL oblasti kompletní ZPS (warning)
 * Vrstva 3A: Definiční bod leží v odpovídající ploše   (pouze 'complete')
 * Vrstva 3B: Osa PK leží uvnitř Obvodu PK              (pouze 'complete')
 * Vrstva 3C: Volné konce liniových prvků               (pouze 'complete')
 */
export declare function runAllChecks(dtm: JvfDtm, modeOrOptions?: ValidationMode | RunAllChecksOptions): TopologyError[];
//# sourceMappingURL=index.d.ts.map