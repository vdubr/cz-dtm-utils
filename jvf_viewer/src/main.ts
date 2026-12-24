import 'ol/ol.css';
import { inject as injectAnalytics } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { initAnalytics, isMeasuring, track, trackViewMode } from './analytics.js';
import { openConsentBar, setupConsentBar } from './ui/consentBar.js';
import { openFeedbackModal } from './ui/feedbackModal.js';
import { hasSentFeedback } from './state/feedbackSent.js';
import { type JvfDtm, type ObjektovyTyp } from 'jvf-parser';
import { runAllChecks } from 'jvf-topology';
import { markDialectObjekty } from './style/dialectStyle.js';
import { appModeDef, getAppMode, onAppModeChange } from './state/appMode.js';
import { getActiveVersion, onActiveVersionChange, setActiveVersion } from './state/activeVersion.js';
import { prefetchVersionData } from './state/versionData.js';
import { setupAppModeSwitch } from './ui/appModeSwitch.js';
import { setupMapCard } from './ui/mapCard.js';
import { createOlMap } from './map/olMap.js';
import { createZmLayer, createOrtofotoLayer } from './map/cuzk.js';
import { setupBaseLayerSwitcher } from './ui/baseLayerSwitcher.js';
import { setupOverlayLayers } from './map/overlayLayers.js';
import { setupOverlayPanel, setOverlayLoading } from './ui/overlayPanel.js';
import { getOverlayStates } from './state/overlays.js';
import {
  buildJvfLayers,
  addJvfLayersToMap,
  isJvfHaloLayer,
  removeJvfLayersFromMap,
  displayedJvfFeatures,
  type JvfVectorLayer,
} from './map/jvfLayers.js';
import { setupFileUpload, type AddMode } from './ui/fileUpload.js';
import { openExportCadDialog } from './ui/exportCad.js';
import { setupDragAndDrop } from './ui/dragDrop.js';
import { renderLayerPanel } from './ui/layerPanel.js';
import { renderProjectsPanel } from './ui/projectsPanel.js';
import { setup3dToggle, reloadThreeSceneData } from './ui/toggle3d.js';
import { getIs3dActive, onViewModeChange } from './state/viewMode.js';
import { initErrorPanel, showErrors, hideErrors, isPanelVisible } from './ui/errorPanel.js';
import {
  initFeaturesPanel,
  showFeatures,
  hideFeatures,
  isFeaturesPanelVisible,
  selectFeatureInPanel,
  restoreActiveHighlight,
} from './ui/featuresPanel.js';
import { setupHoverStatus, setHoverStatusEnabled, showHoverFeatures } from './ui/hoverStatus.js';
import { openPickCard, closePickCard, type PickCardItem } from './ui/pickCard.js';
import { dtmIdOf, featureRefKey, findZaznamByRef, type FeatureRef } from './state/zaznamId.js';
import { initHighlightLayer, getHighlightCount, getHighlightedRef } from './map/highlight.js';
import {
  setupMeasure,
  isMeasureActive,
  refreshMeasureSnap,
  getMeasurePoints,
  onMeasureActiveChange,
} from './map/measure.js';
import { installQuickClick, isQuickClick } from './viewer3d/quickClick.js';
import { setupParcelQuery, isParcelQueryActive } from './map/parcelQuery.js';
import { getParcel3dRingCount } from './viewer3d/parcel3d.js';
import { setupInfoModal } from './ui/infoModal.js';
import { setupLegendModal } from './ui/legendModal.js';
import { showErrorProtocol } from './ui/errorProtocolModal.js';
import { setupM3Sliders } from './ui/m3Slider.js';
import {
  setupChangesetToggle,
  updateChangesetToggleVisibility,
} from './ui/changesetToggle.js';
import { resetFeatureFilter, setLevelVisible } from './state/featureFilter.js';
import type { RecordTags } from './state/recordVisibility.js';
import { resetLayerVisibility } from './state/layerVisibility.js';
import { initViewSync } from './view/viewSync.js';
import { clearAllHighlights, highlightRef, zoomToExtentInView } from './view/highlight.js';
import {
  addProject,
  clearProjects,
  getProjectCount,
  getProjects,
  isMultiProject,
  MAX_PROJECTS,
  removeProject,
  restoreProjects,
} from './state/projects.js';
import {
  pickFeatureFromClient,
  pickFeaturesFromClient,
  sjtskToScene,
  projectSceneToClient,
  getLineSymbol3dCount,
  getScene3dStats,
  getThreeHighlightCount,
  getThreeHighlightedRef,
  getVisibleTerrainCount,
  loseThreeContextForTest,
  isThreeContextLost,
  requestThreeContextRestore,
  getVisibleRecords3d,
} from './viewer3d/threeScene.js';
import { isEmpty, extend, type Extent } from 'ol/extent.js';
import { createEmpty } from 'ol/extent.js';
import type { Pixel } from 'ol/pixel.js';
import { projectExtents } from './state/projectExtents.js';  // extenty projektů (zoom, měření)
import { startMeasure, timed } from './util/perf.js';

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

