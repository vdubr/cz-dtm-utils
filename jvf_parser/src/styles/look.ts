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
import { resolveKatalogLook, resolveKatalogRepresentativeLook, type KatalogLook } from '../katalog/resolve.js';
import {
  getExtensionTable,
  getObjectStyle,
  getStyleTable,
  resolveAppearance,
  resolveExtensionAppearance,
  resolveRepresentativeAppearance,
  usesDialectStyle,
} from './resolve.js';
import type { Appearance, StyleTable } from './types.js';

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
