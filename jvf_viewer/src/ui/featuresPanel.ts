import type { ObjektovyTyp } from 'jvf-parser';
import type { JvfVectorLayer } from '../map/jvfLayers.js';
import { notifyMapAreaResized } from '../viewer3d/canvasResize.js';
import { clearAllHighlights, highlightRef } from '../view/highlight.js';
import { clearSelection, setSelection } from '../state/selection.js';
import { findZaznamByRef } from '../state/zaznamId.js';
import { scrollIntoViewFast } from '../util/scroll.js';
import { compareContentParts } from '../state/contentParts.js';
import { subscribeLayerVisibility } from '../state/layerVisibility.js';
import { attachSearchClear, normalizeSearch } from './searchField.js';
import { searchMatcher } from '../state/featureListLogic.js';
import {
  clearAttributeFilter,
  countFilteredRecords,
  getContentPartFilter,
  isAttributeVisible,
  isFeatureFilterActive,
  setContentPartFilter,
  isProjectVisible,
  matchesFeatureFilter,
  resolveLevelKey,
  setLevelVisible,
  setProjectVisible,
  subscribeFeatureFilter,
} from '../state/featureFilter.js';
import { resolveProjectKey } from '../state/projects.js';
import { initAttributeFilter, renderAttributeFilter, setAttributeFilterData } from './attributeFilter.js';
import { plural } from '../util/text.js';
import {
  matchesFilter,
  renderContentFilterChips,
  renderLevelChips,
  renderProjectChips,
} from './featureFilterChips.js';
import {
  activeTarget,
  expandedGroups,
  expandedRecords,
  groupKey,
  initFeatureList,
  recordKey,
  renderRows,
  setActiveRow,
  showRowDetail,
} from './featureList.js';

// ── DOM refs ──────────────────────────────────────────────────────────────────
const panel        = document.getElementById('features-panel')         as HTMLElement;
const resizeHandle = document.getElementById('features-panel-resize')  as HTMLElement;
const list         = document.getElementById('features-list')          as HTMLDivElement;
const summaryEl    = document.getElementById('features-summary')       as HTMLDivElement;
const searchInput  = document.getElementById('features-search')        as HTMLInputElement;
const levelFilterEl = document.getElementById('features-level-filter') as HTMLDivElement;
const projectFilterEl = document.getElementById('features-project-filter') as HTMLDivElement;
const filtersEl    = panel.querySelector('.features-filters')          as HTMLDivElement;
const filterBadgeEl = document.getElementById('features-filter-badge') as HTMLElement | null;

// ── State ─────────────────────────────────────────────────────────────────────
let currentObjekty: ObjektovyTyp[] = [];
let currentSearch = '';
let onHideCallback: (() => void) | null = null;
/** Prodleva hledání: seznam se překreslí až po pauze v psaní. */
const SEARCH_DEBOUNCE_MS = 150;
let searchTimer: ReturnType<typeof setTimeout> | null = null;

// Seznam (ui/featureList.ts) kreslí do `list` data a hledání panelu.
initFeatureList({ list, getObjekty: () => currentObjekty, getSearch: () => currentSearch });

/** Hledání z pole do seznamu (překreslí ho, jen když se dotaz změnil). */
function applySearch(): void {
  const next = searchInput.value.trim();
  if (next === currentSearch) return;
  currentSearch = next;
  renderRows();
}

/**
 * Rozepsané hledání (čeká na prodlevu) převezme hned, bez překreslení.
 * Vrací `true`, pokud se tím dotaz změnil (seznam je pak potřeba překreslit).
 */
function takePendingSearch(): boolean {
  if (searchTimer === null) return false;
  clearTimeout(searchTimer);
  searchTimer = null;
  const next = searchInput.value.trim();
  if (next === currentSearch) return false;
  currentSearch = next;
  return true;
}

// ── Summary ───────────────────────────────────────────────────────────────────
function renderSummary(): void {
  const totalTypes = currentObjekty.length;
  const totalRecords = currentObjekty.reduce((sum, ot) => sum + ot.zaznamy.length, 0);
  if (totalTypes === 0) {
    summaryEl.textContent = 'Žádná data.';
    summaryEl.className = 'features-summary summary-empty';
    return;
  }
  const typy = (n: number): string => plural(n, 'typ', 'typy', 'typů');
  const zaznamu = (n: number): string => plural(n, 'záznam', 'záznamy', 'záznamů');
  const currentFilter = getContentPartFilter();
  if (!isFeatureFilterActive()) {
    summaryEl.textContent = `${totalTypes} ${typy(totalTypes)}, ${totalRecords} ${zaznamu(totalRecords)}`;
  } else {
    // Aktivní filtr (část, úroveň, projekt, atribut) → počty ve filtru „z celkem".
    const shownTypes = currentObjekty.filter((ot) => matchesFilter(ot) && ot.zaznamy.some(matchesFeatureFilter)).length;
    const shownRecords = countFilteredRecords(currentObjekty);
    const prefix = currentFilter.size > 0 ? `${[...currentFilter].sort(compareContentParts).join(' + ')}: ` : '';
    summaryEl.textContent =
      `${prefix}${shownTypes} z ${totalTypes} ${typy(totalTypes)}, ` +
      `${shownRecords} z ${totalRecords} ${zaznamu(totalRecords)}`;
  }
  summaryEl.className = 'features-summary summary-ok';
}

