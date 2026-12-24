/**
 * Vzhled objektových typů ve vieweru — symbologie dialektů JVF DTM (UDM ČKZ,
 * ŽXML SŽ) a Katalog DTM ČR.
 *
 * **O vzhledu nerozhoduje viewer**, ale sdílené pořadí `resolveLook`
 * z jvf-parser (stejné volá export do CAD): styl dialektu → rozšíření
 * číselníku dialektu (ŽXML: jen záznamy objektů JVF s hodnotou z rozšíření
 * SŽ, např. kabelová rezerva) → Katalog DTM ČR; varianty legendy
 * `listLookVariants`. Viewer si k typu pamatuje jen **verzi projektu**
 * (`markDialectObjekty`, WeakMap nad `ObjektovyTyp` — stejné instance tečou
 * do 2D vrstev, 3D scény i panelů) a z výsledku staví cesty k SVG dialektu
 * (`public/symboly/<id dialektu>/`).
 */
import {
  DEFAULT_VERSION,
  dialectOf,
  getStyleTable,
  listLookVariants,
  lookSourceOf,
  resolveLook,
  resolveRepresentativeLook,
  resolveRotationDeg,
  type Appearance,
  type KatalogLook,
  type LookVariant,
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

/** Vzhled jedné hodnoty (nebo kombinace hodnot) číselníku — dlaždice legendy. */
export interface ViewerVariantLook {
  /** Popisek hodnoty („přepínatelná", „sdělovací · kabelová rezerva", „ostatní hodnoty"…). */
  value: string;
  /** `undefined` jen u „ostatních hodnot" typu bez vzhledu Katalogu. */
  look: ViewerLook | undefined;
}

/** Varianty z parseru jsou v mezipaměti (verze + kód) — jejich převod taky. */
const variantLookCache = new WeakMap<LookVariant[], ViewerVariantLook[]>();

/**
 * Vzhledy objektového typu podle hodnot číselníků (Legenda DTM) — výčet
 * i pořadí `listLookVariants` z jvf-parser. Prázdné = jediný vzhled.
 */
export function resolveTypeVariantLooks(ot: ObjektovyTyp): ViewerVariantLook[] {
  const version = versionOf(ot);
  const variants = listLookVariants(version, ot);
  let looks = variantLookCache.get(variants);
  if (!looks) {
    looks = variants.map((v) => ({ value: v.value, look: toViewerLook(version, v.look) }));
    variantLookCache.set(variants, looks);
  }
  return looks;
}
