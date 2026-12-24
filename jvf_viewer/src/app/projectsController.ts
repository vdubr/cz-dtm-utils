/**
 * Projekty → zobrazení: odvozený stav vieweru z kolekce projektů
 * (`state/projects.ts`) — 2D vrstvy a objektové typy všech projektů,
 * přestavba vieweru po přidání / odebrání projektu (`rebuildAll`) a načtení
 * souboru jako projektu (`onJvfLoaded`). Mapu a aktualizaci tlačítek
 * v hlavičce dostává při nastavení (`setupProjectsController`).
 */
import type OlMap from 'ol/Map.js';
import { isEmpty, extend, createEmpty, type Extent } from 'ol/extent.js';
import type { JvfDtm, ObjektovyTyp } from 'jvf-parser';
import { markDialectObjekty } from '../style/dialectStyle.js';
import {
  buildJvfLayers,
  addJvfLayersToMap,
  removeJvfLayersFromMap,
  type JvfVectorLayer,
} from '../map/jvfLayers.js';
import { refreshMeasureSnap } from '../map/measure.js';
import type { AddMode } from '../ui/fileUpload.js';
import { renderLayerPanel } from '../ui/layerPanel.js';
import { renderProjectsPanel } from '../ui/projectsPanel.js';
import { reloadThreeSceneData } from '../ui/toggle3d.js';
import { hideErrors, isPanelVisible } from '../ui/errorPanel.js';
import { hideFeatures, isFeaturesPanelVisible, showFeatures } from '../ui/featuresPanel.js';
import { setHoverStatusEnabled } from '../ui/hoverStatus.js';
import { closePickCard } from '../ui/pickCard.js';
import { updateChangesetToggleVisibility } from '../ui/changesetToggle.js';
import { getIs3dActive } from '../state/viewMode.js';
import { resetFeatureFilter } from '../state/featureFilter.js';
import { resetLayerVisibility } from '../state/layerVisibility.js';
import { clearAllHighlights, zoomToExtentInView } from '../view/highlight.js';
import {
  addProject,
  clearProjects,
  getProjects,
  isMultiProject,
  MAX_PROJECTS,
  removeProject,
  restoreProjects,
} from '../state/projects.js';
import { projectExtents } from '../state/projectExtents.js';
import { startMeasure, timed } from '../util/perf.js';

/** Co controller potřebuje od vstupního bodu aplikace (`main.ts`). */
export interface ProjectsControllerDeps {
  olMap: OlMap;
  /** Tlačítka v hlavičce podle toho, jestli jsou načtená data. */
  updateHeaderButtons: (hasData: boolean) => void;
}

let deps: ProjectsControllerDeps | null = null;

/** Předá controlleru mapu a aktualizaci hlavičky — před prvním `rebuildAll`. */
export function setupProjectsController(d: ProjectsControllerDeps): void {
  deps = d;
}

function requireDeps(): ProjectsControllerDeps {
  if (!deps) throw new Error('projectsController: chybí setupProjectsController.');
  return deps;
}

/** 2D vrstvy všech projektů (odvozený stav, viz `rebuildAll`). */
export function getCurrentJvfLayers(): JvfVectorLayer[] {
  return currentJvfLayers;
}

/** Objektové typy všech projektů (odvozený stav, viz `rebuildAll`). */
export function getCurrentObjekty(): ObjektovyTyp[] {
  return currentObjekty;
}

/** Jen vývojový server (e2e, `__jvfDebug.failNextRebuild`): příští `rebuildAll` jednou selže. */
export function failNextRebuildOnce(): void {
  failNextRebuildForTest = true;
}

// Current state — odvozený stav z kolekce projektů (state/projects.ts).
// Zdrojem pravdy je kolekce projektů; tyto proměnné se přepočítávají
// v `rebuildAll()` po každé změně (přidání / odebrání projektu).
let currentJvfLayers: JvfVectorLayer[] = [];
let currentObjekty: ObjektovyTyp[] = [];
/** Jen vývojový server (e2e): příští `rebuildAll` jednou vyhodí výjimku. */
let failNextRebuildForTest = false;

/**
 * Postavené 2D vrstvy projektu — `rebuildAll` staví znovu jen vrstvy
 * projektů, které ještě nemá (přidání třetího projektu nepřestaví první
 * dva). Klíče záznamů a vrstev ve vrstvách nesou prefix projektu jen při
 * více projektech (`isMultiProject`), proto vrstvy platí jen pro stejný
 * stav `multi` — přechod 1 ↔ 2 projekty přestaví všechny.
 */
interface BuiltProjectLayers {
  layers: JvfVectorLayer[];
  extent: Extent;
  multi: boolean;
}
const builtProjectLayers = new Map<string, BuiltProjectLayers>();

/** Přiblíží pohled (2D i 3D podle aktivního zobrazení) na extent projektu. */
function zoomToProjectExtent(projectId: string): void {
  const extent = projectExtents.get(projectId);
  if (!extent || isEmpty(extent)) return;
  zoomToExtentInView(extent, { maxZoom: 18 });
}

/**
 * Přepočítá odvozený stav vieweru z aktuální kolekce projektů — jediné
 * místo, kde se z projektů staví 2D vrstvy, union extent, panely a 3D
 * scéna. Volá se po každém přidání / odebrání projektu (i posledního —
 * prázdná kolekce vrací viewer do prázdného stavu).
 *
 * @param opts.fitView Po rebuildů přiblížit pohled na union extent
 *                     všech projektů (používá se po přidání projektu).
 */
export function rebuildAll(opts: { fitView?: boolean } = {}): void {
  timed('rebuild', () => rebuildViewer(opts));
}

