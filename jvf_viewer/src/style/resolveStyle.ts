/**
 * Vzhled prvku ve vieweru nezávislý na vykreslování: `ResolvedStyle`
 * (barvy, tloušťka, čárkování, značky) ze vzhledu dialektu nebo Katalogu
 * DTM ČR (`dialectStyle.ts` nad `resolveLook` z jvf-parser). Sdílí ho 2D
 * mapa (`map/`), 3D scéna (`viewer3d/`),
 * legenda a panely. Neimportuje OpenLayers ani three.js.
 */
import type { ObjektovyTyp, ZaznamObjektu } from 'jvf-parser';
import {
  KATALOG_DEFAULT_COLOR as DEFAULT_COLOR,
  KATALOG_FALLBACK_COLORS as FALLBACK_COLORS,
  resolveKatalogVariantLooks,
  resolveKatalogVariantValue,
  type KatalogLook,
} from 'jvf-parser';
import {
  isDialectStyled,
  resolveTypeLook,
  resolveTypeRepresentativeLook,
  resolveTypeVariantLooks,
  type DialectLook,
  type ViewerLook,
  type ViewerVariantLook,
} from './dialectStyle.js';
import type { ChangesetZapisType } from '../state/changesetToggle.js';

/**
 * Barvy pro vizualizaci changeset záznamů podle `ZapisObjektu`:
 *   'i' — nové (zeleně), 'u' — editované (oranžově), 'd' — mazané (červeně).
 * Záměrně syté, aby šly typy změn na první pohled odlišit. Barvy odpovídají
 * badge barvám I/U/D v Přehledu prvků (style.css). Kreslí se jako průsvitný
 * lem POD prvkem — prvek sám si ponechá styl Katalogu (jako v legendě).
 */
export const ZAPIS_HIGHLIGHT_COLORS: Record<
  ChangesetZapisType,
  { stroke: string; fill: string }
> = {
  i: { stroke: '#2da44e', fill: '#2da44e33' },
  u: { stroke: '#bf8700', fill: '#bf870033' },
  d: { stroke: '#e02020', fill: '#e0202033' },
};

/**
 * Strop velikosti bodové značky na obrazovce (delší strana, px). Do něj se
 * značka při přiblížení zvětšuje jako reálný objekt (1:500), nad ním už ne —
 * při velkém přiblížení by se značky překrývaly (2D i 3D, `threeScene.ts`).
 */
export const MAX_SYMBOL_PX = 20;

export interface ResolvedStyle {
  fillColor: string;
  strokeColor: string;
  strokeWidthPx: number;
  /** Dash pattern in mm (paper units), converted to px per zoom in style fn. */
  lineDashMm?: number[];
  /** SVG filename for point symbol, if available */
  pointSvg?: string;
  /** Natočení symbolu bodu ve stupních (proti směru hodinových ručiček, jako v CAD). */
  pointRotationDeg?: number;
  /** Značka vložená do linie (`*_l_*.svg`, Katalog) — mapa, legenda a náhledy. */
  lineSymbolSvg?: string;
  /** Příčky na plné čáře [tloušťka, rozestup] v mm papíru (plot). */
  lineTicksMm?: number[];
  /** Další čáry linie (ŽXML) — souběžné s osou (odsazení v mm papíru, kladně vlevo). */
  lineStrokes?: ResolvedLineStroke[];
  /** Osa linie se nekreslí, jen `lineStrokes` / `lineRepeat` (ŽXML, např. brzda). */
  lineNoAxis?: boolean;
  /** Značka opakovaná podél linie (ŽXML GraphicStroke): SVG a rozestupy v mm papíru. */
  lineRepeat?: { svg: string; intervalMm: number; startMm: number };
}

export interface ResolvedLineStroke {
  color: string;
  widthPx: number;
  dashMm?: number[];
  offsetMm: number;
  /** Konce spojit s osou kolmou úsečkou (izolovaná kolejnice). */
  endTicks: boolean;
}

/**
 * ResolvedStyle ze vzhledu Katalogu DTM ČR (`resolveKatalogLook` — podle typu
 * geometrie a hodnot atributů). Plocha bez výplně (ochranná pásma, záměry)
 * dostane jen průsvitný nádech barvy obrysu; linie a obrys bez barvy přebírá
 * barvu výplně; objekt bez barvy náhradní barvu obsahové části.
 */
