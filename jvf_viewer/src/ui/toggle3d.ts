import type Map from 'ol/Map.js';
import { track } from '../analytics.js';
import { isQuickClick } from '../viewer3d/quickClick.js';
import type { ObjektovyTyp } from 'jvf-parser';
import {
  initThreeScene,
  disposeThreeScene,
  resizeThreeScene,
  rebuildSceneGeometry,
  walk3d,
  zoom3d,
  rotate3d,
  resetThreeCamera,
  setPivot,
  pickPointFromClient,
  setThreeBackground,
  setUseSvgSymbols,
  getUseSvgSymbols,
  setTerrainVisible,
  isTerrainVisible,
  invalidateTerrainCache,
  setBasemap,
  getBasemap,
  setBasemapOpacity,
  refreshTerrainTexture,
  onTerrainLoadFailed,
  onContextLost,
  onContextRestored,
  requestThreeContextRestore,
} from '../viewer3d/threeScene.js';
import { showConfirm } from './confirmModal.js';
import { escapeHtml } from '../util/text.js';
import { getOverlayStates, subscribeOverlays } from '../state/overlays.js';
import { clearHighlight } from '../map/highlight.js';
import { reapplyActiveHighlight } from './errorPanel.js';
import { reapplyActiveFeatureHighlight } from './featuresPanel.js';
import {
  getBasemapChoice,
  getBasemapChoiceOpacity,
  subscribeBasemapChoice,
} from '../state/basemapChoice.js';

let is3dActive = false;
let currentZExaggeration = 1;

/**
 * Aplikuje volbu podkladu z levého panelu (sdílený stav basemapChoice)
 * na 3D texturu terénu. Volá se při změně volby/sytosti, při přepnutí
 * do 3D a po zapnutí terénu — scéna tak odpovídá panelu.
 *
 * @param autoEnableTerrain Zapnout terén automaticky, když je zvolený
 *   podklad a terén vypnutý. `true` jen při AKTIVNÍ změně volby uživatelem
 *   (klik v panelu během 3D) — samotné přepnutí do 3D terén nevnucuje,
 *   jinak by vstup do 3D vždy „rozsvítil" scénu světlou mapou.
 */
async function apply3dBasemapFromChoice(autoEnableTerrain: boolean): Promise<void> {
  if (!is3dActive) return;
  const kind = getBasemapChoice();
  // Změna jen sytosti (slider) — nepřenačítat texturu.
  if (kind === getBasemap()) {
    setBasemapOpacity(getBasemapChoiceOpacity());
    return;
  }
  if (kind !== 'none' && !isTerrainVisible() && !autoEnableTerrain) {
    // Terén je vypnutý a nejde o aktivní volbu — texturu nanést až poté,
    // co uživatel terén zapne (viz handler checkboxu Terén).
    return;
  }
  const spinner = document.getElementById('basemap-spinner');
  spinner?.removeAttribute('hidden');
  try {
    // Podklad se mapuje na povrch DMR — bez terénu není kam texturu
    // položit. Zapneme ho tedy automaticky (vč. synchronizace checkboxu).
    if (kind !== 'none' && !isTerrainVisible()) {
      await setTerrainVisible(true);
      track('terrain_load', { via: 'basemap' });
      syncTerrainButton();
    }
    setBasemapOpacity(getBasemapChoiceOpacity());
    await setBasemap(kind);
  } catch (err) {
    console.error('[basemap] načtení podkladu selhalo', err);
    alert(
      'Nepodařilo se načíst podkladovou mapu ČÚZK pro 3D terén:\n' +
      (err as Error).message
    );
    // 3D vrátíme na hypsometrii; volba v panelu zůstává (2D funguje dál).
    await setBasemap('none').catch(() => { /* už jen úklid */ });
  } finally {
    spinner?.setAttribute('hidden', '');
  }
}
/**
 * Promítne překryvy (DTM ČR, katastr) do 3D. Kreslí se na povrch terénu —
 * je-li některý zapnutý s výběrem a terén vypnutý, terén se zapne (stejně
 * jako u podkladu).
 */