/**
 * Vrátí zvýraznění v mapě na prvek vybraný v panelu — **bez zoomu** (nic
 * vybráno → zvýraznění zruší). Pro dočasná zvýraznění, např. při najetí na
 * řádek výběrové karty „Prvky v tomto místě".
 */
export function restoreActiveHighlight(): void {
  const target = activeTarget();
  if (!target || !highlightRef(target, { zoom: false })) clearAllHighlights();
}

// ── Panel open/close ──────────────────────────────────────────────────────────
export function showFeatures(objekty: ObjektovyTyp[]): void {
  currentObjekty = objekty;
  setAttributeFilterData(objekty);
  if (!expandedGroups.size && objekty.length > 0 && objekty.length <= 8) {
    // Auto-expand u malých souborů
    for (const ot of objekty) expandedGroups.add(groupKey(ot));
  }
  renderContentFilterChips(filtersEl, currentObjekty);
  renderSummary();
  renderLevelChips(levelFilterEl, currentObjekty);
  renderProjectChips(projectFilterEl);
  renderAttributeFilter();
  renderRows();
  panel.style.display = '';
  notifyMapAreaResized();
}

export function hideFeatures(): void {
  // Fokus v panelu (Esc v seznamu, křížek) by se zavřením ztratil — vrátit
  // ho na tlačítko „Přehled prvků“, které panel otevírá.
  const hadFocus = panel.contains(document.activeElement);
  panel.style.display = 'none';
  clearAllHighlights();
  setActiveRow(null);
  clearSelection('features');
  onHideCallback?.();
  notifyMapAreaResized();
  if (hadFocus) document.getElementById('btn-features')?.focus();
}

export function isFeaturesPanelVisible(): boolean {
  return panel.style.display !== 'none';
}

/**
 * Vyber prvek z mapy v panelu — rozbalí příslušnou grupu, najde řádek,
 * zobrazí detail, scrollne do view a označí jako aktivní. Volá se z map
 * click handlerů (2D / 3D), aby uživatel viděl atributy klikutého objektu.
 *
 * Nemění highlight v mapě — předpokládá se, že volající (map handler) si
 * highlight řeší sám. Pokud panel není viditelný, no-op.
 */