function buildKatalogResolvedStyle(look: KatalogLook, obsahovaCast: string): ResolvedStyle {
  const fallback = FALLBACK_COLORS[obsahovaCast] ?? DEFAULT_COLOR;
  const stroke = look.color ?? look.fill ?? fallback;
  return {
    fillColor: look.fill ?? stroke + '1a',
    strokeColor: stroke,
    strokeWidthPx: look.widthMm != null ? mmToPx(look.widthMm) : 1.5,
    ...(look.dashMm ? { lineDashMm: look.dashMm } : {}),
    ...(look.lineSvg ? { lineSymbolSvg: look.lineSvg } : {}),
    ...(look.ticksMm ? { lineTicksMm: look.ticksMm } : {}),
    ...(look.svg ? { pointSvg: look.svg } : {}),
  };
}

/**
 * ResolvedStyle ze vzhledu dialektu (UDM, ŽXML). Plocha bez výplně (UDM)
 * dostane jen průsvitný nádech barvy objektu; symbol bodu je SVG v barvě
 * objektu / položky číselníku.
 */
function buildDialectResolvedStyle(look: DialectLook): ResolvedStyle {
  const app = look.appearance;
  const color = app.color ?? '#000000';
  return {
    fillColor: app.fill ?? color + '1a',
    strokeColor: color,
    strokeWidthPx: mmToPx(app.widthMm ?? 0.25),
    lineDashMm: app.dashMm,
    pointSvg: look.symbolPath,
    ...(app.ticksMm ? { lineTicksMm: app.ticksMm } : {}),
    ...(look.rotationDeg ? { pointRotationDeg: look.rotationDeg } : {}),
    ...(app.lines
      ? {
          lineStrokes: app.lines.map((l) => ({
            color: l.color ?? color,
            widthPx: mmToPx(l.widthMm ?? app.widthMm ?? 0.25),
            ...(l.dashMm ? { dashMm: l.dashMm } : {}),
            offsetMm: l.offsetMm ?? 0,
            endTicks: Boolean(l.endTicks),
          })),
        }
      : {}),
    ...(app.axis === false ? { lineNoAxis: true } : {}),
    ...(app.lineSymbol && look.lineSymbolPath
      ? { lineRepeat: { svg: look.lineSymbolPath, intervalMm: app.lineSymbol.intervalMm, startMm: app.lineSymbol.startMm } }
      : {}),
  };
}

/**
 * ResolvedStyle ze vzhledu, o jehož zdroji rozhodlo sdílené pořadí
 * (`resolveLook` z jvf-parser přes `dialectStyle.ts`), nebo `undefined`.
 */
function buildResolvedStyle(l: ViewerLook | undefined, ot: ObjektovyTyp): ResolvedStyle | undefined {
  if (!l) return undefined;
  return l.source === 'katalog' ? buildKatalogResolvedStyle(l.look, ot.obsahovaCast) : buildDialectResolvedStyle(l.dialect);
}

/**
 * Resolve style for an ObjektovyTyp (vzhled objektu a geometrie, bez
 * záznamu). Exported so threeScene.ts can use the same logic.
 */
export function resolveStyle(ot: ObjektovyTyp): ResolvedStyle {
  const style = buildResolvedStyle(resolveTypeLook(ot), ot);
  if (style) return style;
  const fallback = FALLBACK_COLORS[ot.obsahovaCast] ?? DEFAULT_COLOR;
  return { fillColor: fallback + '33', strokeColor: fallback, strokeWidthPx: 1.5 };
}

/**
 * Reprezentativní styl objektového typu pro base-only kontexty (legenda,
 * vrstvový panel). Když objekt nemá barvu v základu ani ve variantě
 * geometrie, ale nese ji některá varianta atributu (typicky trasy sítí),
 * vezme se z ní — aby swatch odpovídal tomu, jak se prvek reálně vykreslí.
 */
export function resolveRepresentativeStyle(ot: ObjektovyTyp): ResolvedStyle {
  return buildResolvedStyle(resolveTypeRepresentativeLook(ot), ot) ?? resolveStyle(ot);
}

/** Styl jedné hodnoty atributu (dlaždice legendy). */
export interface VariantStyle {
  /** Hodnota atributu z Katalogu („nástěnná konzola", „NN", …). */
  value: string;
  style: ResolvedStyle;
}