async function apply3dOverlays(): Promise<void> {
  if (!is3dActive) return;
  const wantsOverlay = getOverlayStates().some((s) => s.isActive());
  const spinner = document.getElementById('basemap-spinner');
  spinner?.removeAttribute('hidden');
  try {
    if (wantsOverlay && !isTerrainVisible()) {
      await setTerrainVisible(true); // načte terén a nanese i překryvy
      track('terrain_load', { via: 'overlay' });
      syncTerrainButton();
    }
    // Pod překryvy patří podklad zvolený v panelu — při vstupu do 3D
    // s vypnutým terénem se nepřenesl, terén zapnul až překryv.
    const kind = getBasemapChoice();
    if (wantsOverlay && kind !== getBasemap()) {
      setBasemapOpacity(getBasemapChoiceOpacity());
      await setBasemap(kind); // nanese podklad i s překryvy
    } else {
      await refreshTerrainTexture();
    }
  } catch (err) {
    console.error('[překryv] přehoz na 3D terén selhal', err);
  } finally {
    spinner?.setAttribute('hidden', '');
  }
}

let currentObjekty: ObjektovyTyp[] = [];

/** Posluchači přepnutí 2D ↔ 3D (např. měření se při přepnutí ukončí). */
const viewModeListeners = new Set<(is3d: boolean) => void>();

export function onViewModeChange(listener: (is3d: boolean) => void): () => void {
  viewModeListeners.add(listener);
  return () => viewModeListeners.delete(listener);
}

function notifyViewMode(): void {
  for (const l of viewModeListeners) l(is3dActive);
}

export function getIs3dActive(): boolean {
  return is3dActive;
}
let resizeObserver: ResizeObserver | null = null;

/**
 * Vynutí resize 3D canvasu na aktuální velikost `#map-area`.
 *
 * Volá se z míst, kde se layout změní v synchronní cestě (např. otevření /
 * zavření postranního error panelu), protože `ResizeObserver` u některých
 * prohlížečů nestřílí spolehlivě, když se sourozenecký flex element
 * skryje/zobrazí přes `display: none`. No-op když 3D není aktivní.
 *
 * Double-rAF: první rAF nás dostane za style/layout fázi, druhý za paint —
 * teprve potom má `clientWidth` opravdu nové rozměry. Single rAF občas
 * vrací staré hodnoty (Chrome batchuje reflow).
 *
 * Canvas má v CSS `width/height: 100%` a `renderer.setSize(.., .., false)`
 * (ne-style mode), takže prohlížeč mu po reflowu sám přidělí cílovou
 * velikost. Atribut canvas.width/.height jen synchronizuje framebuffer
 * s display velikostí.
 */
export function notifyMapAreaResized(): void {
  if (!is3dActive) return;
  const canvas = document.getElementById('three-canvas') as HTMLCanvasElement | null;
  const mapArea = document.getElementById('map-area');
  if (!canvas || !mapArea) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!is3dActive) return;
      const w = mapArea.clientWidth;
      const h = mapArea.clientHeight;
      if (w === 0 || h === 0) return;
      canvas.width = w;
      canvas.height = h;
      resizeThreeScene(canvas);
    });
  });
}

/**
 * Reload 3D scene with new data. Called after JVF upload while the user is
 * already in 3D mode — without this, the scene keeps the empty state.
 * No-op when 3D is inactive.
 *
 * Terén: cache rasteru se invaliduje (jiný bbox = jiný terén). Pokud byl
 * zapnutý, po re-init scény se terén načte znovu pro nový bbox
 * (ensureTerrainLoaded v initThreeScene); selhání ohlásí `onTerrainLoadFailed`.
 */
