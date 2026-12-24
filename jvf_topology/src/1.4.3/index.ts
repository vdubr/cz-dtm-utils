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

import {
  TYP_DATOVE_SADY_VYDEJ_PSPI,
  baseJvfVersionOf,
  dialectOf,
  type JvfBaseVersion,
  type JvfDtm,
} from 'jvf-dtm-types';
import type { TopologyCheck, TopologyError } from './types.js';
import {
  DEFBOD_PLOCHA_PAIRS,
  DEFBOD_PLOCHA_PAIRS_1501,
  OSA_OBVOD_PAIRS,
  OSA_OBVOD_PAIRS_1501,
} from './constants.js';

import { checkGeometricValidity } from './validity.js';
import { checkPolygonMultiCurveConsistency } from './consistency.js';
import { checkCoordinateBounds, checkCoordinatePrecision } from './bounds.js';
import {
  checkLineSelfIntersection,
  checkMinSegmentLength,
  checkZeroLengthSegments,
} from './segments.js';
import {
  checkDuplicateLines,
  checkDuplicatePoints,
  checkPointProximity,
} from './duplicates.js';
import {
  checkDanglingEnds,
  checkDefBodInPlocha,
  checkOsaInObvod,
} from './relations.js';
import { checkDelAreaContainsDefBodPlocha } from './del-areas.js';

// ---------------------------------------------------------------------------
// Re-exporty
// ---------------------------------------------------------------------------

export type { TopologyCheck, TopologyError, TopologyErrorSeverity } from './types.js';

export {
  DEFBOD_PLOCHA_PAIRS,
  DEFBOD_PLOCHA_PAIRS_1501,
  DUPLICATE_Z_TOLERANCE,
  MIN_DISTANCE_TOLERANCE,
  OSA_OBVOD_PAIRS,
  OSA_OBVOD_PAIRS_1501,
  SJTSK_BOUNDS,
  SNAP_TOLERANCE,
  Z_BOUNDS_DEFBOD,
  Z_BOUNDS_ZPS,
} from './constants.js';

export { checkGeometricValidity } from './validity.js';
export { checkPolygonMultiCurveConsistency } from './consistency.js';
export { checkCoordinateBounds, checkCoordinatePrecision } from './bounds.js';
export {
  checkLineSelfIntersection,
  checkMinSegmentLength,
  checkZeroLengthSegments,
} from './segments.js';
export {
  checkDuplicateLines,
  checkDuplicatePoints,
  checkPointProximity,
} from './duplicates.js';
export {
  checkDanglingEnds,
  checkDefBodInPlocha,
  checkOsaInObvod,
} from './relations.js';
export { checkDelAreaContainsDefBodPlocha } from './del-areas.js';

/** Úroveň umístění objektu (LEVEL −3 … +3) ze záznamu; viz `geometry-math.ts`. */
export { getLevel } from './geometry-math.js';

// ---------------------------------------------------------------------------
// Hlavní vstupní body
// ---------------------------------------------------------------------------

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

/**
 * Rozhodne výsledný režim na základě `mode` a obsahu dokumentu.
 *
 * `TypDatoveSady=11` („Výdej PSPI", 1.5.0.1) se chová jako `complete` — jde
 * o kompletní výdej PSPI; ZPS meziobjektové kontroly se PSPI objektů netýkají
 * (nejsou v párech), takže complete nevytváří false positives.
 */
function resolveMode(dtm: JvfDtm, mode: ValidationMode): 'complete' | 'changeset' {
  if (mode !== 'auto') return mode;
  if (dtm.typDatoveSady === TYP_DATOVE_SADY_VYDEJ_PSPI) return 'complete';
  return dtm.typZapisu === 'změnové věty' ? 'changeset' : 'complete';
}

/** Volby validace: režim + explicitní verze (jinak se odvodí z `dtm.verze`). */
export interface RunAllChecksOptions {
  mode?: ValidationMode;
  /** Verze specifikace; default = `dtm.verze`. Řídí výběr párové tabulky. */
  version?: string;
}

/** Páry objektových typů pro meziobjektové kontroly jedné verze JVF. */
export interface TopologyPairs {
  /** Definiční bod ↔ plocha (Vrstva 3A, kontrola DEL oblastí). */
  defbodPlocha: ReadonlyArray<{ defbod: string; plocha: string }>;
  /** Osa ↔ obvod pozemní komunikace (Vrstva 3B). */
  osaObvod: ReadonlyArray<{ osa: string; obvod: string }>;
}

/**
 * Páry podle základní verze JVF DTM (#24 R7) — každá verze musí mít záznam
 * (úplnost hlídá kompilátor). Dialekty berou páry své základní verze.
 */
