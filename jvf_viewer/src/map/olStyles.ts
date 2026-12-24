/**
 * Stavba stylů OpenLayers z `ResolvedStyle` (`style/resolveStyle.ts`):
 * bodové značky a tečky, čárkování podle měřítka, příčky, značky vložené
 * do linie, souběžné čáry a opakované značky (ŽXML), lemy změnových vět.
 * Používá je style funkce vrstev v `jvfLayers.ts`.
 */
import type { FeatureLike } from 'ol/Feature.js';
import OlLineString from 'ol/geom/LineString.js';
import OlMultiLineString from 'ol/geom/MultiLineString.js';
import type OlGeometry from 'ol/geom/Geometry.js';
import Style from 'ol/style/Style.js';
import CircleStyle from 'ol/style/Circle.js';
import IconStyle from 'ol/style/Icon.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import type { Geometry } from 'jvf-parser';
import { endConnectors, offsetPolyline } from 'jvf-parser';
import { MAX_SYMBOL_PX, type ResolvedStyle } from '../style/resolveStyle.js';
import { getLineSymbol } from './lineSymbolShapes.js';
import { drawLineSymbols } from './lineSymbolRenderer.js';
import { drawRepeatSymbols, getRepeatImage } from './repeatSymbol.js';
import { SVG_BASE } from '../util/symbols.js';
import {
  MM_TO_MAP_METERS,
  SVG_PX_TO_METERS,
  adaptiveIconScale,
  dashMmToPx,
} from './styleMath.js';

/** Příčka je oproti linii širší tah (jako ČÚZK: ~2,5× tloušťka čáry, nejméně 3 px). */
export function tickWidthPx(lineWidthPx: number): number {
  return Math.max(3, lineWidthPx * 2.5);
}
/** Hustší příčky nekreslit (px mezi příčkami) — při oddálení by splynuly s čarou. */
const MIN_TICK_GAP_PX = 6;

/** Příčky na plné čáře (plot): širší čárkovaný tah přes linii, nebo `null`. */
function createTickStyle(s: ResolvedStyle, resolution: number): Style | null {
  if (!s.lineTicksMm) return null;
  // Příčka je tenká (1 px), ne krátký úsek čáry (min. 2 px u čárkování).
  const px = s.lineTicksMm.map((mm, i) => (i % 2 === 0 ? 1 : (mm * MM_TO_MAP_METERS) / resolution));
  if (Math.min(...px.filter((_, i) => i % 2 === 1)) < MIN_TICK_GAP_PX) return null;
  // Příčka na začátku linie by splynula s koncem — posun o půl rozestupu.
  const offset = -(px[1] ?? 0) / 2;
  return new Style({
    stroke: new Stroke({
      color: s.strokeColor,
      width: tickWidthPx(s.strokeWidthPx),
      lineDash: px,
      lineDashOffset: offset,
      lineCap: 'butt',
    }),
  });
}

/** Nejmenší mezera čárkování (mm papíru), do které se značka kreslí; menší = tečkování. */
const LINE_SYMBOL_MIN_GAP_MM = 4;
/** Rozestup značek na linii bez čárkování (zábradlí, lanové dráhy), mm papíru. */
const LINE_SYMBOL_INTERVAL_MM = 20;
/**
 * Užší značku nekreslit (px obrazovky) — při oddálení by byla nečitelná;
 * mezery čárkování zůstanou prázdné (jako mapa ČÚZK v menším měřítku).
 */
const LINE_SYMBOL_MIN_WIDTH_PX = 12;

/**
 * Styl značek vložených do linie (vlastní renderer — map/lineSymbolRenderer):
 * do mezer čárkování, nebo v pravidelném rozestupu. `null`, dokud se SVG
 * značky nenačte (vrstvu pak překreslí `buildJvfLayers`).
 */
