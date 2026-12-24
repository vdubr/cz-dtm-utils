/**
 * Vzhled objektových typů ve vieweru — symbologie dialektů JVF DTM (UDM ČKZ,
 * ŽXML SŽ) a Katalog DTM ČR.
 *
 * **O vzhledu nerozhoduje viewer**, ale sdílené pořadí `resolveLook`
 * z jvf-parser (stejné volá export do CAD): styl dialektu → rozšíření
 * číselníku dialektu (ŽXML: jen záznamy objektů JVF s hodnotou z rozšíření
 * SŽ, např. kabelová rezerva) → Katalog DTM ČR. Viewer si k typu pamatuje
 * jen **verzi projektu** (`markDialectObjekty`, WeakMap nad `ObjektovyTyp`
 * — stejné instance tečou do 2D vrstev, 3D scény i panelů) a z výsledku
 * staví cesty k SVG dialektu (`public/symboly/<id dialektu>/`).
 */
import {
  DEFAULT_VERSION,
  dialectOf,
  getExtensionTable,
  getObjectStyle,
  getStyleTable,
  labelForAttribute,
  lookSourceOf,
  resolveLook,
  resolveRepresentativeLook,
  resolveRotationDeg,
  type Appearance,
  type KatalogLook,
  type ObjectStyle,
  type ObjektovyTyp,
  type ResolvedLook,
  type ZaznamObjektu,
} from 'jvf-parser';

/** Typ → verze projektu dialektu. Neoznačený typ = čisté JVF DTM. */
const versions = new WeakMap<ObjektovyTyp, string>();

/**
 * Označit objektové typy projektu dané verze — vzhled podle verze dialektu.
 * U čistého JVF DTM nic nedělá (neoznačený typ se kreslí Katalogem).
 */
export function markDialectObjekty(objekty: readonly ObjektovyTyp[], version: string): void {
  if (!dialectOf(version) || !getStyleTable(version)) return;
  for (const ot of objekty) versions.set(ot, version);
}

/** Verze, podle které se typ kreslí (neoznačený = čisté JVF DTM → Katalog). */
function versionOf(ot: ObjektovyTyp): string {
  return versions.get(ot) ?? DEFAULT_VERSION;
}

/** Kreslí se daný objektový typ (všechny záznamy) symbologií dialektu? */
export function isDialectStyled(ot: ObjektovyTyp): boolean {
  return lookSourceOf(versionOf(ot), ot).source === 'dialect';
}

export interface DialectLook {
  appearance: Appearance;
  /** Cesta k SVG symbolu (relativně k `public/symboly/`) v barvě vzhledu. */
  symbolPath: string | undefined;
  /** Natočení symbolu ve stupních (atribut `rotationAttr`), jinak `undefined`. */
  rotationDeg: number | undefined;
  /** Cesta k SVG značky opakované podél linie (`appearance.lineSymbol`). */
  lineSymbolPath: string | undefined;
}

/**
 * Vzhled typu / záznamu ve vieweru: styl dialektu nebo rozšíření číselníku
 * (s cestami k SVG dialektu), jinak vzhled Katalogu DTM ČR.
 */
export type ViewerLook =
  | { source: 'dialect' | 'extension'; dialect: DialectLook }
  | { source: 'katalog'; look: KatalogLook };

function svgPath(dir: string, symbol: string, color: string): string {
  return `${dir}/${symbol}_${color.replace('#', '').toLowerCase()}.svg`;
}

/** `symbolDir` = adresář předbarvených SVG v `public/symboly/` (= id dialektu). */
function look(symbolDir: string, app: Appearance, zaznam?: ZaznamObjektu): DialectLook {
  const color = app.color ?? '#000000';
  return {
    appearance: app,
    symbolPath: app.symbol ? svgPath(symbolDir, app.symbol, color) : undefined,
    rotationDeg: resolveRotationDeg(app, zaznam),
    lineSymbolPath: app.lineSymbol ? svgPath(symbolDir, app.lineSymbol.symbol, app.lineSymbol.color) : undefined,
  };
}

function toViewerLook(version: string, r: ResolvedLook | undefined, zaznam?: ZaznamObjektu): ViewerLook | undefined {
  if (!r) return undefined;
  if (r.source === 'katalog') return r;
  return { source: r.source, dialect: look(dialectOf(version)!.id, r.appearance, zaznam) };
}

/** Vzhled typu (bez záznamu) / záznamu, nebo `undefined` (typ vzhled nemá). */
export function resolveTypeLook(ot: ObjektovyTyp, zaznam?: ZaznamObjektu): ViewerLook | undefined {
  const version = versionOf(ot);
  return toViewerLook(version, resolveLook(version, ot, zaznam), zaznam);
}

