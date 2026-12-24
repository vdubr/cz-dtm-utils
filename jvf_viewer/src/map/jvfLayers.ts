import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Feature, { type FeatureLike } from 'ol/Feature.js';
import OlPoint from 'ol/geom/Point.js';
import OlLineString from 'ol/geom/LineString.js';
import OlMultiLineString from 'ol/geom/MultiLineString.js';
import type OlGeometry from 'ol/geom/Geometry.js';
import OlPolygon from 'ol/geom/Polygon.js';
import Style from 'ol/style/Style.js';
import CircleStyle from 'ol/style/Circle.js';
import IconStyle from 'ol/style/Icon.js';
import Fill from 'ol/style/Fill.js';
import Stroke from 'ol/style/Stroke.js';
import { extend, createEmpty } from 'ol/extent.js';
import type { Extent } from 'ol/extent.js';
import type OlMap from 'ol/Map.js';
import type { ObjektovyTyp, Geometry, GmlPolygon } from 'jvf-parser';
import { endConnectors, offsetPolyline } from 'jvf-parser';
import {
  MAX_SYMBOL_PX,
  ZAPIS_HIGHLIGHT_COLORS,
  resolveStyleForZaznam,
  type ResolvedStyle,
} from '../style/resolveStyle.js';
import {
  isHighlightZapis,
  isChangesetZapis,
} from '../state/changesetToggle.js';
import { buildRecordTags, isRecordVisible, RECORD_TAGS_PROP, type RecordTags } from '../state/recordVisibility.js';
import { dtmIdOf, resolveZaznamId } from '../state/zaznamId.js';
import { getLineSymbol, loadLineSymbol } from './lineSymbolShapes.js';
import { drawLineSymbols } from './lineSymbolRenderer.js';
import { drawRepeatSymbols, getRepeatImage, loadRepeatImage } from './repeatSymbol.js';
import { resolveProjectKey } from '../state/projects.js';
import { SVG_BASE } from '../util/symbols.js';
import {
  MM_TO_MAP_METERS,
  SVG_PX_TO_METERS,
  adaptiveIconScale,
  dashMmToPx,
  flatCoordsToRing,
} from './styleMath.js';

// Barvy obsahových částí (náhradní barva objektů mimo Katalog)
export { KATALOG_FALLBACK_COLORS as LAYER_COLORS } from 'jvf-parser';
// Vzhled prvku nezávislý na vykreslování — style/resolveStyle.ts (R5, R3).
export {
  MAX_SYMBOL_PX,
  ZAPIS_HIGHLIGHT_COLORS,
  resolveStyle,
  resolveRepresentativeStyle,
  resolveVariantStyles,
  resolveDataStyle,
  resolveStyleForZaznam,
  type ResolvedStyle,
  type ResolvedLineStroke,
  type VariantStyle,
  type DataStyle,
} from '../style/resolveStyle.js';