// Build info
const buildInfoEl = document.getElementById('build-info');
if (buildInfoEl) {
  const dt = new Date(__BUILD_TIME__);
  const formatted = dt.toLocaleString('cs-CZ', {
    year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit',
  });
  buildInfoEl.textContent = `${__COMMIT_HASH__} · ${formatted}`;
}

// Initialize map
const olMap = createOlMap('map-container');
// Jen vývojový server a build pro měření výkonu (`VITE_PERF=1`, e2e/perf.spec.ts):
// přístup k mapě a vrstvám pro e2e testy (klik na konkrétní prvek). Do
// produkčního buildu se nedostane (Vercel `VITE_PERF` nenastavuje).
if (import.meta.env.DEV || import.meta.env.VITE_PERF === '1') {
  (window as unknown as Record<string, unknown>)['__jvfDebug'] = {
    olMap,
    // Značky výkonu `jvf:*` (util/perf.ts) — měřicí test.
    perfMeasures: () =>
      performance
        .getEntriesByType('measure')
        .filter((m) => m.name.startsWith('jvf:'))
        .map((m) => ({ name: m.name, start: m.startTime, duration: m.duration })),
    getJvfLayers: () => currentJvfLayers,
    pick3d: (x: number, y: number) => pickFeatureFromClient(x, y),
    measurePoints: () => getMeasurePoints(),
    parcel3dRings: () => getParcel3dRingCount(),
    lineSymbols3d: () => getLineSymbol3dCount(),
    scene3dStats: () => getScene3dStats(),
    // Počet zvýrazněných prvků (výběr chyby / prvku) ve 2D a ve 3D.
    highlight2d: () => getHighlightCount(),
    highlight3d: () => getThreeHighlightCount(),
    // Který záznam je zvýrazněný (`{ elementName, objectId }` / null) ve 2D a ve 3D.
    highlightedRef2d: () => getHighlightedRef(),
    highlightedRef3d: () => getThreeHighlightedRef(),
    // Prvky pod bodem 3D plátna (jako klik do 3D, bez výběru).
    pick3dAll: (x: number, y: number) => pickFeaturesFromClient(x, y, PICK_LIMIT),
    getVisibleTerrainCount: () => getVisibleTerrainCount(),
    // Ztráta / obnova WebGL kontextu 3D scény (WEBGL_lose_context).
    loseContext3d: () => loseThreeContextForTest(),
    restoreContext3d: () => requestThreeContextRestore(),
    isContextLost3d: () => isThreeContextLost(),
    // Příští přestavba vieweru (`rebuildAll`) jednou selže — test chyby zobrazení.
    failNextRebuild: () => { failNextRebuildForTest = true; },
    // Hodnoty atributu `attr` u záznamů viditelných ve 3D (kontrola filtrů).
    visibleRecords3d: (attr: string) => {
      const m = getVisibleRecords3d();
      return m ? [...m.values()].map((t) => String(t?.attrs?.[attr] ?? '')) : null;
    },
    // Hodnota značky záznamu (`level`, `part`, `zapis`, …) u záznamů viditelných ve 3D.
    visibleRecordTags3d: (tag: keyof RecordTags) => {
      const m = getVisibleRecords3d();
      return m ? [...m.values()].map((t) => String(t?.[tag] ?? '')) : null;
    },
    // Filtr úrovní bez Přehledu prvků (e2e: stav se propíše i bez panelu).
    setLevelVisible: (key: string, visible: boolean) => setLevelVisible(key, visible),
    // Klíče `vrstva::id` záznamů viditelných ve 3D (kontrola viditelnosti vrstev).
    visibleRecordKeys3d: () => {
      const m = getVisibleRecords3d();
      return m ? [...m.keys()] : null;
    },
    project3d: (x: number, y: number, z: number) => {
      const v = sjtskToScene(x, y, z);
      return v ? projectSceneToClient(v) : null;
    },
  };
}
initHighlightLayer(olMap);
// Stav → zobrazení: viditelnost vrstev, filtr prvků a typy změn se odsud
// propisují do 2D mapy, 3D scény a přichytávání měření; po přepnutí 2D ↔ 3D
// se obnoví zvýraznění výběru (view/viewSync.ts, state/selection.ts).
initViewSync({ olMap, getLayers: () => currentJvfLayers });
initErrorPanel({
  onHide: () => btnValidate.classList.remove('active'),
});
initFeaturesPanel(() => currentJvfLayers, {
  onHide: () => btnFeatures.classList.remove('active'),
});