export function reloadThreeSceneData(objekty: ObjektovyTyp[]): void {
  if (!is3dActive) return;
  currentObjekty = objekty;
  const canvas = document.getElementById('three-canvas') as HTMLCanvasElement | null;
  if (!canvas) return;
  invalidateTerrainCache();
  disposeThreeScene();
  const mapArea = document.getElementById('map-area');
  if (mapArea) {
    canvas.width = mapArea.clientWidth;
    canvas.height = mapArea.clientHeight;
  }
  initThreeScene(canvas, objekty, currentZExaggeration);
  // Spinner: pokud je terén zapnutý, fetch běží na pozadí; zobrazíme indikátor
  const terrainSpinner = document.getElementById('terrain-spinner') as HTMLElement | null;
  if (isTerrainVisible()) {
    // initThreeScene už spustil ensureTerrainLoaded (fire-and-forget)
    // Pro UX ukážeme spinner do dalšího requestu — bohužel bez promise handle
    // nemůžeme přesně vypnout. Řešení: krátká heuristika na 3 s, nebo nechat spinner off.
    // Pro prototyp vypínáme spinner okamžitě (uživatel pozná, že terén chvíli chybí).
    terrainSpinner?.setAttribute('hidden', '');
  }
}

export function setup3dToggle(
  olMap: Map,
  getObjekty: () => ObjektovyTyp[]
): void {
  const btn = document.getElementById('btn-3d') as HTMLButtonElement;
  const btn2d = document.getElementById('btn-view-2d') as HTMLButtonElement | null;
  const mapContainer = document.getElementById('map-container') as HTMLDivElement;
  const threeCanvas = document.getElementById('three-canvas') as HTMLCanvasElement;

  // Přepínač „2D | 3D" nad mapou: 3D přepíná tam i zpět, 2D vrací do mapy.
  btn.addEventListener('click', () => {
    if (is3dActive) {
      switchTo2d(olMap, mapContainer, threeCanvas);
    } else {
      currentObjekty = getObjekty();
      switchTo3d(mapContainer, threeCanvas, currentObjekty);
    }
  });
  btn2d?.addEventListener('click', () => {
    if (is3dActive) switchTo2d(olMap, mapContainer, threeCanvas);
  });

  // Přiblížení „+ | −" nad mapou: ve 2D o jeden stupeň mapy, ve 3D kamera
  // (stejně jako + / − v navigaci 3D).
  for (const [id, dir] of [['btn-zoom-in', 'in'], ['btn-zoom-out', 'out']] as const) {
    const zoomBtn = document.getElementById(id);
    let flashTimer: ReturnType<typeof setTimeout> | undefined;
    zoomBtn?.addEventListener('click', () => {
      // Krátké probliknutí aktivní barvou jako potvrzení kliku.
      zoomBtn.classList.add('is-flash');
      clearTimeout(flashTimer);
      flashTimer = setTimeout(() => zoomBtn.classList.remove('is-flash'), 250);
      if (is3dActive) {
        zoom3d(dir);
        return;
      }
      const view = olMap.getView();
      const zoom = view.getZoom();
      if (zoom !== undefined) view.animate({ zoom: zoom + (dir === 'in' ? 1 : -1), duration: 200 });
    });
  }

  // Collapse/expand bottom toolbars
  const toolbarsEl = document.getElementById('bottom-toolbars');
  const toggleBtn = document.getElementById('bottom-toolbars-toggle');
  toggleBtn?.addEventListener('click', () => {
    toolbarsEl?.classList.toggle('collapsed');
  });

  // Obecný přepínač světlý/tmavý režim (☀️/🌙 v hlavičce) — platí pro 3D
  // scénu i pro 2D mapu (pozadí #map-area viditelné pod vrstvami při
  // podkladu „Prázdná" a prosvítá při snížené sytosti podkladu): ve světlém
  // motivu bílé, v tmavém černé. Ikona ukazuje režim, NA který se přepne.
  const BG_COLORS: Record<string, string> = {
    dark: '#000000',
    light: '#ffffff',
  };
  const mapArea = document.getElementById('map-area') as HTMLElement | null;
  const themeBtn = document.getElementById('btn-theme') as HTMLButtonElement | null;

  function applyTheme(theme: 'light' | 'dark'): void {
    // Motiv celé aplikace (tokeny M3 v m3.css podle `data-theme` na <html>).
    document.documentElement.dataset['theme'] = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute(
      'content',
      theme === 'light' ? '#ededf4' : '#1e1f25',
    );
    setThreeBackground(BG_COLORS[theme]!);
    if (mapArea) mapArea.style.background = BG_COLORS[theme]!;
    if (themeBtn) {
      themeBtn.dataset['theme'] = theme;
      const icon = themeBtn.querySelector('.material-symbols-outlined');
      if (icon) icon.textContent = theme === 'light' ? 'dark_mode' : 'light_mode';
      themeBtn.title = theme === 'light'
        ? 'Přepnout na tmavý motiv (aplikace, 2D mapa i 3D scéna)'
        : 'Přepnout na světlý motiv (aplikace, 2D mapa i 3D scéna)';
      themeBtn.setAttribute('aria-label', themeBtn.title);
    }
  }

  themeBtn?.addEventListener('click', () => {
    const next = themeBtn.dataset['theme'] === 'light' ? 'dark' : 'light';
    applyTheme(next);
    track('theme_change', { theme: next });
  });

  // Aplikovat výchozí (světlý) režim hned při startu — i ve 2D.
  applyTheme((themeBtn?.dataset['theme'] as 'light' | 'dark') ?? 'light');

  // SVG symboly toggle (jen 3D)
  const svgCheckbox = document.getElementById('toggle-svg-symbols') as HTMLInputElement | null;
  if (svgCheckbox) {
    svgCheckbox.checked = getUseSvgSymbols();
    svgCheckbox.addEventListener('change', () => {
      setUseSvgSymbols(svgCheckbox.checked);
      if (svgCheckbox.checked) track('svg_symbols', {});
    });
  }

  // Terén (ČÚZK DMR5G) — tlačítko „Terén" nad mapou (jen 3D); zapnutý
  // terén = aktivní barva textu jako u překryvů.
  const terrainBtn = document.getElementById('btn-terrain') as HTMLButtonElement | null;
  const terrainSpinner = document.getElementById('terrain-spinner') as HTMLElement | null;
  if (terrainBtn) {
    syncTerrainButton();
    terrainBtn.addEventListener('click', async () => {
      if (terrainBtn.disabled) return;
      if (!isTerrainVisible()) {
        terrainSpinner?.removeAttribute('hidden');
        terrainBtn.disabled = true;
        try {
          await setTerrainVisible(true);
          track('terrain_load', { via: 'toggle' });
          syncTerrainButton();
          // Po zapnutí terénu nanést podklad zvolený v levém panelu.
          await apply3dBasemapFromChoice(false);
        } catch (err) {
          console.error('[terrain] načtení selhalo', err);
          alert(
            'Nepodařilo se načíst terén z ČÚZK DMR5G:\n' +
            (err as Error).message
          );
          // Zachovat konzistenci stavu v threeScene
          void setTerrainVisible(false);
        } finally {
          terrainSpinner?.setAttribute('hidden', '');
          terrainBtn.disabled = false;
          syncTerrainButton();
        }
      } else {
        await setTerrainVisible(false);
        syncTerrainButton();
      }
    });
  }

  // Automatické načtení terénu po startu scény (terén zapnutý z dřívějška,
  // nový soubor ve 3D) selhalo — terén je vypnutý: srovnat tlačítko a ohlásit
  // stejným textem jako u ručního zapnutí (dialog, ne `alert` — běží na pozadí).
  onTerrainLoadFailed((err) => {
    terrainSpinner?.setAttribute('hidden', '');
    syncTerrainButton();
    void showConfirm({
      title: 'Terén se nepodařilo načíst',
      bodyHtml: `<p>Nepodařilo se načíst terén z ČÚZK DMR5G:</p><p>${escapeHtml(err instanceof Error ? err.message : String(err))}</p>`,
      buttons: [{ label: 'Rozumím', variant: 'primary' }],
    });
  });

  // Ztráta WebGL kontextu (R9): plátno je černé — nabídnout návrat do 2D,
  // nebo obnovení 3D. Obnova kontextu (vyžádaná, nebo od prohlížeče) postaví
  // scénu znovu stejně jako nový soubor ve 3D. O obnovu se žádá i při návratu
  // do 2D — plátno je sdílené a další vstup do 3D potřebuje živý kontext.
  onContextLost(() => {
    void showConfirm({
      title: '3D zobrazení se přerušilo',
      bodyHtml: '<p>3D zobrazení se přerušilo (grafická karta uvolnila prostředky).</p>',
      buttons: [{ label: 'Zpět do 2D' }, { label: 'Obnovit 3D', variant: 'primary' }],
    }).then((choice) => {
      requestThreeContextRestore();
      if (choice === 'Zpět do 2D' && is3dActive) switchTo2d(olMap, mapContainer, threeCanvas);
    });
  });
  onContextRestored(() => {
    if (is3dActive) reloadThreeSceneData(currentObjekty);
  });

  // Podklad na terénu (ČÚZK ZM / Ortofoto jako textura na DMR): volbu i
  // sytost řídí sdílený stav basemapChoice z levého panelu (jeden zdroj
  // pravdy pro 2D vrstvy i 3D texturu) — tady jsme jen konzument.
  subscribeBasemapChoice(() => {
    // Aktivní volba uživatele → smí automaticky zapnout terén.
    void apply3dBasemapFromChoice(true);
  });

  // Překryvy ve 3D = přehoz přes terén. Změny (výběr, sytost) se
  // slučují s krátkým zpožděním, ať posuvník nepřeskládává texturu
  // při každém pohybu.
  let overlayTimer: ReturnType<typeof setTimeout> | null = null;
  subscribeOverlays(() => {
    if (!is3dActive) return;
    if (overlayTimer) clearTimeout(overlayTimer);
    overlayTimer = setTimeout(() => {
      overlayTimer = null;
      void apply3dOverlays();
    }, 250);
  });

  // Z exaggeration buttons
  const exaggerationBtns = document.querySelectorAll<HTMLButtonElement>('.btn-z-exag');
  exaggerationBtns.forEach((exBtn) => {
    exBtn.addEventListener('click', () => {
      const value = Number(exBtn.dataset['exag'] ?? 1);
      currentZExaggeration = value;

      exaggerationBtns.forEach((b) => b.classList.remove('active'));
      exBtn.classList.add('active');

      // Rebuild geometry with new exaggeration — camera stays
      if (is3dActive) {
        rebuildSceneGeometry(currentZExaggeration);
      }
    });
  });

  // 3D navigation buttons (walk / zoom / rotate / set-pivot / reset)
  const navBtns = document.querySelectorAll<HTMLButtonElement>('.btn-nav3d');
  const setPivotBtn = document.querySelector<HTMLButtonElement>('[data-nav="set-pivot"]');
  const threeCanvasEl = document.getElementById('three-canvas') as HTMLCanvasElement;

  navBtns.forEach((navBtn) => {
    navBtn.addEventListener('click', () => {
      if (!is3dActive) return;
      const action = navBtn.dataset['nav'] ?? '';
      switch (action) {
        case 'walk-forward': walk3d('forward'); break;
        case 'walk-back':    walk3d('back'); break;
        case 'walk-left':    walk3d('left'); break;
        case 'walk-right':   walk3d('right'); break;
        case 'walk-up':      walk3d('up'); break;
        case 'walk-down':    walk3d('down'); break;
        case 'zoom-in':      zoom3d('in'); break;
        case 'zoom-out':     zoom3d('out'); break;
        case 'rot-left':     rotate3d('yaw-left'); break;
        case 'rot-right':    rotate3d('yaw-right'); break;
        case 'tilt-up':      rotate3d('tilt-up'); break;
        case 'tilt-down':    rotate3d('tilt-down'); break;
        case 'reset':        resetThreeCamera(); break;
        case 'set-pivot':    togglePivotMode(); break;
      }
    });
  });

  // Pivot mode — jednorázový click na scénu nastaví nový střed otáčení.
  let pivotMode = false;
  function togglePivotMode(): void {
    pivotMode = !pivotMode;
    setPivotBtn?.classList.toggle('active', pivotMode);
    if (threeCanvasEl) threeCanvasEl.style.cursor = pivotMode ? 'crosshair' : 'grab';
  }

  threeCanvasEl?.addEventListener('click', (e) => {
    if (!is3dActive || !pivotMode) return;
    if (!isQuickClick(e)) return; // tažení / posun scény není klik
    const pt = pickPointFromClient(e.clientX, e.clientY);
    if (pt) setPivot(pt.x, pt.y, pt.z);
    togglePivotMode(); // vypni režim
  });

  // Mapa klávesa → data-nav akce (pro vizuální feedback + akci)
  const keyToNav: Record<string, string> = {
    'w': 'walk-forward', 'arrowup': 'walk-forward',
    's': 'walk-back',    'arrowdown': 'walk-back',
    'a': 'walk-left',    'arrowleft': 'walk-left',
    'd': 'walk-right',   'arrowright': 'walk-right',
    'q': 'walk-up',
    'e': 'walk-down',
    '+': 'zoom-in',      '=': 'zoom-in',
    '-': 'zoom-out',     '_': 'zoom-out',
    'r': 'reset',
  };

  function runAction(action: string): void {
    switch (action) {
      case 'walk-forward': walk3d('forward'); break;
      case 'walk-back':    walk3d('back'); break;
      case 'walk-left':    walk3d('left'); break;
      case 'walk-right':   walk3d('right'); break;
      case 'walk-up':      walk3d('up'); break;
      case 'walk-down':    walk3d('down'); break;
      case 'zoom-in':      zoom3d('in'); break;
      case 'zoom-out':     zoom3d('out'); break;
      case 'reset':        resetThreeCamera(); break;
    }
  }

  const heldKeys = new Set<string>();

  window.addEventListener('keydown', (e) => {
    if (!is3dActive) return;
    const tag = (e.target as HTMLElement | null)?.tagName ?? '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    const key = e.key.toLowerCase();
    const action = keyToNav[key];
    if (!action) return;
    e.preventDefault();
    runAction(action);
    if (!heldKeys.has(key)) {
      heldKeys.add(key);
      document.querySelector<HTMLButtonElement>(`[data-nav="${action}"]`)?.classList.add('key-pressed');
    }
  });

  window.addEventListener('keyup', (e) => {
    const key = e.key.toLowerCase();
    if (!heldKeys.has(key)) return;
    heldKeys.delete(key);
    const action = keyToNav[key];
    if (!action) return;
    // Pokud je ještě držena jiná klávesa pro stejnou akci, nech highlight
    const stillHeld = Object.entries(keyToNav).some(([k, a]) => a === action && heldKeys.has(k));
    if (!stillHeld) {
      document.querySelector<HTMLButtonElement>(`[data-nav="${action}"]`)?.classList.remove('key-pressed');
    }
  });

  // Když ztratíme focus (Alt+Tab apod.), uvolni všechny highlighty
  window.addEventListener('blur', () => {
    heldKeys.clear();
    document.querySelectorAll('.btn-nav3d.key-pressed').forEach((b) => b.classList.remove('key-pressed'));
  });
}

