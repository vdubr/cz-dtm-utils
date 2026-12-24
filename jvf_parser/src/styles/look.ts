/**
 * Kterým vzhledem se prvek kreslí — **jediné místo** s pořadím pravidel pro
 * viewer (2D, 3D, legenda, panel vrstev) i export do CAD:
 *
 * 1. **styl dialektu** (UDM: všechny objekty; ŽXML: objekty SŽ `999…`),
 * 2. **rozšíření číselníků dialektu** u objektů JVF (ŽXML: jen záznamy
 *    s hodnotou z rozšíření SŽ, např. kabelová rezerva),
 * 3. **Katalog DTM ČR** (ČÚZK) — vše ostatní.
 *
 * Výsledek nese zdroj vzhledu, ne hotový styl: viewer i CAD si z něj staví
 * vlastní cílový model (`ResolvedStyle` mapy, `Appearance` výkresu —
 * Katalog přes `katalogLookToAppearance`).
 */
import type { ObjektovyTyp, ZaznamObjektu } from 'jvf-dtm-types';
import {
  resolveKatalogLook,
  resolveKatalogRepresentativeLook,
  resolveKatalogVariantLooks,
  type KatalogLook,
} from '../katalog/resolve.js';
import { listStyleVariants } from './variants.js';
import {
  getExtensionTable,
  getObjectStyle,
  getStyleTable,
  resolveAppearance,
  resolveExtensionAppearance,
  resolveRepresentativeAppearance,
  usesDialectStyle,
} from './resolve.js';
import type { Appearance, ObjectStyle, StyleTable } from './types.js';

type CodeKey = Pick<ObjektovyTyp, 'codeBase' | 'codeSuffix'>;

/** Vzhled prvku s jeho zdrojem (dialekt, rozšíření číselníku, Katalog DTM ČR). */
export type ResolvedLook =
  | { source: 'dialect' | 'extension'; appearance: Appearance }
  | { source: 'katalog'; look: KatalogLook };

export interface LookOptions {
  /**
   * Vynucená tabulka stylů (CAD `options.styles`) — platí pro všechny typy
   * (typ, který v ní není, vzhled nemá), rozšíření číselníků se nezkouší.
   */
  styles?: StyleTable;
}

/** Tabulka stylů dialektu, kterou se typ kreslí, nebo `undefined` (Katalog / rozšíření). */
function dialectTable(version: string, ot: CodeKey, opts: LookOptions | undefined): StyleTable | undefined {
  if (opts?.styles) return opts.styles;
  return usesDialectStyle(version, ot) ? getStyleTable(version) : undefined;
}

/** Tabulka rozšíření číselníků, má-li ji typ (a nekreslí-li se dialektem), jinak `undefined`. */
function extensionTable(version: string, ot: CodeKey, opts: LookOptions | undefined): StyleTable | undefined {
  if (opts?.styles) return undefined;
  const ext = getExtensionTable(version);
  return ext && getObjectStyle(ext, ot) ? ext : undefined;
}

/**
 * Vzhled záznamu (bez záznamu = základní vzhled typu): dialekt → rozšíření
 * číselníku (jen se záznamem) → Katalog DTM ČR. `undefined`, když typ vzhled
 * nemá (není v Katalogu, ani ve vynucené tabulce `opts.styles`).
 */
export function resolveLook(
  version: string,
  ot: CodeKey,
  zaznam?: ZaznamObjektu,
  opts?: LookOptions,
): ResolvedLook | undefined {
  const styles = dialectTable(version, ot, opts);
  if (styles) {
    const appearance = resolveAppearance(styles, ot, zaznam);
    return appearance && { source: 'dialect', appearance };
  }
  const ext = zaznam && extensionTable(version, ot, opts);
  const appearance = ext && resolveExtensionAppearance(ext, ot, zaznam);
  if (appearance) return { source: 'extension', appearance };
  const look = resolveKatalogLook(ot, zaznam);
  return look && { source: 'katalog', look };
}

/**
 * Reprezentativní vzhled typu (legenda, panel vrstev, hladina v CAD):
 * dialekt → Katalog DTM ČR. Rozšíření číselníků se nezkouší — platí jen pro
 * některé záznamy, ne pro typ.
 */
export function resolveRepresentativeLook(
  version: string,
  ot: CodeKey,
  opts?: LookOptions,
): ResolvedLook | undefined {
  const styles = dialectTable(version, ot, opts);
  if (styles) {
    const appearance = resolveRepresentativeAppearance(styles, ot);
    return appearance && { source: 'dialect', appearance };
  }
  const look = resolveKatalogRepresentativeLook(ot);
  return look && { source: 'katalog', look };
}