// Měření vzdálenosti a plochy (tlačítko s pravítkem v mapě). Body se
// přichytávají k právě kresleným prvkům JVF (viditelná vrstva + filtr prvků
// + changeset přepínače) — po každé změně těchto stavů je obnoví viewSync.
setupMeasure(
  olMap,
  () => displayedJvfFeatures(currentJvfLayers),
  (elementName) => currentObjekty.find((ot) => ot.elementName === elementName)?.nazev || undefined,
);
// Dotaz na vlastníka parcely (tlačítko jen se zapnutým katastrem).
setupParcelQuery(olMap);

// Add CUZK base layers
const zmLayer = createZmLayer();
const ortofotoLayer = createOrtofotoLayer();
setupBaseLayerSwitcher(olMap, zmLayer, ortofotoLayer);
// Překryvné vrstvy ČÚZK (DTM ČR, katastr) — nad podkladem, pod daty JVF.
for (const overlay of getOverlayStates()) {
  setupOverlayLayers(olMap, overlay, (loading) => setOverlayLoading(overlay.def.id, loading));
  setupOverlayPanel(overlay);
}

// DTM ČR a Katastr nemovitostí = karty nad mapou (jako „Podkladová mapa");
// tlačítko má aktivní barvu textu, když je některá vrstva překryvu zobrazená.
for (const overlay of getOverlayStates()) {
  const id = overlay.def.id;
  setupMapCard(`btn-${id}-menu`, `${id}-card`);
  const btn = document.getElementById(`btn-${id}-menu`);
  const syncBtn = (): void => {
    btn?.classList.toggle('is-on', overlay.isActive());
  };
  overlay.subscribe(syncBtn);
  syncBtn();
}

// Setup 3D toggle — getObjekty returns current loaded data (union všech projektů)
setup3dToggle(olMap, () => currentObjekty);

// Setup info modal (footer)
setupInfoModal();

/**
 * V O aplikaci za odstavcem „Měření používání“: změna volby souhlasu (jen kde
 * se měří) a zpětná vazba. Mimo `INFO_CONTENT_HTML` — ten sdílí i statická
 * stránka /about, kde by tlačítka nefungovala.
 */
// Nenápadné odkazy úplně nahoře v O aplikaci (nastavení měření, zpětná vazba).
function addMeasurementActions(): void {
  const body = document.getElementById('info-modal-body');
  if (!body) return;
  const box = document.createElement('div');
  box.className = 'info-quick-actions';
  const mk = (icon: string, label: string, title: string, onClick: () => void): HTMLButtonElement => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'info-quick-action';
    b.title = title;
    b.innerHTML = `<span class="material-symbols-outlined" aria-hidden="true">${icon}</span>`;
    b.append(label);
    b.addEventListener('click', onClick);
    return b;
  };
  if (isMeasuring()) {
    box.append(mk('tune', 'Nastavení měření', 'Změnit volbu: Povolit / Pouze anonymně (anonymní ID)', () => {
      document.getElementById('info-modal')!.style.display = 'none';
      openConsentBar();
    }));
  }
  box.append(mk('rate_review', 'Zpětná vazba', 'Napsat zpětnou vazbu', () => {
    document.getElementById('info-modal')!.style.display = 'none';
    openFeedbackModal('about');
  }));
  body.prepend(box);
}
setupLegendModal();

// Posuvníky M3: výplň aktivní části dráhy (Chrome / Safari).
setupM3Sliders();
// Tlačítko „Změny" nad mapou (obarvení + filtr Nové / Editované / Mazané) — zobrazí se
// jen pro JVF obsahující záznamy se `ZapisObjektu` ∈ {i, u, d} (changeset
// nebo nově vytvořený soubor).
setupChangesetToggle();