/**
 * Styly objektu podle hodnoty atributu — legenda ukáže dlaždici pro každou,
 * aby odpovídala mapě: Katalog DTM ČR, u dialektů (UDM, ŽXML) pravidla
 * stylů dialektu; u objektů JVF v souboru ŽXML navíc hodnoty z rozšíření
 * číselníků SŽ. Výčet a pořadí rozhoduje `listLookVariants` (jvf-parser).
 * Prázdné u objektů s jedním vzhledem.
 */
export function resolveVariantStyles(ot: ObjektovyTyp): VariantStyle[] {
  const looks = resolveTypeVariantLooks(ot);
  let byPart = variantStyleCache.get(looks);
  if (!byPart) variantStyleCache.set(looks, (byPart = new Map()));
  // Katalog bez barvy bere náhradní barvu obsahové části → klíč i podle ní.
  let styles = byPart.get(ot.obsahovaCast);
  if (!styles) {
    styles = looks.map((v) => ({ value: v.value, style: buildResolvedStyle(v.look, ot) ?? resolveStyle(ot) }));
    byPart.set(ot.obsahovaCast, styles);
  }
  return styles;
}
/** Varianty jsou statické (verze + kód) — styly k nim jednou na obsahovou část. */
const variantStyleCache = new WeakMap<ViewerVariantLook[], Map<string, VariantStyle[]>>();

/** Styl podle načtených dat a počty hodnot atributu, podle kterých se vzhled liší. */
export interface DataStyle {
  style: ResolvedStyle;
  /** Hodnoty atributu s vlastním vzhledem a jejich počet záznamů (sestupně). */
  variants: { value: string; count: number }[];
}

/**
 * Značka objektového typu podle načtených záznamů (panel vrstev, Přehled
 * prvků): u objektů, jejichž vzhled závisí na atributu (podpěrné zařízení,
 * trasy sítí, …), vzhled nejčastější hodnoty v datech — ne první varianty
 * Katalogu, kterou kreslí legenda bez dat. Jinak reprezentativní styl.
 */
export function resolveDataStyle(ot: ObjektovyTyp): DataStyle {
  // Záznamy se po načtení nemění — panel vrstev i Přehled prvků (překreslují
  // se často) sdílí jeden výpočet na objektový typ.
  let ds = dataStyleCache.get(ot);
  if (!ds) {
    ds = computeDataStyle(ot);
    dataStyleCache.set(ot, ds);
  }
  return ds;
}
const dataStyleCache = new WeakMap<ObjektovyTyp, DataStyle>();

function computeDataStyle(ot: ObjektovyTyp): DataStyle {
  // Jen objekty, které mají v Katalogu víc vzhledů (jako dlaždice legendy);
  // hodnoty podle Katalogu — u dialektů reprezentativní styl.
  if (ot.zaznamy.length > 0 && !isDialectStyled(ot) && resolveKatalogVariantLooks(ot).length > 0) {
    const counts = new Map<string, { count: number; first: ZaznamObjektu }>();
    for (const z of ot.zaznamy) {
      const value = resolveKatalogVariantValue(ot, z);
      if (value === undefined) continue;
      const entry = counts.get(value);
      if (entry) entry.count++;
      else counts.set(value, { count: 1, first: z });
    }
    if (counts.size > 0) {
      const sorted = [...counts.entries()].sort((a, b) => b[1].count - a[1].count);
      return {
        style: resolveStyleForZaznam(ot, sorted[0]![1].first),
        variants: sorted.map(([value, { count }]) => ({ value, count })),
      };
    }
  }
  return { style: resolveRepresentativeStyle(ot), variants: [] };
}

/**
 * Styl záznamu: styl dialektu, rozšíření číselníku dialektu, nebo vzhled
 * Katalogu podle typu geometrie objektu a hodnoty atributu (varianta pro bod
 * nese značku, pro plochu obrys a výplň) — pořadí rozhoduje `resolveLook`.
 */
export function resolveStyleForZaznam(
  ot: ObjektovyTyp,
  zaznam: ZaznamObjektu,
): ResolvedStyle {
  return buildResolvedStyle(resolveTypeLook(ot, zaznam), ot) ?? resolveStyle(ot);
}

/** Resolve pixel stroke width from katalog mm value (1mm ≈ 3.78px at 96dpi, scale for screen legibility) */
export function mmToPx(mm: number): number {
  return Math.max(1, mm * 3.78);
}
