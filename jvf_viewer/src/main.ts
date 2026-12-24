import 'ol/ol.css';
import { inject as injectAnalytics } from '@vercel/analytics';
import { injectSpeedInsights } from '@vercel/speed-insights';
import { initAnalytics, isMeasuring, track, trackViewMode } from './analytics.js';
import { openConsentBar, setupConsentBar } from './ui/consentBar.js';
import { openFeedbackModal } from './ui/feedbackModal.js';
import { hasSentFeedback } from './state/feedbackSent.js';
import { type JvfDtm } from 'jvf-parser';
import { runAllChecks } from 'jvf-topology';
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
  displayedJvfFeatures,
} from './map/jvfLayers.js';
import { setupFileUpload, type AddMode } from './ui/fileUpload.js';
import { openExportCadDialog } from './ui/exportCad.js';
import { setupDragAndDrop } from './ui/dragDrop.js';
import { setup3dToggle } from './ui/toggle3d.js';
import { getIs3dActive, onViewModeChange } from './state/viewMode.js';
import { initErrorPanel, showErrors, hideErrors, isPanelVisible } from './ui/errorPanel.js';
import {
  initFeaturesPanel,
  showFeatures,
  hideFeatures,
  isFeaturesPanelVisible,
} from './ui/featuresPanel.js';
import { initHighlightLayer, getHighlightCount, getHighlightedRef } from './map/highlight.js';
import {
  setupMeasure,
  getMeasurePoints,
  onMeasureActiveChange,
} from './map/measure.js';
import { setupParcelQuery } from './map/parcelQuery.js';
import { getParcel3dRingCount } from './viewer3d/parcel3d.js';
import { setupInfoModal } from './ui/infoModal.js';
import { setupLegendModal } from './ui/legendModal.js';
import { showErrorProtocol } from './ui/errorProtocolModal.js';
import { setupM3Sliders } from './ui/m3Slider.js';
import { setupChangesetToggle } from './ui/changesetToggle.js';
import { setLevelVisible } from './state/featureFilter.js';
import type { RecordTags } from './state/recordVisibility.js';
import { initViewSync } from './view/viewSync.js';
import {
  clearProjects,
  getProjectCount,
  getProjects,
  isMultiProject,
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
import { timed } from './util/perf.js';
import {
  failNextRebuildOnce,
  getCurrentJvfLayers,
  getCurrentObjekty,
  onJvfLoaded,
  rebuildAll,
  setupProjectsController,
} from './app/projectsController.js';
import { PICK_LIMIT, setupPickInteraction } from './app/pickInteraction.js';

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
    getJvfLayers: () => getCurrentJvfLayers(),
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
    failNextRebuild: () => { failNextRebuildOnce(); },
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
// Projekty → zobrazení: přestavba vieweru po změně projektů (app/projectsController.ts).
setupProjectsController({ olMap, updateHeaderButtons });
initHighlightLayer(olMap);
// Stav → zobrazení: viditelnost vrstev, filtr prvků a typy změn se odsud
// propisují do 2D mapy, 3D scény a přichytávání měření; po přepnutí 2D ↔ 3D
// se obnoví zvýraznění výběru (view/viewSync.ts, state/selection.ts).
initViewSync({ olMap, getLayers: () => getCurrentJvfLayers() });
initErrorPanel({
  onHide: () => btnValidate.classList.remove('active'),
});
initFeaturesPanel(() => getCurrentJvfLayers(), {
  onHide: () => btnFeatures.classList.remove('active'),
});

// Měření vzdálenosti a plochy (tlačítko s pravítkem v mapě). Body se
// přichytávají k právě kresleným prvkům JVF (viditelná vrstva + filtr prvků
// + changeset přepínače) — po každé změně těchto stavů je obnoví viewSync.
setupMeasure(
  olMap,
  () => displayedJvfFeatures(getCurrentJvfLayers()),
  (elementName) => getCurrentObjekty().find((ot) => ot.elementName === elementName)?.nazev || undefined,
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
setup3dToggle(olMap, () => getCurrentObjekty());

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
    showFeatures(getCurrentObjekty());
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

/** Tlačítka v hlavičce podle toho, jestli jsou načtená data (volá přestavba vieweru). */
function updateHeaderButtons(hasData: boolean): void {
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
}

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

// ── Map → panel: klik na prvek v mapě (2D / 3D) vybere prvek v „Přehledu prvků" ──
// Je-li panel zavřený, klik na prvek ho automaticky otevře (sjednocená otevírací
// logika s tlačítkem btn-features — DRY, R1).
function ensureFeaturesPanelOpen(): void {
  if (isFeaturesPanelVisible()) return;
  if (isPanelVisible()) hideErrors(); // mutual exclusion s error panelem
  showFeatures(getCurrentObjekty());
  btnFeatures.classList.add('active');
  track('features_panel', { via: 'map_click' });
}

// Prvky pod kurzorem ve 2D i 3D: najetí (kurzor, stavový řádek) a klik (výběr / karta).
setupPickInteraction({ olMap, ensureFeaturesPanelOpen });