export function selectFeatureInPanel(elementName: string, objectId: string): void {
  if (!isFeaturesPanelVisible()) return;
  if (!objectId) return;

  const key = recordKey(elementName, objectId);
  expandedRecords.add(key);

  // Najít objektový typ obsahující záznam — při více projektech může
  // existovat víc typů se stejným elementName; rozhoduje shoda objectId
  // (ten je kvalifikovaný projektem).
  const found = findZaznamByRef(currentObjekty, elementName, objectId);

  // Seznam se překresluje jen tehdy, když se musí změnit jeho obsah (sbalená
  // skupina, filtr, hledání). Jinak stačí přesunout označení — překreslení
  // velkého seznamu (stovky řádků s detaily) zdrží odezvu kliku o ~0,1 s.
  let needsRender = false;

  // Zajistit, že daná grupa je rozbalená
  const gKey = found ? groupKey(found.ot) : elementName;
  if (!expandedGroups.has(gKey)) {
    expandedGroups.add(gKey);
    needsRender = true;
  }

  // Rozepsané hledání (čeká na prodlevu) platí hned — níž se podle něj rozhoduje.
  if (takePendingSearch()) needsRender = true;

  // Pokud filtr / search skryje typ, zruš filtr (uživatel klikl, chce vidět)
  if (found) {
    const { ot, zaznam: z } = found;
    if (!matchesFilter(ot)) {
      setContentPartFilter([]);
      needsRender = true;
    }
    if (currentSearch) {
      // Zkontroluj, jestli se objekt projde aktuálním filtrem; pokud ne, vyčisti
      if (!searchMatcher(ot, normalizeSearch(currentSearch))(z)) {
        currentSearch = '';
        searchInput.value = '';
        needsRender = true;
      }
    }
    // Pokud je záznam skrytý filtrem prvků (úroveň / projekt), zviditelni
    // jeho hodnoty — uživatel na prvek klikl, chce ho vidět (stejná logika
    // jako u search).
    if (!matchesFeatureFilter(z)) {
      setLevelVisible(resolveLevelKey(z), true);
      const projectKey = resolveProjectKey(z);
      if (projectKey && !isProjectVisible(projectKey)) {
        setProjectVisible(projectKey, true);
      }
      if (!isAttributeVisible(z.attributes)) clearAttributeFilter();
      needsRender = true;
    }
  }

  // Aktualizovat výběr před renderem, aby renderRows nastavil active class
  setSelection({ elementName, objectId, source: 'features' });

  const rowSelector =
    `.feature-row[data-element="${CSS.escape(elementName)}"][data-id="${CSS.escape(objectId)}"]`;
  // Rychlá cesta: řádek už v seznamu je — jen přesunout označení.
  let row = needsRender ? null : list.querySelector<HTMLElement>(rowSelector);
  if (!row) {
    renderRows();
    row = list.querySelector<HTMLElement>(rowSelector);
  }

  if (row) {
    // Označení + zastávka tabulátoru; fokus zůstává v mapě.
    setActiveRow(row);
    // Detail rozbalit
    showRowDetail(row);
    // Vybraný řádek nahoru seznamu, hned pod přišpendlenou hlavičku své
    // kategorie (ta by ho jinak zakryla); detail se rozbalí pod ním.
    // Vlastní animace max 300 ms (smooth scrollIntoView trval přes sekundu).
    let header = row.previousElementSibling;
    while (header && !header.classList.contains('feature-group-header')) {
      header = header.previousElementSibling;
    }
    scrollIntoViewFast(list, row, {
      align: 'start',
      offsetTop: (header as HTMLElement | null)?.offsetHeight ?? 0,
    });
  }
}

// ── Init ──────────────────────────────────────────────────────────────────────
export function initFeaturesPanel(
  getLayers: () => JvfVectorLayer[],
  opts: { onHide?: () => void } = {},
): void {
  onHideCallback = opts.onHide ?? null;

  // Výběr po přepnutí 2D ↔ 3D obnovuje view/viewSync.ts ze state/selection.
  initAttributeFilter(getLayers);

  // Escape — zavřít
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isFeaturesPanelVisible()) hideFeatures();
  });

  // Search
  // Seznam se překreslí až po prodlevě v psaní (`SEARCH_DEBOUNCE_MS`) —
  // překreslení velké skupiny trvá desítky ms a každý stisk by psaní brzdil.
  // Vymazání (křížek, prázdné pole) platí hned.
  attachSearchClear(searchInput);
  searchInput.addEventListener('input', () => {
    if (searchTimer !== null) clearTimeout(searchTimer);
    searchTimer = null;
    if (searchInput.value.trim() === '') {
      applySearch();
      return;
    }
    searchTimer = setTimeout(() => {
      searchTimer = null;
      applySearch();
    }, SEARCH_DEBOUNCE_MS);
  });

  // Panel překresluje jen sám sebe — do 2D mapy a 3D scény stav propisuje
  // view/viewSync.ts.
  // Viditelnost vrstev (panel vrstev / oko u kategorie) → hlavičky a řádky.
  subscribeLayerVisibility(() => {
    if (isFeaturesPanelVisible()) renderRows();
  });

  // Filtr prvků (obsahová část, úroveň umístění, projekt, atribut) → čipy,
  // souhrn a tabulka.
  subscribeFeatureFilter(() => {
    // Odznak na tlačítku „Přehled prvků“ — filtr je aktivní, i když je panel zavřený.
    const active = isFeatureFilterActive();
    if (filterBadgeEl) filterBadgeEl.hidden = !active;
    renderContentFilterChips(filtersEl, currentObjekty);
    renderSummary();
    renderLevelChips(levelFilterEl, currentObjekty);
    renderProjectChips(projectFilterEl);
    renderAttributeFilter();
    renderRows();
  });

  // Klik na row detail vnitřek by neměl zavírat
  list.addEventListener('click', (e) => {
    const target = e.target as HTMLElement;
    if (target.closest('.feature-detail')) {
      e.stopPropagation();
    }
  });

  // Resize handle — drag levou hranu
  resizeHandle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = panel.offsetWidth;

    function onMove(ev: MouseEvent): void {
      const delta = startX - ev.clientX;
      const newWidth = Math.max(280, Math.min(window.innerWidth * 0.6, startWidth + delta));
      panel.style.width = `${newWidth}px`;
    }
    function onUp(): void {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });
}