function createLineSymbolStyle(s: ResolvedStyle, resolution: number): Style | null {
  const shape = s.lineSymbolSvg ? getLineSymbol(s.lineSymbolSvg) : undefined;
  if (!shape) return null;
  const toPx = (mm: number): number => (mm * MM_TO_MAP_METERS) / resolution;
  // Nativní velikost značky (1 SVG jednotka = 0,01 mm papíru, jako body).
  const widthPx = (shape.viewBox[2] * SVG_PX_TO_METERS) / resolution;
  const maxGapMm = s.lineDashMm ? Math.max(...s.lineDashMm.filter((_, i) => i % 2 === 1)) : 0;
  const dashPx = s.lineDashMm && maxGapMm >= LINE_SYMBOL_MIN_GAP_MM ? dashMmToPx(s.lineDashMm, resolution) : undefined;
  return new Style({
    renderer: (coords, state) => {
      const pr = state.pixelRatio;
      drawLineSymbols(state.context, coords as number[][], {
        shape,
        linePx: s.strokeWidthPx * pr,
        ...(dashPx ? { dashPx: dashPx.map((v) => v * pr) } : {}),
        intervalPx: toPx(LINE_SYMBOL_INTERVAL_MM) * pr,
        widthPx: widthPx * pr,
        minWidthPx: LINE_SYMBOL_MIN_WIDTH_PX * pr,
      });
    },
  });
}

/**
 * Odvozené geometrie linie (souběžné čáry) — geometrie prvku se nemění,
 * počítají se jednou na prvek a odsazení.
 */
const derivedGeometry = new WeakMap<FeatureLike, Map<string, OlGeometry>>();

function derived(feature: FeatureLike, key: string, build: (coords: number[][]) => OlGeometry): OlGeometry | undefined {
  let cache = derivedGeometry.get(feature);
  if (!cache) {
    cache = new Map();
    derivedGeometry.set(feature, cache);
  }
  let g = cache.get(key);
  if (!g) {
    const geom = feature.getGeometry();
    if (!(geom instanceof OlLineString)) return undefined;
    g = build(geom.getCoordinates());
    cache.set(key, g);
  }
  return g;
}

/** Další čáry linie (ŽXML): souběžné s osou v odsazení (mm papíru → m), s případnými spojkami na koncích. */
function createLineStrokeStyles(s: ResolvedStyle, resolution: number): Style[] {
  return (s.lineStrokes ?? []).map((ls) => {
    const d = ls.offsetMm * MM_TO_MAP_METERS;
    return new Style({
      geometry: (f) =>
        derived(f, `${d}${ls.endTicks ? 't' : ''}`, (coords) => {
          const off = offsetPolyline(coords, d);
          return ls.endTicks ? new OlMultiLineString([off, ...endConnectors(coords, off)]) : new OlLineString(off);
        }),
      stroke: new Stroke({
        color: ls.color,
        width: ls.widthPx,
        ...(ls.dashMm ? { lineDash: dashMmToPx(ls.dashMm, resolution) } : {}),
        lineCap: 'butt',
      }),
    });
  });
}

/** Značka opakovaná podél linie (ŽXML GraphicStroke), nebo `null`, dokud se SVG nenačte. */
function createRepeatStyle(s: ResolvedStyle, resolution: number): Style | null {
  const r = s.lineRepeat;
  const image = r ? getRepeatImage(r.svg) : undefined;
  if (!r || !image) return null;
  const toPx = (mm: number): number => (mm * MM_TO_MAP_METERS) / resolution;
  return new Style({
    renderer: (coords, state) => {
      const pr = state.pixelRatio;
      drawRepeatSymbols(state.context, coords as number[][], {
        image,
        pxPerUnit: (SVG_PX_TO_METERS / resolution) * pr,
        intervalPx: toPx(r.intervalMm) * pr,
        startPx: toPx(r.startMm) * pr,
      });
    },
  });
}

/**
 * Build OL Style for a given geometry type from a ResolvedStyle. When the
 * style carries a dash pattern, it must be resolved per frame using the
 * current map resolution (hence `resolution` param).
 */
