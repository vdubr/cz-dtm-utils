/**
 * Synchronizace stavu do zobrazení — **jediné místo**, které kvůli
 * zobrazení odebírá stavové moduly a propisuje je do 2D mapy, 3D scény
 * a přichytávání měření:
 *
 * - viditelnost vrstev (`state/layerVisibility.ts`) → `olLayer.setVisible`
 *   (lemy změn přebírají viditelnost od vrstvy dat), 3D scéna,
 * - filtr prvků (`state/featureFilter.ts`) a typy změn z karty „Změny"
 *   (`state/changesetToggle.ts`) → `olLayer.changed()` (stylová funkce
 *   a lemy se přepočítají), 3D scéna,
 * - po každé z těchto změn přichytávání měření (jen ke kresleným prvkům),
 * - po přepnutí 2D ↔ 3D (`onViewModeApplied`) zvýraznění vybraného prvku /
 *   nálezu ze `state/selection.ts` — s přiblížením.
 *
 * Jedna změna stavu = nejvýše jeden průchod 3D scénou a jedno
 * `olLayer.changed()` na vrstvu. Panely si nechávají jen odběry, kterými
 * překreslují samy sebe (seznam, čipy, odznak filtru, karta Změny).
 *
 * Inicializuje se jednou z `main.ts` (`initViewSync`).
 */
import type OlMap from 'ol/Map.js';
import { refreshMeasureSnap } from '../map/measure.js';
import type { JvfVectorLayer } from '../map/jvfLayers.js';
import { refreshThreeVisibility } from '../viewer3d/visibility3d.js';
import { subscribeChangesetToggle } from '../state/changesetToggle.js';
import { subscribeFeatureFilter } from '../state/featureFilter.js';
import { isLayerVisible, subscribeLayerVisibility } from '../state/layerVisibility.js';
import { resolveLayerKey } from '../state/projects.js';
import { getSelection } from '../state/selection.js';
import { onViewModeApplied } from '../state/viewMode.js';
import { highlightRef, initViewHighlight } from './highlight.js';

export interface ViewSyncOptions {
  /** 2D mapa (zvýraznění a přiblížení ve 2D). */
  olMap: OlMap;
  /** Aktuální 2D vrstvy JVF (přepočítává je `rebuildAll` v `app/projectsController.ts`). */
  getLayers: () => JvfVectorLayer[];
}

let initialized = false;

/** Přihlásí odběry stavu kvůli zobrazení. Volat jednou při startu (`main.ts`). */
export function initViewSync(opts: ViewSyncOptions): void {
  if (initialized) return;
  initialized = true;
  const { olMap, getLayers } = opts;
  initViewHighlight(olMap, getLayers);

  // Viditelnost vrstev (panel vrstev, oko u kategorie v Přehledu prvků) →
  // 2D vrstvy a 3D scéna. Klíč vrstvy je při více projektech kvalifikovaný
  // projektem, takže skrytí typu v jednom projektu neskryje ostatní.
  subscribeLayerVisibility(() => {
    const changed: string[] = [];
    for (const layer of getLayers()) {
      const key = resolveLayerKey(layer.objektovyTyp);
      const visible = isLayerVisible(key);
      if (layer.olLayer.getVisible() !== visible) {
        layer.olLayer.setVisible(visible);
        changed.push(key);
      }
    }
    // 3D jedním průchodem; změna jedné vrstvy jen její objekty.
    refreshThreeVisibility(changed.length === 1 ? { layerKey: changed[0] } : undefined);
    refreshMeasureSnap(); // přichytávat jen k viditelným vrstvám
  });

  // Filtr prvků a typy změn: viditelnost záznamů (`isRecordVisible`) ve
  // 2D stylové funkci i ve 3D.
  const refreshRecords = (): void => {
    for (const { olLayer } of getLayers()) olLayer.changed();
    refreshThreeVisibility();
    refreshMeasureSnap();
  };
  subscribeFeatureFilter(refreshRecords);
  subscribeChangesetToggle(refreshRecords);

  // Nové zobrazení připravené (3D scéna postavená / 2D mapa má velikost) →
  // výběr přenést i s přiblížením na vybraný prvek / nález.
  onViewModeApplied(() => {
    const selection = getSelection();
    if (selection) highlightRef(selection, { zoom: true });
  });
}