/**
 * Zdroj vzhledu typu bez ohledu na záznam: `dialect` (všechny záznamy stylem
 * dialektu), jinak `katalog`. `hasExtension` = některé záznamy typu se mohou
 * kreslit rozšířením číselníku dialektu (jen u zdroje `katalog`).
 */
export function lookSourceOf(
  version: string,
  ot: CodeKey,
  opts?: LookOptions,
): { source: 'dialect' | 'katalog'; hasExtension: boolean } {
  if (dialectTable(version, ot, opts)) return { source: 'dialect', hasExtension: false };
  return { source: 'katalog', hasExtension: Boolean(extensionTable(version, ot, opts)) };
}

/** Popisek varianty se vzhledem pro hodnoty bez vlastního pravidla (legenda). */
export const OTHER_VALUES_LABEL = 'ostatní hodnoty';

/** Vzhled jedné hodnoty (nebo kombinace hodnot) číselníku — dlaždice legendy. */
export interface LookVariant {
  /** Popisek hodnoty („přepínatelná", „sdělovací · kabelová rezerva", „ostatní hodnoty"…). */
  value: string;
  /** Vzhled hodnoty; `undefined` jen u „ostatních hodnot" typu bez vzhledu Katalogu. */
  look: ResolvedLook | undefined;
}

/** Má vzhled vlastní kresbu (značku, souběžné čáry, značky podél linie)? */
function hasOwnDrawing(app: Appearance): boolean {
  return Boolean(app.symbol || app.lineSymbol || app.lines?.length || app.axis === false || app.ticksMm);
}

/**
 * Varianty stylu dialektu / rozšíření podle hodnot číselníků. U stylu
 * dialektu se slučují se základem a základ (ostatní hodnoty) je první, má-li
 * vlastní kresbu — jinak by legendu zaplnily obecné tečky a čáry.
 */
function styleLookVariants(
  style: ObjectStyle | undefined,
  version: string,
  source: 'dialect' | 'extension',
): LookVariant[] {
  if (!style) return [];
  const dialect = source === 'dialect';
  const out: LookVariant[] = listStyleVariants(style, version, dialect).map((v) => ({
    value: v.label ?? v.value,
    look: { source, appearance: v.app },
  }));
  if (out.length === 0) return [];
  return dialect && hasOwnDrawing(style.base)
    ? [{ value: OTHER_VALUES_LABEL, look: { source, appearance: style.base } }, ...out]
    : out;
}

/** Varianty jsou statické (styly, Katalog) — výpočet jednou na verzi a kód. */
const variantCache = new Map<string, LookVariant[]>();

/**
 * Vzhledy objektového typu podle hodnot číselníků — Legenda DTM ukáže
 * dlaždici pro každou, stejně jako mapa, ve stejném pořadí zdrojů jako
 * `resolveLook`:
 *
 * - typ kreslený dialektem → varianty stylu dialektu (nic z Katalogu),
 * - jinak varianty Katalogu DTM ČR a za nimi hodnoty z rozšíření číselníků
 *   dialektu (ŽXML); typ s jediným vzhledem Katalogu ho pak má jako
 *   „ostatní hodnoty" (reprezentativní vzhled).
 *
 * Prázdné = typ má jediný vzhled (legenda ukáže reprezentativní).
 */
export function listLookVariants(version: string, ot: CodeKey): LookVariant[] {
  const key = `${version}|${ot.codeBase}-${ot.codeSuffix}`;
  let variants = variantCache.get(key);
  if (!variants) {
    variants = computeLookVariants(version, ot);
    variantCache.set(key, variants);
  }
  return variants;
}

function computeLookVariants(version: string, ot: CodeKey): LookVariant[] {
  const src = lookSourceOf(version, ot);
  if (src.source === 'dialect') {
    return styleLookVariants(getObjectStyle(getStyleTable(version)!, ot), version, 'dialect');
  }
  const katalog: LookVariant[] = resolveKatalogVariantLooks(ot).map((v) => ({
    value: v.value,
    look: { source: 'katalog', look: v.look },
  }));
  const ext = src.hasExtension
    ? styleLookVariants(getObjectStyle(getExtensionTable(version)!, ot), version, 'extension')
    : [];
  if (ext.length === 0) return katalog;
  const base = katalog.length > 0 ? katalog : [{ value: OTHER_VALUES_LABEL, look: resolveRepresentativeLook(version, ot) }];
  return [...base, ...ext];
}