export function createStyleForGeom(
  geomType: Geometry['type'],
  s: ResolvedStyle,
  resolution: number,
): Style | Style[] {
  const dashPx = s.lineDashMm ? dashMmToPx(s.lineDashMm, resolution) : undefined;
  switch (geomType) {
    case 'Point': {
      // Při velkém oddálení nahradíme SVG ikonu malou barevnou tečkou —
      // jinak se symboly překrývají a mapa je nepřehledná.
      const iconScale = s.pointSvg ? adaptiveIconScale(resolution) : null;
      if (s.pointSvg && iconScale !== null) {
        const icon = new IconStyle({
          src: SVG_BASE + s.pointSvg,
          scale: iconScale,
          // OL otáčí po směru hodinových ručiček, natočení v DTM je proti.
          ...(s.pointRotationDeg ? { rotation: (-s.pointRotationDeg * Math.PI) / 180 } : {}),
        });
        // Strop `MAX_SYMBOL_PX` — rozměr SVG je známý až po načtení obrázku
        // (sdílená cache OL podle `src`); OL po načtení vrstvu překreslí.
        const size = icon.getSize();
        if (size && size[0] > 0 && size[1] > 0) {
          icon.setScale(Math.min(iconScale, MAX_SYMBOL_PX / Math.max(size[0], size[1])));
        }
        return new Style({ image: icon });
      }
      // Tečka — buď fallback (žádné SVG), nebo příliš oddálené.
      const dotRadius = s.pointSvg ? 2 : 4;
      return new Style({
        image: new CircleStyle({
          radius: dotRadius,
          fill: new Fill({ color: s.strokeColor }),
          stroke: new Stroke({ color: s.strokeColor, width: 1 }),
        }),
      });
    }
    case 'LineString':
    case 'MultiCurve': {
      const line = new Style({
        stroke: new Stroke({
          color: s.strokeColor,
          width: s.strokeWidthPx,
          lineDash: dashPx,
        }),
      });
      // Značka vložená do linie (blesk vedení, třída silnice, …) nad čarou,
      // příčky plotu přes čáru.
      const extra = s.lineSymbolSvg ? createLineSymbolStyle(s, resolution) : createTickStyle(s, resolution);
      // ŽXML: souběžné čáry, značka opakovaná podél linie, linie bez osy.
      if (!s.lineStrokes && !s.lineRepeat && !s.lineNoAxis) return extra ? [line, extra] : line;
      const repeat = createRepeatStyle(s, resolution);
      return [
        ...(s.lineNoAxis ? [] : [line]),
        ...(extra ? [extra] : []),
        ...createLineStrokeStyles(s, resolution),
        ...(repeat ? [repeat] : []),
      ];
    }
    case 'Polygon':
      return new Style({
        fill: new Fill({ color: s.fillColor }),
        stroke: new Stroke({
          color: s.strokeColor,
          width: Math.max(1, s.strokeWidthPx * 0.5),
          lineDash: dashPx,
        }),
      });
    default:
      return new Style({
        stroke: new Stroke({
          color: s.strokeColor,
          width: s.strokeWidthPx,
          lineDash: dashPx,
        }),
      });
  }
}

/**
 * Lem changeset záznamu (pod prvkem): u linií a obrysů ploch široká
 * průsvitná čára, u bodů průsvitný kruh pod symbolem. Barva = typ změny.
 */
export function createZapisHaloStyle(geomType: Geometry['type'], s: ResolvedStyle, color: string): Style {
  const halo = color + '80';
  if (geomType === 'Point') {
    return new Style({
      image: new CircleStyle({ radius: 9, fill: new Fill({ color: halo }) }),
    });
  }
  const width = (geomType === 'Polygon' ? Math.max(1, s.strokeWidthPx * 0.5) : s.strokeWidthPx) + 6;
  return new Style({ stroke: new Stroke({ color: halo, width }) });
}