export const TOPOLOGY_PAIRS_BY_VERSION: Readonly<Record<JvfBaseVersion, TopologyPairs>> = {
  '1.4.3': { defbodPlocha: DEFBOD_PLOCHA_PAIRS, osaObvod: OSA_OBVOD_PAIRS },
  '1.5.0.1': { defbodPlocha: DEFBOD_PLOCHA_PAIRS_1501, osaObvod: OSA_OBVOD_PAIRS_1501 },
  '1.5.0.2': { defbodPlocha: DEFBOD_PLOCHA_PAIRS_1501, osaObvod: OSA_OBVOD_PAIRS_1501 },
};

/** Páry pro verzi souboru podle její základní verze JVF; neznámá verze → `undefined`. */
function pairsForVersion(version: string): TopologyPairs | undefined {
  const base = baseJvfVersionOf(version);
  return base ? TOPOLOGY_PAIRS_BY_VERSION[base] : undefined;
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
export function defBodPlochaPairsForVersion(
  version: string | undefined
): ReadonlyArray<{ defbod: string; plocha: string }> {
  return (version ? pairsForVersion(version) : undefined)?.defbodPlocha ?? DEFBOD_PLOCHA_PAIRS;
}

/**
 * Sestaví meziobjektové (Vrstva 3) kontroly pro danou verzi. Pro neznámou
 * (nepodporovanou) verzi vrací prázdné pole — spustí se jen generické checky
 * (R7: bezpečný default, žádné false positives).
 */
function crossObjectChecksForVersion(version: string | undefined): TopologyCheck[] {
  // Prázdná/chybějící verze → DEFAULT_VERSION (1.4.3) — zpětná kompatibilita.
  if (!version) return CROSS_OBJECT_CHECKS;
  // Dialekt bez meziobjektových kontrol (UDM: nepracuje s plošnou mapou —
  // páry DTM by dávaly false positives); rozhoduje příznak v registru dialektů.
  if (dialectOf(version)?.crossObjectTopology === false) return [];
  // JVF DTM a dialekty s kontrolami (ŽXML: objekty SŽ do párů nevstupují)
  // podle páru tabulek základní verze JVF.
  const pairs = pairsForVersion(version);
  // Neznámá (nepodporovaná) verze (např. „9.9.9") — jen generické checky (R7).
  if (!pairs) return [];
  return [
    (dtm) => checkDefBodInPlocha(dtm, pairs.defbodPlocha),
    (dtm) => checkOsaInObvod(dtm, pairs.osaObvod),
    checkDanglingEnds,
  ];
}

/**
 * Spustí zadané kontroly nad DTM dokumentem a vrátí souhrnný seznam chyb.
 */
export function runTopologyChecks(
  dtm: JvfDtm,
  checks: TopologyCheck[]
): TopologyError[] {
  return checks.flatMap((check) => check(dtm));
}

/**
 * Kontroly bezpečné pro kompletní i změnový režim.
 * Ověřují validitu geometrie jednotlivých záznamů a vztahy uvnitř záznamu,
 * bez závislosti na referenční databázi. Kontrolu DEL oblastí (také pro oba
 * režimy) přidává `runAllChecks` zvlášť — potřebuje tabulku párů podle verze.
 */
const BASE_CHECKS: TopologyCheck[] = [
  checkGeometricValidity,
  checkPolygonMultiCurveConsistency,
  checkCoordinateBounds,
  checkCoordinatePrecision,
  checkLineSelfIntersection,
  checkZeroLengthSegments,
  checkDuplicateLines,
  checkDuplicatePoints,
  checkPointProximity,
  checkMinSegmentLength,
];

/**
 * Meziobjektové kontroly (Vrstva 3) — vyžadují kompletní ZPS v dokumentu.
 * V režimu `'changeset'` se neprovádějí, protože sousední geometrie,
 * plochy a obvody mohou existovat v referenční databázi mimo JVF soubor.
 */
const CROSS_OBJECT_CHECKS: TopologyCheck[] = [
  checkDefBodInPlocha,
  checkOsaInObvod,
  checkDanglingEnds,
];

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
export function runAllChecks(
  dtm: JvfDtm,
  modeOrOptions: ValidationMode | RunAllChecksOptions = 'auto'
): TopologyError[] {
  const options: RunAllChecksOptions =
    typeof modeOrOptions === 'string' ? { mode: modeOrOptions } : modeOrOptions;
  const mode = options.mode ?? 'auto';
  const version = options.version ?? dtm.verze;

  const resolved = resolveMode(dtm, mode);
  // DEL oblasti: oba režimy, všechny verze (i UDM a neznámé) — jen tabulka podle verze.
  const defBodPairs = defBodPlochaPairsForVersion(version);
  const delCheck: TopologyCheck = (d) => checkDelAreaContainsDefBodPlocha(d, defBodPairs);
  const crossChecks = resolved === 'complete' ? crossObjectChecksForVersion(version) : [];
  return runTopologyChecks(dtm, [...BASE_CHECKS, delCheck, ...crossChecks]);
}