/** Tělo `rebuildAll` (ta ho jen měří značkou `jvf:rebuild`). */
function rebuildViewer(opts: { fitView?: boolean }): void {
  const { olMap } = requireDeps();
  // 1. Odklidit předchozí stav — vrstvy, highlighty, per-data přepínače.
  removeJvfLayersFromMap(olMap, currentJvfLayers);
  clearAllHighlights();
  // Viditelnost vrstev (panel vrstev / oko v Přehledu prvků) — nová data
  // začínají se všemi vrstvami viditelnými.
  resetLayerVisibility();
  // Filtr prvků (úrovně + projekty) — filtr z předchozích dat nemá
  // ovlivňovat nová data.
  resetFeatureFilter();

  // 2. Vrstvy per projekt (postavené dřív se jen vrátí do mapy — viz
  // `builtProjectLayers`); extent = union přes všechny projekty.
  const projects = getProjects();
  const allLayers: JvfVectorLayer[] = [];
  const totalExtent = createEmpty();
  const allObjekty: ObjektovyTyp[] = [];
  projectExtents.clear();
  // Vrstvy odebraných projektů a vrstvy s klíči pro jiný počet projektů zahodit.
  const multi = isMultiProject();
  for (const [id, built] of builtProjectLayers) {
    if (built.multi !== multi || !projects.some((p) => p.id === id)) builtProjectLayers.delete(id);
  }
  timed('layers2d', () => {
    for (const project of projects) {
      // Soubor dialektu (UDM, ŽXML) → objekty kreslit symbologií dialektu
      // (2D, 3D, panely) podle verze projektu.
      markDialectObjekty(project.dtm.objekty, project.dtm.verze);
      let built = builtProjectLayers.get(project.id);
      if (!built) {
        built = { ...buildJvfLayers(project.dtm.objekty), multi };
        builtProjectLayers.set(project.id, built);
      }
      const { layers, extent } = built;
      allLayers.push(...layers);
      if (!isEmpty(extent)) {
        extend(totalExtent, extent);
        projectExtents.set(project.id, extent);
      }
      allObjekty.push(...project.dtm.objekty);
    }
  });

  currentJvfLayers = allLayers;
  currentObjekty = allObjekty;
  // Prvky pod kurzorem: karta patří ke starým datům, řádek jen s daty.
  closePickCard();
  setHoverStatusEnabled(allObjekty.length > 0);

  addJvfLayersToMap(olMap, allLayers);
  // První vykreslení nových vrstev (měření, značka `jvf:render2d`): první
  // snímek mapy s nimi. Ne `rendercomplete` — ta čeká i na dlaždice podkladu
  // a obrázky značek (síť) a při trvalém načítání nepřijde vůbec.
  if (allLayers.length > 0) olMap.once('postrender', startMeasure('render2d'));
  refreshMeasureSnap(); // nové vrstvy → nové zdroje přichytávání
  if (import.meta.env.DEV && failNextRebuildForTest) {
    failNextRebuildForTest = false;
    throw new Error('Vynucená chyba přestavby (test)');
  }

  // 3. UI panely.
  renderProjectsPanel({
    onRemove: (projectId) => {
      removeProject(projectId);
      rebuildAll();
    },
    onZoom: (projectId) => {
      zoomToProjectExtent(projectId);
    },
  });
  renderLayerPanel(allLayers);

  // Changeset sekce: sjednocení typů zápisu (i/u/d) přes všechny projekty.
  updateChangesetToggleVisibility(projects.map((p) => p.dtm));

  // 4. Tlačítka v hlavičce.
  const hasData = projects.length > 0;
  requireDeps().updateHeaderButtons(hasData);

  // 5. Otevřené panely: validace se musí spustit znovu nad novými daty →
  // zavřít; Přehled prvků překreslit (nebo zavřít, když nezbyla data).
  if (isPanelVisible()) hideErrors();
  if (isFeaturesPanelVisible()) {
    if (hasData) showFeatures(currentObjekty);
    else hideFeatures();
  }

  // 6. 3D scéna — rebuild s union dat (terén se stáhne pro union bbox).
  if (getIs3dActive()) {
    reloadThreeSceneData(allObjekty);
  }

  // 7. Volitelně přiblížit na union extent všech projektů.
  if (opts.fitView && !isEmpty(totalExtent)) {
    olMap.getView().fit(totalExtent, {
      padding: [40, 40, 40, 40],
      maxZoom: 18,
      duration: 600,
    });
  }
}

/**
 * Zpracování naparsovaného JVF souboru — přidá ho jako nový projekt
 * ke stávajícím (do limitu `MAX_PROJECTS`), u `replace` místo nich, a
 * přestaví viewer. Smazání a přidání patří k sobě: když přestavba spadne,
 * vrátí se původní projekty (R4/R5), viewer se z nich přestaví a výjimka
 * jde dál volajícímu (hláška „chyba zobrazení" ve `fileUpload.ts`).
 */
export function onJvfLoaded(data: JvfDtm, fileName: string, mode: AddMode): void {
  const snapshot = [...getProjects()];
  if (mode === 'replace') clearProjects();
  const project = addProject(fileName, data);
  if (!project) {
    alert(
      `Je načteno maximum ${MAX_PROJECTS} projektů. ` +
      `Pro přidání souboru „${fileName}" nejprve některý projekt odeberte ` +
      `(sekce Projekty v levém panelu).`
    );
    return;
  }
  try {
    rebuildAll({ fitView: true });
  } catch (err) {
    // Bez nového projektu (u „Přidat" = jeho odebrání, u „Nahradit" = návrat
    // smazaných). Selže-li i obnova, jen zalogovat — hláška bude jedna.
    restoreProjects(snapshot);
    try {
      rebuildAll();
    } catch (err2) {
      console.error('Obnova vieweru po chybě zobrazení selhala:', err2);
    }
    throw err;
  }
}