/** Tlačítko „Terén" nad mapou podle stavu terénu ve 3D scéně. */
function syncTerrainButton(): void {
  const terrainBtn = document.getElementById('btn-terrain');
  const on = isTerrainVisible();
  terrainBtn?.classList.toggle('is-on', on);
  terrainBtn?.setAttribute('aria-pressed', String(on));
}

/** Přepínač „2D | 3D" nad mapou a tlačítko „Terén" (jen ve 3D) podle pohledu. */
function syncViewControls(): void {
  for (const [id, active] of [['btn-view-2d', !is3dActive], ['btn-3d', is3dActive]] as const) {
    const b = document.getElementById(id);
    b?.classList.toggle('active', active);
    b?.setAttribute('aria-pressed', String(active));
  }
  const terrainControl = document.getElementById('terrain-control');
  if (terrainControl) terrainControl.hidden = !is3dActive;
  syncTerrainButton();
}

function switchTo3d(
  mapContainer: HTMLDivElement,
  canvas: HTMLCanvasElement,
  objekty: ObjektovyTyp[]
): void {
  is3dActive = true;
  notifyViewMode();
  syncViewControls();

  // 2D highlight přestává být viditelný (mapa je skrytá); 3D highlight
  // znovu aplikujeme níže po inicializaci scény.
  clearHighlight();

  mapContainer.style.display = 'none';
  canvas.style.display = 'block';

  // Show bottom toolbars (3D nav + z-exaggeration)
  const toolbar = document.getElementById('bottom-toolbars');
  if (toolbar) toolbar.style.display = 'flex';

  // Show 3D-only options in the layer panel
  const threeOpts = document.getElementById('three-options-section');
  if (threeOpts) threeOpts.style.display = '';

  // Ensure canvas fills the map-area
  const mapArea = document.getElementById('map-area')!;
  canvas.width = mapArea.clientWidth;
  canvas.height = mapArea.clientHeight;

  initThreeScene(canvas, objekty, currentZExaggeration);

  resizeObserver = new ResizeObserver(() => {
    canvas.width = mapArea.clientWidth;
    canvas.height = mapArea.clientHeight;
    resizeThreeScene(canvas);
  });
  resizeObserver.observe(mapArea);

  // Přenést výběr z 2D → 3D (highlight + zoom na objekt)
  reapplyActiveHighlight();
  reapplyActiveFeatureHighlight();

  // Promítnout volbu podkladu z levého panelu do 3D (textura na terénu) —
  // jen pokud je terén zapnutý; vstup do 3D ho sám nezapíná.
  void apply3dBasemapFromChoice(false);
  // Zapnutý překryv si uživatel vybral sám → přehodit přes terén hned
  // (terén se případně zapne).
  if (getOverlayStates().some((s) => s.isActive())) {
    void apply3dOverlays();
  }
}

function switchTo2d(
  olMap: Map,
  mapContainer: HTMLDivElement,
  canvas: HTMLCanvasElement
): void {
  is3dActive = false;
  notifyViewMode();
  syncViewControls();

  if (resizeObserver) {
    resizeObserver.disconnect();
    resizeObserver = null;
  }

  disposeThreeScene();

  // Hide bottom toolbars
  const toolbar = document.getElementById('bottom-toolbars');
  if (toolbar) toolbar.style.display = 'none';

  // Hide 3D-only options in the layer panel
  const threeOpts = document.getElementById('three-options-section');
  if (threeOpts) threeOpts.style.display = 'none';

  canvas.style.display = 'none';
  mapContainer.style.display = 'block';

  // Trigger OL map to update its size, then reapply selection (3D → 2D).
  // OL vyžaduje platnou velikost viewportu, jinak by zoom/fit selhal.
  setTimeout(() => {
    olMap.updateSize();
    reapplyActiveHighlight();
    reapplyActiveFeatureHighlight();
  }, 50);
}