function buildPolygonRings(poly: GmlPolygon): number[][][] {
  const dim = poly.srsDimension > 0 ? poly.srsDimension : 2;
  const rings: number[][][] = [flatCoordsToRing(poly.exterior, dim)];
  for (const interior of poly.interiors) {
    rings.push(flatCoordsToRing(interior, dim));
  }
  return rings;
}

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
function createStyleForGeom(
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
function createZapisHaloStyle(geomType: Geometry['type'], s: ResolvedStyle, color: string): Style {
  const halo = color + '80';
  if (geomType === 'Point') {
    return new Style({
      image: new CircleStyle({ radius: 9, fill: new Fill({ color: halo }) }),
    });
  }
  const width = (geomType === 'Polygon' ? Math.max(1, s.strokeWidthPx * 0.5) : s.strokeWidthPx) + 6;
  return new Style({ stroke: new Stroke({ color: halo, width }) });
}

export interface JvfVectorLayer {
  olLayer: VectorLayer;
  /** Lemy changeset záznamů (pod daty, neklikatelné). */
  haloLayer: VectorLayer;
  objektovyTyp: ObjektovyTyp;
  featureCount: number;
  /** Id projektu, ze kterého vrstva pochází (null bez provenience). */
  projectId: string | null;
}

/**
 * Kreslí se prvek JVF vrstvy? Tenká obálka nad `isRecordVisible`
 * (`state/recordVisibility.ts`) — filtr prvků a typy změn z karty „Změny".
 * Používá ji style funkce vrstev i přichytávání při měření
 * (map/measure.ts), aby se neměřilo ke skrytým prvkům.
 * Viditelnost celé vrstvy (panel vrstev) sem nepatří — tu nese vrstva.
 */
export function isJvfFeatureDisplayed(feature: FeatureLike): boolean {
  return isRecordVisible(feature.get(RECORD_TAGS_PROP) as RecordTags | undefined, { includeLayer: false });
}

/** Právě kreslené prvky JVF: viditelné vrstvy, jen prvky prošlé `isJvfFeatureDisplayed`. */
export function displayedJvfFeatures(layers: readonly JvfVectorLayer[]): Feature[] {
  return layers
    .filter((l) => l.olLayer.getVisible())
    .flatMap((l) => l.olLayer.getSource()?.getFeatures() ?? [])
    .filter(isJvfFeatureDisplayed);
}

export function buildJvfLayers(objekty: ObjektovyTyp[]): {
  layers: JvfVectorLayer[];
  extent: Extent;
} {
  const layers: JvfVectorLayer[] = [];
  const totalExtent = createEmpty();

  for (const ot of objekty) {
    const features: Feature[] = [];
    // Provenience: id projektu, ze kterého objektový typ pochází (`JvfVectorLayer.projectId`).
    const projectId = resolveProjectKey(ot);

    for (const zaznam of ot.zaznamy) {
      const sFeature = resolveStyleForZaznam(ot, zaznam);
      // Identifikace záznamu: DTM ID, nebo interní UUID pro záznamy bez ID
      // (nové prvky `ZapisObjektu='i'`) a s duplicitním ID — viz state/zaznamId.ts.
      const objectId = resolveZaznamId(zaznam, ot.zaznamy);
      // Holé DTM ID (bez prefixu projektu a rozlišení duplicit) — podle něj
      // hledá prvek panel chyb (`TopologyError.objectId`).
      const dtmId = dtmIdOf(zaznam);
      // Značky záznamu pro viditelnost (vrstva, typ změny, úroveň, projekt,
      // obsahová část, atributy) — jeden objekt sdílený všemi prvky záznamu.
      const tags = buildRecordTags(ot, zaznam);
      for (const geom of zaznam.geometrie) {
        let feature: Feature | null = null;

        switch (geom.type) {
          case 'Point': {
            const coords = geom.data.coordinates;
            const x = coords[0];
            const y = coords[1];
            if (x === undefined || y === undefined) break;
            feature = new Feature({
              geometry: new OlPoint([x, y]),
            });
            break;
          }
          case 'LineString': {
            const dim = geom.data.srsDimension > 0 ? geom.data.srsDimension : 2;
            const coords = flatCoordsToRing(geom.data.coordinates, dim);
            if (coords.length >= 2) {
              feature = new Feature({ geometry: new OlLineString(coords) });
            }
            break;
          }
          case 'Polygon': {
            const rings = buildPolygonRings(geom.data);
            if (rings[0] && rings[0].length >= 3) {
              feature = new Feature({ geometry: new OlPolygon(rings) });
            }
            break;
          }
          case 'MultiCurve': {
            for (const curve of geom.data.curves) {
              const dim = curve.srsDimension > 0 ? curve.srsDimension : 2;
              const coords = flatCoordsToRing(curve.coordinates, dim);
              if (coords.length >= 2) {
                const mcFeature = new Feature({
                  geometry: new OlLineString(coords),
                });
                mcFeature.set('jvfResolvedStyle', sFeature);
                mcFeature.set('jvfGeomType', 'LineString');
                mcFeature.set('jvfElementName', ot.elementName);
                mcFeature.set('jvfObjectId', objectId);
                mcFeature.set('jvfDtmId', dtmId);
                mcFeature.set('jvfZapisObjektu', zaznam.zapisObjektu);
                mcFeature.set(RECORD_TAGS_PROP, tags);
                features.push(mcFeature);
              }
            }
            break;
          }
        }

        if (feature) {
          feature.set('jvfResolvedStyle', sFeature);
          feature.set('jvfGeomType', geom.type);
          feature.set('jvfElementName', ot.elementName);
          feature.set('jvfObjectId', objectId);
          feature.set('jvfDtmId', dtmId);
          // Typ změny čte i vrstva lemů (a e2e); značky viditelnosti jedním objektem.
          feature.set('jvfZapisObjektu', zaznam.zapisObjektu);
          feature.set(RECORD_TAGS_PROP, tags);
          features.push(feature);
        }
      }
    }

    if (features.length === 0) continue;

    const source = new VectorSource({ features });
    const layerExtent = source.getExtent();
    if (layerExtent) extend(totalExtent, layerExtent);

    // Dynamická style function — dash závisí na resolution (zoom-dependent).
    // Feature si nese svůj ResolvedStyle v property; styl se buduje per frame.
    //
    // `updateWhileInteracting` + `updateWhileAnimating`: defaultně OL během
    // pan/zoom interakce použije rastrově roztažený canvas z posledního
    // renderu (rychlé, ale style fn se nepřepočítává — symboly skáčou na
    // novou velikost teprve po dokončení gesta). S těmito flagy se style
    // fn volá každý frame, takže škálování bodových symbolů a dash patternu
    // linií je plynulé i během zoomu. Trade-off: vyšší CPU zátěž při velkých
    // datasetech.
    const olLayer = new VectorLayer({
      source,
      updateWhileInteracting: true,
      updateWhileAnimating: true,
      style: (feature, resolution) => {
        const s = feature.get('jvfResolvedStyle') as ResolvedStyle | undefined;
        const geomType = feature.get('jvfGeomType') as Geometry['type'] | undefined;
        if (!s || !geomType) return undefined;
        // Filtr prvků a changeset přepínače — odfiltrované záznamy se nekreslí.
        if (!isJvfFeatureDisplayed(feature)) return undefined;
        // Changeset záznamy se kreslí ve vlastním stylu (jako v legendě);
        // typ změny ukazuje lem ve vrstvě `haloLayer` pod daty.
        return createStyleForGeom(geomType, s, resolution);
      },
    });

    // Lemy changeset záznamů (nové / editované / mazané): samostatná vrstva
    // nad stejným zdrojem, pod vrstvami dat — lemy leží pod všemi prvky
    // a nezachytávají klik (výběr prvku ji vyřazuje, viz `isJvfHaloLayer`).
    // Viditelnost i překreslení (`olLayer.changed()` po změně filtrů
    // a přepínačů) přebírá od vrstvy dat.
    const haloLayer = new VectorLayer({
      source,
      updateWhileInteracting: true,
      updateWhileAnimating: true,
      properties: { [HALO_LAYER_PROP]: true },
      style: (feature) => {
        const s = feature.get('jvfResolvedStyle') as ResolvedStyle | undefined;
        const geomType = feature.get('jvfGeomType') as Geometry['type'] | undefined;
        const zo = feature.get('jvfZapisObjektu') as string | undefined;
        if (!s || !geomType || !isChangesetZapis(zo) || !isHighlightZapis()) return undefined;
        if (!isJvfFeatureDisplayed(feature)) return undefined;
        return createZapisHaloStyle(geomType, s, ZAPIS_HIGHLIGHT_COLORS[zo].stroke);
      },
    });
    olLayer.on('change', () => haloLayer.changed());

    // Značky vložené do linií se kreslí z tvarů SVG — po načtení překreslit.
    const lineSymbolFiles = new Set<string>();
    for (const f of features) {
      const file = (f.get('jvfResolvedStyle') as ResolvedStyle | undefined)?.lineSymbolSvg;
      if (file) lineSymbolFiles.add(file);
    }
    if (lineSymbolFiles.size > 0) {
      void Promise.all([...lineSymbolFiles].map(loadLineSymbol)).then(() => olLayer.changed());
    }
    const repeatFiles = new Set<string>();
    for (const f of features) {
      const svg = (f.get('jvfResolvedStyle') as ResolvedStyle | undefined)?.lineRepeat?.svg;
      if (svg) repeatFiles.add(svg);
    }
    if (repeatFiles.size > 0) {
      void Promise.all([...repeatFiles].map(loadRepeatImage)).then(() => olLayer.changed());
    }
    olLayer.on('change:visible', () => haloLayer.setVisible(olLayer.getVisible()));

    olLayer.set('jvfNazev', ot.nazev);
    olLayer.set('jvfObsahova', ot.obsahovaCast);

    layers.push({ olLayer, haloLayer, objektovyTyp: ot, featureCount: features.length, projectId });
  }

  return { layers, extent: totalExtent };
}

/** Pořadí vrstev JVF v mapě: nad podkladem (0) a překryvy DTM / KN (1–8). */
export const JVF_LAYER_Z_INDEX = 10;
/** Lemy changeset záznamů — pod daty JVF, nad překryvy. */
const JVF_HALO_Z_INDEX = JVF_LAYER_Z_INDEX - 1;
const HALO_LAYER_PROP = 'jvfHalo';

/** Je vrstva lemů changeset záznamů? (Výběr prvku klikem ji přeskakuje.) */
export function isJvfHaloLayer(layer: { get(key: string): unknown }): boolean {
  return layer.get(HALO_LAYER_PROP) === true;
}

export function addJvfLayersToMap(map: OlMap, layers: JvfVectorLayer[]): void {
  for (const { olLayer, haloLayer } of layers) {
    haloLayer.setZIndex(JVF_HALO_Z_INDEX);
    map.addLayer(haloLayer);
    olLayer.setZIndex(JVF_LAYER_Z_INDEX);
    map.addLayer(olLayer);
  }
}

export function removeJvfLayersFromMap(map: OlMap, layers: JvfVectorLayer[]): void {
  for (const { olLayer, haloLayer } of layers) {
    map.removeLayer(haloLayer);
    map.removeLayer(olLayer);
  }
}

/**
 * Find the first OL Feature matching elementName + objectId across all JVF layers.
 * Returns null if not found.
 */
export function findFeature(
  layers: JvfVectorLayer[],
  elementName: string,
  objectId: string,
): Feature | null {
  // 1. přesná shoda klíče vieweru; 2. holé DTM ID (panel chyb zná jen to —
  // bez prefixu projektu a bez rozlišení duplicitních ID).
  for (const key of ['jvfObjectId', 'jvfDtmId'] as const) {
    for (const { olLayer } of layers) {
      const source = olLayer.getSource();
      if (!source) continue;
      const found = source.getFeatures().find(
        (f) => f.get('jvfElementName') === elementName && f.get(key) === objectId,
      );
      if (found) return found;
    }
  }
  return null;
}