// Režim aplikace (JVF / UDM / ŽXML): verze pro legendu a číselníky podle
// režimu; přepnutí režimu zavře načtené projekty (potvrzení řeší appModeSwitch).
// Data aktivní verze (katalog, číselníky, vzhled) stahuje parser líně —
// načíst je hned na pozadí, ať legenda nečeká (počká na ně sama).
onActiveVersionChange(prefetchVersionData);
setActiveVersion(appModeDef(getAppMode()).defaultVersion);
prefetchVersionData(getActiveVersion());
setupAppModeSwitch();
onAppModeChange((mode) => {
  track('mode_change', { mode });
  clearProjects();
  setActiveVersion(appModeDef(mode).defaultVersion);
  rebuildAll();
});

// Vercel Web Analytics + Speed Insights — pageviews a Core Web Vitals.
// Cookieless, GDPR-compliant; aktivní jen na produkčním Vercel hostu (auto-detect).
injectAnalytics();
injectSpeedInsights();
// Měření používání funkcí a času v aplikaci (PostHog EU, bez cookies) —
// jen produkce s klíčem VITE_POSTHOG_KEY, viz analytics.ts.
initAnalytics();
// Souhlas s anonymním ID (jen kde se měří, bez platné volby) a zpětná vazba.
setupConsentBar();
// Tlačítko Zpětná vazba nad mapou: kdo už odpověděl, tomu se neukáže;
// ostatním zmizí po 2 minutách (ve spouštěči a v O aplikaci zůstává).
const FEEDBACK_BTN_MS = 2 * 60_000;
const btnMapFeedback = document.getElementById('btn-feedback');
btnMapFeedback?.addEventListener('click', () => openFeedbackModal('map'));
if (btnMapFeedback) {
  if (hasSentFeedback()) btnMapFeedback.hidden = true;
  else setTimeout(() => (btnMapFeedback.hidden = true), FEEDBACK_BTN_MS);
}
addMeasurementActions();
onViewModeChange(trackViewMode);
document.querySelector('.linkedin-link')?.addEventListener('click', () => track('linkedin_click', {}));
onMeasureActiveChange((on) => {
  if (on) track('measure', { view: getIs3dActive() ? '3d' : '2d' });
});

// Setup validate button — toggle panel. Validace běží **per projekt**
// (každý JVF soubor je samostatná dávka pro IS DMVS; meziprojektové
// kontroly by hlásily false positives na sdílených hranicích navazujících
// projektů). Nálezy všech projektů se slijí do jednoho panelu; při více
// projektech se `objectId` prefixuje `{projectId}:`, aby zoom na objekt
// našel správný prvek a nález nesl provenienci.
const btnValidate = document.getElementById('btn-validate') as HTMLButtonElement;
btnValidate.addEventListener('click', () => {
  if (isPanelVisible()) {
    hideErrors();
  } else {
    const projects = getProjects();
    if (projects.length === 0) return;
    // Mutual exclusion — pokud je otevřený features panel, zavři ho.
    if (isFeaturesPanelVisible()) hideFeatures();
    const multi = isMultiProject();
    const errors = timed('topology', () =>
      projects.flatMap((p) =>
        runAllChecks(p.dtm).map((e) =>
          multi && e.objectId ? { ...e, objectId: `${p.id}:${e.objectId}` } : e,
        ),
      ),
    );
    showErrors(errors);
    btnValidate.classList.add('active');
    track('topology_check', {
      mode: getAppMode(),
      result: errors.some((e) => e.severity === 'error') ? 'errors' : errors.length > 0 ? 'warnings' : 'ok',
    });
  }
});

// Setup features button — toggle „Přehled prvků" panel
const btnFeatures = document.getElementById('btn-features') as HTMLButtonElement;
btnFeatures.addEventListener('click', () => {
  if (isFeaturesPanelVisible()) {
    hideFeatures();
  } else {
    if (getProjectCount() === 0) return;
    // Mutual exclusion — pokud je otevřený error panel, zavři ho.
    if (isPanelVisible()) hideErrors();
    showFeatures(currentObjekty);
    btnFeatures.classList.add('active');
    track('features_panel', { via: 'button' });
  }
});

// Zavírací tlačítko v hlavičce bočního panelu = stejné přepnutí jako tlačítko
// v horní liště (`data-close-for` = id tlačítka).
document.querySelectorAll<HTMLButtonElement>('.sheet-close-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.getElementById(btn.dataset['closeFor'] ?? '')?.click();
  });
});

// Navigation drawer na úzkém displeji — tlačítko menu, scrim, Escape.
const drawerBtn = document.getElementById('btn-drawer') as HTMLButtonElement | null;
const drawerScrim = document.getElementById('drawer-scrim');
function setDrawerOpen(open: boolean): void {
  document.body.classList.toggle('drawer-open', open);
  drawerBtn?.setAttribute('aria-expanded', String(open));
  if (drawerScrim) drawerScrim.hidden = !open;
}
drawerBtn?.addEventListener('click', () => setDrawerOpen(!document.body.classList.contains('drawer-open')));
drawerScrim?.addEventListener('click', () => setDrawerOpen(false));
document.addEventListener('keydown', (ev) => {
  if (ev.key === 'Escape' && document.body.classList.contains('drawer-open')) setDrawerOpen(false);
});

