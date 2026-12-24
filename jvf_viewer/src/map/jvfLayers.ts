import VectorLayer from 'ol/layer/Vector.js';
import VectorSource from 'ol/source/Vector.js';
import Feature, { type FeatureLike } from 'ol/Feature.js';
import OlPoint from 'ol/geom/Point.js';
import OlLineString from 'ol/geom/LineString.js';
import OlPolygon from 'ol/geom/Polygon.js';
import { extend, createEmpty } from 'ol/extent.js';
import type { Extent } from 'ol/extent.js';
import type OlMap from 'ol/Map.js';
import type { ObjektovyTyp, Geometry, GmlPolygon } from 'jvf-parser';
import {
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
import { loadLineSymbol } from './lineSymbolShapes.js';
import { loadRepeatImage } from './repeatSymbol.js';
import { resolveProjectKey } from '../state/projects.js';
import { flatCoordsToRing } from './styleMath.js';
import { createStyleForGeom, createZapisHaloStyle } from './olStyles.js';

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
// Stavba stylů OpenLayers — map/olStyles.ts (R3).
export { tickWidthPx } from './olStyles.js';

function buildPolygonRings(poly: GmlPolygon): number[][][] {
  const dim = poly.srsDimension > 0 ? poly.srsDimension : 2;
  const rings: number[][][] = [flatCoordsToRing(poly.exterior, dim)];
  for (const interior of poly.interiors) {
    rings.push(flatCoordsToRing(interior, dim));
  }
  return rings;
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
