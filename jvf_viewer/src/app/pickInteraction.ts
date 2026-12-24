/**
 * Prvky pod kurzorem ve 2D i 3D: najetí (kurzor „ruka" a stavový řádek)
 * a klik (výběr prvku, nebo karta „Prvky v tomto místě" při více prvcích).
 * Hit-test je společný pro kurzor, stavový řádek i klik — co se vypíše a na
 * co kurzor ukazuje ruku, to jde kliknutím vybrat. Mapu a otevření Přehledu
 * prvků dostává při nastavení (`setupPickInteraction`).
 */
import type OlMap from 'ol/Map.js';
import type { Pixel } from 'ol/pixel.js';
import { track } from '../analytics.js';
import { isJvfHaloLayer } from '../map/jvfLayers.js';
import { isMeasureActive } from '../map/measure.js';
import { isParcelQueryActive } from '../map/parcelQuery.js';
import { installQuickClick, isQuickClick } from '../viewer3d/quickClick.js';
import { pickFeaturesFromClient } from '../viewer3d/picking3d.js';
import { highlightRef, restoreSelectionHighlight } from '../view/highlight.js';
import { getIs3dActive, onViewModeChange } from '../state/viewMode.js';
import { dtmIdOf, featureRefKey, findZaznamByRef, type FeatureRef } from '../state/zaznamId.js';
import { selectFeatureInPanel } from '../ui/featuresPanel.js';
import { setupHoverStatus, showHoverFeatures } from '../ui/hoverStatus.js';
import { openPickCard, closePickCard, type PickCardItem } from '../ui/pickCard.js';
import { getCurrentObjekty } from './projectsController.js';

type PickedRef = FeatureRef;
export const PICK_LIMIT = 50;

export interface PickInteractionDeps {
  olMap: OlMap;
  /** Otevře Přehled prvků, je-li zavřený (klik na prvek ho otevře). */
  ensureFeaturesPanelOpen: () => void;
}