// Export do CAD (AutoCAD DXF ve vzhledu dialektu) — dialog + stažení souboru.
const btnExportCad = document.getElementById('btn-export-cad') as HTMLButtonElement;
btnExportCad.addEventListener('click', () => {
  void openExportCadDialog(getProjects());
});

// Setup file upload — každý vybraný soubor se přidá jako nový projekt.
// Soubor s protokolem chyb (ServisJVFDTM) se místo mapy zobrazí jako report.
setupFileUpload(
  (data: JvfDtm, fileName: string, mode: AddMode) => onJvfLoaded(data, fileName, mode),
  (proto, fileName) => showErrorProtocol(proto, fileName),
);

// Setup drag & drop — přetažení JVF souborů kamkoli nad okno aplikace
// PŘIDÁ projekty stejnou cestou jako file input (nenahrazuje načtené).
setupDragAndDrop(
  (data: JvfDtm, fileName: string, mode: AddMode) => onJvfLoaded(data, fileName, mode),
  (proto, fileName) => showErrorProtocol(proto, fileName),
);

/**
 * Přepočítá odvozený stav vieweru z aktuální kolekce projektů — jediné
 * místo, kde se z projektů staví 2D vrstvy, union extent, panely a 3D
 * scéna. Volá se po každém přidání / odebrání projektu (i posledního —
 * prázdná kolekce vrací viewer do prázdného stavu).
 *
 * @param opts.fitView Po rebuildů přiblížit pohled na union extent
 *                     všech projektů (používá se po přidání projektu).
 */
function rebuildAll(opts: { fitView?: boolean } = {}): void {
  timed('rebuild', () => rebuildViewer(opts));
}

/** Tělo `rebuildAll` (ta ho jen měří značkou `jvf:rebuild`). */
function rebuildViewer(opts: { fitView?: boolean }): void {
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
  btnValidate.disabled = !hasData;
  btnValidate.title = hasData
    ? 'Spustit topologickou validaci dat a zobrazit panel s nálezy'
    : 'Nejprve nahrajte JVF soubor';
  btnFeatures.disabled = !hasData;
  btnFeatures.title = hasData
    ? 'Zobrazit přehled všech načtených objektů (klik na řádek = zoom + atributy)'
    : 'Nejprve nahrajte JVF soubor';
  btnExportCad.disabled = !hasData;
  btnExportCad.title = hasData
    ? `Exportovat projekt do AutoCADu (DXF) ve vzhledu ${appModeDef(getAppMode()).label} — hladiny, symboly, texty, atributy`
    : 'Nejprve nahrajte JVF soubor';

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
function onJvfLoaded(data: JvfDtm, fileName: string, mode: AddMode): void {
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

// ── Map → panel: klik na prvek v mapě (2D / 3D) vybere prvek v „Přehledu prvků" ──
// Je-li panel zavřený, klik na prvek ho automaticky otevře (sjednocená otevírací
// logika s tlačítkem btn-features — DRY, R1).
function ensureFeaturesPanelOpen(): void {
  if (isFeaturesPanelVisible()) return;
  if (isPanelVisible()) hideErrors(); // mutual exclusion s error panelem
  showFeatures(currentObjekty);
  btnFeatures.classList.add('active');
  track('features_panel', { via: 'map_click' });
}

// ── Prvky pod kurzorem: hover (kurzor + stavový řádek) a klik (výběr / karta) ──
// Hit-test je společný pro kurzor, stavový řádek i klik — co se vypíše a na
// co kurzor ukazuje ruku, to jde kliknutím vybrat.
type PickedRef = FeatureRef;
const PICK_LIMIT = 50;

/** Český název typu objektu (z načtených dat), jinak elementName. */
function typeNameOf(elementName: string): string {
  return currentObjekty.find((ot) => ot.elementName === elementName)?.nazev || elementName;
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
    const found = findZaznamByRef(currentObjekty, elementName, objectId);
    // Bez nalezeného záznamu aspoň typ (první se shodným elementName) pro název.
    const ot = found?.ot ?? currentObjekty.find((o) => o.elementName === elementName);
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
      if (!item) {
        restoreActiveHighlight();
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
