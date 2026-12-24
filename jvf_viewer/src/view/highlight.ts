/**
 * Zvýraznění a přiblížení v **aktivním** zobrazení (2D mapa / 3D scéna).
 *
 * Jediné místo, které se podle `state/viewMode` rozhoduje, jestli zvýraznit
 * prvek v mapě, nebo ve scéně — panely, klik do mapy i výběrová karta volají
 * jen `highlightRef` / `clearAllHighlights` / `restoreSelectionHighlight` /
 * `zoomToExtentInView`.
 * V každém okamžiku má zvýraznění jen aktivní zobrazení: přepnutí 2D → 3D
 * zvýraznění v mapě maže, 3D scéna při návratu do 2D zaniká.
 */
import type OlMap from 'ol/Map.js';
import type { Extent } from 'ol/extent.js';
import { findFeature, type JvfVectorLayer } from '../map/jvfLayers.js';
import { clearHighlight, highlightFeature, zoomToFeature } from '../map/highlight.js';
import {
  clearThreeHighlight,
  highlightThreeFeature,
  zoomToThreeExtent,
  zoomToThreeFeature,
} from '../viewer3d/highlight3d.js';
import { getIs3dActive } from '../state/viewMode.js';
import { getSelection } from '../state/selection.js';
import type { FeatureRef } from '../state/zaznamId.js';

let olMap: OlMap | null = null;
let getLayers: () => JvfVectorLayer[] = () => [];

/** Mapa a aktuální 2D vrstvy (volá `initViewSync` z `main.ts`). */
export function initViewHighlight(map: OlMap, layers: () => JvfVectorLayer[]): void {
  olMap = map;
  getLayers = layers;
}

/**
 * Zvýrazní prvek v aktivním zobrazení, s `zoom` na něj i přiblíží.
 *
 * Vrací `false`, když prvek ve 2D mapě není (nic se nezmění — předchozí
 * zvýraznění zůstane); ve 3D scéna zvýraznění vždy nejdřív zruší, i když
 * prvek nenajde (vrací `true`).
 */
export function highlightRef(ref: FeatureRef, opts: { zoom: boolean }): boolean {
  if (getIs3dActive()) {
    highlightThreeFeature(ref.elementName, ref.objectId);
    if (opts.zoom) zoomToThreeFeature(ref.elementName, ref.objectId);
    return true;
  }
  if (!olMap) return false;
  const feature = findFeature(getLayers(), ref.elementName, ref.objectId);
  if (!feature) return false;
  highlightFeature(feature);
  if (opts.zoom) zoomToFeature(olMap, feature);
  return true;
}

/** Zruší zvýraznění v obou zobrazeních. */
export function clearAllHighlights(): void {
  clearHighlight();
  clearThreeHighlight();
}

/**
 * Vrátí zvýraznění na aktuální výběr (`state/selection.ts` — prvek
 * z Přehledu prvků i nález z panelu kontroly) **bez zoomu**; nic vybráno
 * nebo prvek v mapě chybí → zvýraznění zruší. Pro konec dočasného
 * zvýraznění, např. náhledu řádku výběrové karty „Prvky v tomto místě".
 */
export function restoreSelectionHighlight(): void {
  const selection = getSelection();
  if (!selection || !highlightRef(selection, { zoom: false })) clearAllHighlights();
}

/**
 * Přiblíží aktivní zobrazení na rozsah v S-JTSK (`[minX, minY, maxX, maxY]`).
 * Ve 2D s okrajem 40 px a animací; `maxZoom` omezuje přiblížení mapy.
 * Běžící animace pohledu (např. úvodní přiblížení na data) se zruší, aby
 * přiblížení, o které uživatel požádal, nepřebila.
 */
export function zoomToExtentInView(extent: Extent, opts: { maxZoom: number }): void {
  if (getIs3dActive()) {
    zoomToThreeExtent(extent[0]!, extent[1]!, extent[2]!, extent[3]!);
    return;
  }
  const view = olMap?.getView();
  view?.cancelAnimations();
  view?.fit(extent, { padding: [40, 40, 40, 40], maxZoom: opts.maxZoom, duration: 600 });
}