/** Zapojí najetí a klik na prvky ve 2D mapě a 3D scéně (volá `main.ts` jednou). */
export function setupPickInteraction({ olMap, ensureFeaturesPanelOpen }: PickInteractionDeps): void {
  /** Český název typu objektu (z načtených dat), jinak elementName. */
  function typeNameOf(elementName: string): string {
    return getCurrentObjekty().find((ot) => ot.elementName === elementName)?.nazev || elementName;
  }

  // 2D: všechny klikatelné prvky (s jvfElementName + jvfObjectId) pod pixelem,
  // od nejvrchnějšího, bez duplicit (plocha má Polygon i MultiCurve feature).
  function findFeaturesAt(pixel: Pixel): PickedRef[] {
    const out: PickedRef[] = [];
    const seen = new Set<string>();
    olMap.forEachFeatureAtPixel(
      pixel,
      (feat) => {
        const elementName = feat.get('jvfElementName');
        const objectId = feat.get('jvfObjectId');
        if (typeof elementName === 'string' && typeof objectId === 'string' && objectId) {
          const key = featureRefKey(elementName, objectId);
          if (!seen.has(key)) {
            seen.add(key);
            out.push({ elementName, objectId });
          }
        }
        return out.length >= PICK_LIMIT; // true = konec iterace
      },
      // Lemy changeset záznamů nejsou klikatelné (jinak by lem sousedního
      // prvku přebil klik na malý prvek při oddálení).
      { hitTolerance: 4, layerFilter: (layer) => !isJvfHaloLayer(layer) },
    );
    return out;
  }

  /** Položky výběrové karty: název typu, DTM ID a popis záznamu. */
  function toPickItems(refs: readonly PickedRef[]): PickCardItem[] {
    return refs.map(({ elementName, objectId }) => {
      const found = findZaznamByRef(getCurrentObjekty(), elementName, objectId);
      // Bez nalezeného záznamu aspoň typ (první se shodným elementName) pro název.
      const ot = found?.ot ?? getCurrentObjekty().find((o) => o.elementName === elementName);
      const zaznam = found?.zaznam;
      return {
        elementName,
        objectId,
        typeName: ot?.nazev || elementName,
        idLabel: (zaznam && dtmIdOf(zaznam)) ?? 'bez ID',
        popis: zaznam?.commonAttributes?.popisObjektu ?? '',
        ot,
      };
    });
  }

  /** Výběr prvku z mapy (přímý klik i řádek karty): panel, zvýraznění, řádek. */
  function selectPickedFeature(view: '2d' | '3d', { elementName, objectId }: PickedRef): void {
    // Jen typ objektu z katalogu — ne ID ani atributy prvku.
    track('map_feature_click', { view, type: elementName });
    ensureFeaturesPanelOpen(); // otevřít panel, pokud byl zavřený (R2/R3)
    // Highlight v mapě (bez zoomu — uživatel už klikl, neztrácet kontext).
    // Klik přichází jen z aktivního zobrazení (`view`), view/highlight se
    // řídí state/viewMode — totéž.
    highlightRef({ elementName, objectId }, { zoom: false });
    selectFeatureInPanel(elementName, objectId);
  }

  /** Klik do mapy: jeden prvek → rovnou vybrat; víc → výběrová karta. */
  function handleMapPick(view: '2d' | '3d', refs: PickedRef[], at: { clientX: number; clientY: number }): void {
    if (refs.length === 0) return;
    if (refs.length === 1) {
      selectPickedFeature(view, refs[0]!);
      return;
    }
    openPickCard(toPickItems(refs), at, {
      onPreview: (item) => {
        // Konec náhledu → zpět na vybraný prvek nebo nález kontroly.
        if (!item) {
          restoreSelectionHighlight();
          return;
        }
        highlightRef(item, { zoom: false });
      },
      onSelect: (item) => selectPickedFeature(view, item),
    });
  }

  // Stavový řádek dole: výpis všech prvků pod kurzorem (ui/hoverStatus.ts).
  setupHoverStatus(typeNameOf);

  // 2D hover: nad klikatelným prvkem kurzor „ruka" (třída `feature-hover` na
  // cíli mapy, CSS v app-m3.css) a výpis do stavového řádku. Nástroje (měření,
  // parcela) mají přednost — jejich křížek je v CSS až za tímto pravidlem.
  const mapTargetEl = olMap.getTargetElement();
  let hoverPixel: Pixel | null = null;
  let hoverRaf: number | null = null;
  function setFeatureHover(refs: readonly PickedRef[]): void {
    mapTargetEl?.classList.toggle('feature-hover', refs.length > 0);
    showHoverFeatures(refs);
  }
  olMap.on('pointermove', (evt) => {
    if (evt.dragging || isMeasureActive() || isParcelQueryActive()) {
      hoverPixel = null;
      setFeatureHover([]);
      return;
    }
    hoverPixel = evt.pixel;
    if (hoverRaf !== null) return; // hit-test nejvýš jednou za snímek
    hoverRaf = requestAnimationFrame(() => {
      hoverRaf = null;
      if (hoverPixel) setFeatureHover(findFeaturesAt(hoverPixel));
    });
  });
  olMap.getViewport().addEventListener('pointerleave', () => {
    hoverPixel = null;
    setFeatureHover([]);
  });
  // Posun / zoom mapy kartu zavře (místo kliku by uteklo).
  olMap.on('movestart', () => closePickCard());

  // 2D: OL singleclick → prvky pod kurzorem.
  olMap.on('singleclick', (evt) => {
    // Během měření / dotazu na parcelu klik patří nástroji — prvky nevybírat.
    if (isMeasureActive() || isParcelQueryActive()) return;
    const e = evt.originalEvent as MouseEvent;
    handleMapPick('2d', findFeaturesAt(evt.pixel), { clientX: e.clientX, clientY: e.clientY });
  });

  // 3D: canvas click → raycaster → prvky přes pickFeaturesFromClient.
  const threeCanvas = document.getElementById('three-canvas') as HTMLCanvasElement | null;
  // Ve 3D je klik jen krátké stisknutí (do 200 ms) bez tažení — otáčení
  // a posun scény nesmí vybírat prvky (viewer3d/quickClick.ts).
  if (threeCanvas) installQuickClick(threeCanvas);

  // 3D hover: nad klikatelným prvkem kurzor „ruka" a výpis do stavového řádku.
  // Nástroje (měření, pivot, parcela) nastavují plátnu inline `crosshair` —
  // ten se nepřebíjí. Mimo prvek a při tažení se inline kurzor maže, aby
  // platilo CSS (`grab` / `:active` `grabbing`). Raycast nejvýš jednou za snímek.
  let hover3d: { x: number; y: number } | null = null;
  let hover3dRaf: number | null = null;
  function setThreeHover(refs: readonly PickedRef[]): void {
    showHoverFeatures(refs);
    if (!threeCanvas || threeCanvas.style.cursor === 'crosshair') return;
    if (refs.length > 0) threeCanvas.style.cursor = 'pointer';
    else if (threeCanvas.style.cursor === 'pointer') threeCanvas.style.cursor = '';
  }
  threeCanvas?.addEventListener('pointermove', (e) => {
    if (!getIs3dActive() || e.buttons !== 0 || isMeasureActive() || isParcelQueryActive()) {
      hover3d = null;
      setThreeHover([]);
      return;
    }
    hover3d = { x: e.clientX, y: e.clientY };
    if (hover3dRaf !== null) return;
    hover3dRaf = requestAnimationFrame(() => {
      hover3dRaf = null;
      if (hover3d) setThreeHover(pickFeaturesFromClient(hover3d.x, hover3d.y, PICK_LIMIT));
    });
  });
  threeCanvas?.addEventListener('pointerleave', () => {
    hover3d = null;
    setThreeHover([]);
  });
  // Zoom kolečkem ve 3D kartu zavře (otáčení / posun zavře klik mimo kartu).
  threeCanvas?.addEventListener('wheel', () => closePickCard(), { passive: true });
  threeCanvas?.addEventListener('click', (e) => {
    if (!getIs3dActive()) return;
    if (!isQuickClick(e)) return;
    // Během měření / dotazu na parcelu klik patří nástroji — prvky nevybírat.
    if (isMeasureActive() || isParcelQueryActive()) return;
    handleMapPick('3d', pickFeaturesFromClient(e.clientX, e.clientY, PICK_LIMIT), e);
  });
  // Přepnutí 2D ↔ 3D: karta i výpis patří k původnímu pohledu.
  onViewModeChange(() => {
    closePickCard();
    showHoverFeatures([]);
  });
}