/** Reprezentativní vzhled typu (legenda, panel vrstev). */
export function resolveTypeRepresentativeLook(ot: ObjektovyTyp): ViewerLook | undefined {
  const version = versionOf(ot);
  return toViewerLook(version, resolveRepresentativeLook(version, ot));
}

/** Popisek dlaždice se vzhledem pro hodnoty bez vlastního pravidla (legenda). */
export const OTHER_VALUES_LABEL = 'ostatní hodnoty';

/** Jedna hodnota (nebo kombinace hodnot) číselníku ve stylu dialektu. */
export interface StyleVariant {
  /** Atribut(y) — u složených pravidel spojené „ + ". */
  attr: string;
  /** Kód hodnoty — u složených pravidel spojené „ + ". */
  value: string;
  /** Český popisek z číselníku (u složených „ · "), chybí-li v číselníku, `undefined`. */
  label: string | undefined;
  /** Vzhled hodnoty — u stylu dialektu sloučený se základem, u rozšíření sám. */
  app: Appearance;
}

/**
 * Varianty stylu objektu podle hodnot číselníků (pravidla `rules` a složená
 * `cases`) — jediný výčet pro Legendu DTM i balík znaků (ui/symbolZip.ts).
 * Rozšíření číselníků (`mergeBase: false`) se se základem neslučuje — stejně
 * jako v mapě (`resolveExtensionAppearance`).
 */
export function listStyleVariants(style: ObjectStyle, version: string, mergeBase: boolean): StyleVariant[] {
  const merge = (app: Appearance): Appearance => (mergeBase ? { ...style.base, ...app } : app);
  const out: StyleVariant[] = [];
  for (const rule of style.rules ?? []) {
    for (const [value, app] of Object.entries(rule.values)) {
      out.push({ attr: rule.attr, value, label: labelForAttribute(rule.attr, value, version), app: merge(app) });
    }
  }
  for (const c of style.cases ?? []) {
    const when = Object.entries(c.when);
    out.push({
      attr: when.map(([attr]) => attr).join(' + '),
      value: when.map(([, value]) => value).join(' + '),
      label: when.map(([attr, value]) => labelForAttribute(attr, value, version) ?? value).join(' · '),
      app: merge(c.app),
    });
  }
  return out;
}

/** Vzhled jedné hodnoty (nebo kombinace hodnot) číselníku — dlaždice legendy. */
export interface DialectVariantLook {
  /** Popisek hodnoty („přepínatelná", „sdělovací · kabelová rezerva"…). */
  value: string;
  look: DialectLook;
}

/** Má vzhled vlastní kresbu (značku, souběžné čáry, značky podél linie)? */
function hasOwnDrawing(app: Appearance): boolean {
  return Boolean(app.symbol || app.lineSymbol || app.lines?.length || app.axis === false || app.ticksMm);
}

/** Varianty jsou statické (styly dialektu) — výpočet jednou na verzi a kód. */
const variantLookCache = new Map<string, DialectVariantLook[]>();

/**
 * Vzhledy objektového typu podle hodnot číselníků dle stylů dialektu —
 * Legenda DTM ukáže dlaždici pro každou, stejně jako mapa. Základní vzhled
 * jen s vlastní kresbou (značka, souběžné čáry), jinak by legendu zaplnily
 * obecné tečky a čáry.
 *
 * U objektů JVF v souboru dialektu jen hodnoty z rozšíření číselníků
 * (ostatní hodnoty kreslí Katalog DTM ČR). Prázdné = jediný vzhled.
 */
export function resolveDialectVariantLooks(ot: ObjektovyTyp): DialectVariantLook[] {
  const version = versions.get(ot);
  if (!version) return [];
  const src = lookSourceOf(version, ot);
  if (src.source !== 'dialect' && !src.hasExtension) return [];
  const extension = src.source !== 'dialect';
  const key = `${version}|${extension ? 'ext' : 'style'}|${ot.codeBase}-${ot.codeSuffix}`;
  let looks = variantLookCache.get(key);
  if (!looks) {
    const styles = extension ? getExtensionTable(version) : getStyleTable(version);
    looks = computeVariantLooks(version, styles && getObjectStyle(styles, ot), extension);
    variantLookCache.set(key, looks);
  }
  return looks;
}

function computeVariantLooks(version: string, style: ObjectStyle | undefined, extension: boolean): DialectVariantLook[] {
  if (!style) return [];
  const symbolDir = dialectOf(version)!.id;
  const out = listStyleVariants(style, version, !extension).map((v) => ({
    value: v.label ?? v.value,
    look: look(symbolDir, v.app),
  }));
  if (out.length === 0) return [];
  // Základ (ostatní hodnoty) první, má-li vlastní kresbu.
  const base = !extension && hasOwnDrawing(style.base) ? look(symbolDir, style.base) : undefined;
  return base ? [{ value: OTHER_VALUES_LABEL, look: base }, ...out] : out;
}
