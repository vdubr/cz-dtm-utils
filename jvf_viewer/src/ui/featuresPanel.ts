import type { ObjektovyTyp, ZaznamObjektu, ZapisObjektuType } from 'jvf-parser';
import { labelForAttribute } from 'jvf-parser';
import { getActiveVersion } from '../state/activeVersion.js';
import type OlMap from 'ol/Map.js';
import type { JvfVectorLayer } from '../map/jvfLayers.js';
import { findFeature } from '../map/jvfLayers.js';
import { highlightFeature, clearHighlight, zoomToFeature } from '../map/highlight.js';
import { highlightThreeFeature, clearThreeHighlight, zoomToThreeFeature, applyFeatureFilter } from '../viewer3d/threeScene.js';
import { getIs3dActive, notifyMapAreaResized } from './toggle3d.js';
import { dtmIdOf, findZaznamByRef, resolveZaznamId } from '../state/zaznamId.js';
import { scrollIntoViewFast } from '../util/scroll.js';
import { compareContentParts, contentPartTitle } from '../state/contentParts.js';
import { isLayerVisible, subscribeLayerVisibility, toggleLayerVisible } from '../state/layerVisibility.js';
import { attachSearchClear, matchesSearch as matchesQuery, normalizeSearch } from './searchField.js';
import { buildLegendSwatchFor } from './symbolSwatch.js';
import { track } from '../analytics.js';
import {
  LEVEL_NONE,
  clearAttributeFilter,
  countFilteredRecords,
  getContentPartFilter,
  isAttributeVisible,
  isFeatureFilterActive,
  isContentPartVisible,
  setContentPartFilter,
  isLevelVisible,
  isProjectVisible,
  levelKeyLabel,
  matchesFeatureFilter,
  resolveLevelKey,
  setLevelVisible,
  setProjectVisible,
  subscribeFeatureFilter,
  type LevelKey,
} from '../state/featureFilter.js';
import {
  getProject,
  getProjects,
  isMultiProject,
  resolveLayerKey,
  resolveProjectKey,
} from '../state/projects.js';
import { buildPartLabel } from './partLabel.js';
import { initAttributeFilter, renderAttributeFilter, setAttributeFilterData } from './attributeFilter.js';
import { plural } from '../util/text.js';

/** Filtr obsahové části: `'all'` nebo kód části (ZPS, ZPSUDM, ZDT, …). */
type ContentFilter = 'all' | string;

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
let activeRow: HTMLElement | null = null;
let activeTarget: { elementName: string; objectId: string } | null = null;
let getJvfLayers: (() => JvfVectorLayer[]) | null = null;
let olMap: OlMap | null = null;
let onHideCallback: (() => void) | null = null;
const expandedGroups = new Set<string>();
const expandedRecords = new Set<string>();

// ── Utils ─────────────────────────────────────────────────────────────────────
function recordKey(elementName: string, objectId: string): string {
  return `${elementName}::${objectId}`;
}

/**
 * Klíč skupiny v seznamu — elementName kvalifikovaný projektem, aby při
 * více projektech šly skupiny stejného typu rozbalovat nezávisle.
 * Při jednom projektu je klíč čistý elementName (beze změny chování).
 */
function groupKey(ot: ObjektovyTyp): string {
  const projectId = isMultiProject() ? resolveProjectKey(ot) : null;
  return projectId ? `${projectId}:${ot.elementName}` : ot.elementName;
}

function zapisLabel(z: ZapisObjektuType): { label: string; cls: string } {
  switch (z) {
    case 'i': return { label: 'I', cls: 'zapis-i' };
    case 'u': return { label: 'U', cls: 'zapis-u' };
    case 'd': return { label: 'D', cls: 'zapis-d' };
    default:  return { label: 'R', cls: 'zapis-r' };
  }
}

/** Prochází typ filtrem obsahové části (společný stav s 2D a 3D)? */
function matchesFilter(ot: ObjektovyTyp): boolean {
  return isContentPartVisible(String(ot.obsahovaCast));
}

/**
 * Predikát fulltextu pro záznamy typu `ot` — dotaz (`currentSearch`) se
 * normalizuje jednou za render a název / element typu jednou za typ, ne
 * pro každý záznam.
 */
function searchMatcher(ot: ObjektovyTyp, query = normalizeSearch(currentSearch)): (z: ZaznamObjektu) => boolean {
  if (!query) return () => true;
  if (matchesQuery(query, ot.nazev, ot.elementName)) return () => true;
  return (z) => matchesQuery(query, z.commonAttributes?.id);
}

// ── Filtr úrovní umístění (LEVEL) ─────────────────────────────────────────────

/**
 * Zjistí úrovně umístění přítomné v datech, seřazené vzestupně; skupina
 * „bez úrovně" (`LEVEL_NONE`) je vždy poslední.
 */
function collectPresentLevelKeys(objekty: ObjektovyTyp[]): LevelKey[] {
  const present = new Set<LevelKey>();
  for (const ot of objekty) {
    for (const z of ot.zaznamy) present.add(resolveLevelKey(z));
  }
  const numeric = [...present]
    .filter((k) => k !== LEVEL_NONE)
    .sort((a, b) => Number(a) - Number(b));
  if (present.has(LEVEL_NONE)) numeric.push(LEVEL_NONE);
  return numeric;
}

/**
 * Vykreslí chips filtru úrovní umístění podle aktuálních dat. Řádek je
 * vidět vždy, když jsou data (i s jedinou úrovní — jednotné ovládání ve
 * všech režimech, uživatel vidí, na jaké úrovni data jsou). Aktivní chip =
 * úroveň viditelná; klik přepíná.
 * Filtr se promítá do tabulky, 2D mapy i 3D scény (viz subscribe
 * v `initFeaturesPanel`).
 */
function renderLevelChips(): void {
  const keys = collectPresentLevelKeys(currentObjekty);
  if (keys.length === 0) {
    levelFilterEl.style.display = 'none';
    levelFilterEl.innerHTML = '';
    return;
  }
  levelFilterEl.style.display = '';
  levelFilterEl.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'features-level-label';
  label.textContent = 'Úroveň:';
  levelFilterEl.appendChild(label);

  for (const key of keys) {
    const chip = document.createElement('button');
    const visible = isLevelVisible(key);
    chip.className = `level-chip${visible ? ' active' : ''}`;
    chip.textContent = levelKeyLabel(key);
    chip.title = key === LEVEL_NONE
      ? 'Záznamy bez atributu úrovně umístění'
      : `Úroveň umístění ${levelKeyLabel(key)} (UrovenUmisteniObjektuZPS/TI/DI)`;
    chip.addEventListener('click', () => {
      setLevelVisible(key, !isLevelVisible(key));
    });
    levelFilterEl.appendChild(chip);
  }
}

// ── Filtr projektů ────────────────────────────────────────────────────────────

/**
 * Vykreslí chips filtru projektů — zobrazí se jen při ≥2 načtených
 * projektech (stejný vzor jako level chips). Aktivní chip = projekt
 * viditelný; klik přepíná. Filtr se promítá do tabulky, 2D mapy i 3D
 * scény přes `state/featureFilter.ts` (dimenze projekt).
 */
function renderProjectChips(): void {
  const projects = getProjects();
  if (!isMultiProject()) {
    projectFilterEl.style.display = 'none';
    projectFilterEl.innerHTML = '';
    return;
  }
  projectFilterEl.style.display = '';
  projectFilterEl.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'features-level-label';
  label.textContent = 'Projekt:';
  projectFilterEl.appendChild(label);

  for (const project of projects) {
    const chip = document.createElement('button');
    const visible = isProjectVisible(project.id);
    chip.className = `level-chip project-chip${visible ? ' active' : ''}`;
    chip.title = `Zobrazit / skrýt prvky projektu „${project.nazev}"`;

    const dot = document.createElement('span');
    dot.className = 'project-dot';
    dot.style.background = project.color;

    const nameEl = document.createElement('span');
    nameEl.className = 'project-chip-name';
    nameEl.textContent = project.nazev;

    chip.append(dot, nameEl);
    chip.addEventListener('click', () => {
      setProjectVisible(project.id, !isProjectVisible(project.id));
    });
    projectFilterEl.appendChild(chip);
  }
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

// ── Group toggle ──────────────────────────────────────────────────────────────
function toggleGroup(key: string): void {
  if (expandedGroups.has(key)) {
    expandedGroups.delete(key);
  } else {
    expandedGroups.add(key);
  }
  renderRows();
}

// ── Row click ─────────────────────────────────────────────────────────────────
function handleRowClick(row: HTMLElement, elementName: string, objectId: string): void {
  // Druhý klik → zrušit (toggle off)
  if (activeRow === row) {
    row.classList.remove('active');
    activeRow = null;
    activeTarget = null;
    clearHighlight();
    clearThreeHighlight();
    // Sbalit detail
    expandedRecords.delete(recordKey(elementName, objectId));
    const detailEl = row.nextElementSibling;
    if (detailEl?.classList.contains('feature-detail')) {
      (detailEl as HTMLElement).style.display = 'none';
    }
    return;
  }

  if (activeRow) activeRow.classList.remove('active');
  activeRow = row;
  activeTarget = { elementName, objectId };
  row.classList.add('active');

  // Rozbalit detail tohoto záznamu
  expandedRecords.add(recordKey(elementName, objectId));
  const detailEl = row.nextElementSibling;
  if (detailEl?.classList.contains('feature-detail')) {
    (detailEl as HTMLElement).style.display = '';
  }

  applyHighlight(elementName, objectId);
}

function applyHighlight(elementName: string, objectId: string): void {
  if (!olMap || !getJvfLayers) return;

  if (getIs3dActive()) {
    highlightThreeFeature(elementName, objectId);
    zoomToThreeFeature(elementName, objectId);
    return;
  }

  const feature = findFeature(getJvfLayers(), elementName, objectId);
  if (!feature) return;

  highlightFeature(feature);
  zoomToFeature(olMap, feature);
}

/**
 * Re-apply highlight + zoom for the currently selected feature in the active view.
 * Volá se po přepnutí 2D ↔ 3D, aby výběr přežil změnu pohledu.
 */
export function reapplyActiveFeatureHighlight(): void {
  if (!activeTarget) return;
  applyHighlight(activeTarget.elementName, activeTarget.objectId);
}

/**
 * Vrátí zvýraznění v mapě na prvek vybraný v panelu — **bez zoomu** (nic
 * vybráno → zvýraznění zruší). Pro dočasná zvýraznění, např. při najetí na
 * řádek výběrové karty „Prvky v tomto místě".
 */
export function restoreActiveHighlight(): void {
  if (getIs3dActive()) {
    if (activeTarget) highlightThreeFeature(activeTarget.elementName, activeTarget.objectId);
    else clearThreeHighlight();
    return;
  }
  const feature = activeTarget && getJvfLayers
    ? findFeature(getJvfLayers(), activeTarget.elementName, activeTarget.objectId)
    : null;
  if (feature) highlightFeature(feature);
  else clearHighlight();
}

/**
 * Vytáhne Z-souřadnice (nadmořské výšky) ze všech geometrií záznamu. Z je
 * 3. složka souřadnic (index i+2) u geometrií s `srsDimension >= 3`. Plochy
 * mají dvojí geometrii (2D Polygon + 3D MultiCurve) — Polygon je obvykle 2D,
 * takže výšky pocházejí hlavně z MultiCurve/linií/bodů. Vrací jen konečné
 * hodnoty (bez NaN/Infinity).
 */
function extractElevations(z: ZaznamObjektu): number[] {
  const out: number[] = [];
  const fromFlat = (coords: number[], srsDim: number): void => {
    const dim = srsDim > 0 ? srsDim : 2;
    if (dim < 3) return;
    for (let i = 0; i < coords.length; i += dim) {
      const zv = coords[i + 2];
      if (zv !== undefined && Number.isFinite(zv)) out.push(zv);
    }
  };
  for (const geom of z.geometrie ?? []) {
    switch (geom.type) {
      case 'Point': {
        const zv = geom.data.coordinates[2];
        if (zv !== undefined && Number.isFinite(zv)) out.push(zv);
        break;
      }
      case 'LineString':
        fromFlat(geom.data.coordinates, geom.data.srsDimension);
        break;
      case 'Polygon':
        fromFlat(geom.data.exterior, geom.data.srsDimension);
        break;
      case 'MultiCurve':
        for (const c of geom.data.curves) fromFlat(c.coordinates, c.srsDimension);
        break;
    }
  }
  return out;
}

/** Formát výšky na 2 desetinná místa, česká desetinná čárka. */
function fmtElevation(v: number): string {
  return v.toFixed(2).replace('.', ',');
}

// ── Render ────────────────────────────────────────────────────────────────────
function renderAttributes(z: ZaznamObjektu): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'feature-detail-inner';

  // Projekt (soubor), do kterého záznam patří — s barevnou tečkou projektu
  // (stejná barva jako v sekci Projekty).
  const ownProject = getProject(resolveProjectKey(z) ?? '');
  if (ownProject) {
    const projectLine = document.createElement('div');
    projectLine.className = 'feature-detail-meta feature-detail-project';
    const dot = document.createElement('span');
    dot.className = 'project-dot';
    dot.style.background = ownProject.color;
    projectLine.append(dot, `Projekt: ${ownProject.nazev}`);
    wrap.appendChild(projectLine);
  }

  // CommonAttributes
  const common = z.commonAttributes ?? {};
  const commonEntries = Object.entries(common).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (commonEntries.length > 0) {
    const h = document.createElement('div');
    h.className = 'feature-detail-section-title';
    h.textContent = 'Společné atributy';
    wrap.appendChild(h);
    wrap.appendChild(buildKVTable(commonEntries));
  }

  // Specific attributes
  const attrs = z.attributes ?? {};
  const attrEntries = Object.entries(attrs).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (attrEntries.length > 0) {
    const h = document.createElement('div');
    h.className = 'feature-detail-section-title';
    h.textContent = 'Atributy objektu';
    wrap.appendChild(h);
    // Popisky číselníků podle verze projektu záznamu (více projektů různých verzí).
    const projectId = resolveProjectKey(z);
    const version = (projectId ? getProject(projectId)?.dtm.verze : undefined) ?? getActiveVersion();
    wrap.appendChild(buildKVTable(attrEntries, true, version));
  }

  // Geometrie summary
  const geomCount = z.geometrie?.length ?? 0;
  const geomLine = document.createElement('div');
  geomLine.className = 'feature-detail-meta';
  if (geomCount === 0) {
    geomLine.textContent = 'Žádná geometrie';
  } else {
    const types = z.geometrie.map((g) => g.type).join(', ');
    geomLine.textContent = `${geomCount} ${geomCount === 1 ? 'geometrie' : 'geometrie'} (${types})`;
  }
  wrap.appendChild(geomLine);

  // Nadmořská výška (Z) — z geometrie záznamu. Bod má jednu hodnotu, linie/plochy
  // rozsah. Zobrazí se jen pokud má geometrie Z-složku (3D).
  const elevations = extractElevations(z);
  if (elevations.length > 0) {
    const min = Math.min(...elevations);
    const max = Math.max(...elevations);
    const elevLine = document.createElement('div');
    elevLine.className = 'feature-detail-meta';
    elevLine.textContent =
      min === max
        ? `Nadmořská výška: ${fmtElevation(min)} m`
        : `Nadmořská výška: ${fmtElevation(min)}–${fmtElevation(max)} m`;
    wrap.appendChild(elevLine);
  }

  if (commonEntries.length === 0 && attrEntries.length === 0 && geomCount === 0) {
    const empty = document.createElement('div');
    empty.className = 'feature-detail-empty';
    empty.textContent = 'Žádné atributy.';
    wrap.appendChild(empty);
  }

  return wrap;
}

/**
 * @param translate Pokud `true`, u číselníkových atributů doplní za kód
 *   český popisek z číselníku DTM (`kód — text`). Zapíná se jen pro sekci
 *   „Atributy objektu" (A5), ne pro „Společné atributy" (identifikátory/data).
 */
function buildKVTable(
  entries: [string, unknown][],
  translate = false,
  version: string = getActiveVersion(),
): HTMLElement {
  const tbl = document.createElement('table');
  tbl.className = 'feature-detail-table';
  const tbody = document.createElement('tbody');
  for (const [k, v] of entries) {
    const tr = document.createElement('tr');
    const tdK = document.createElement('td');
    tdK.className = 'kv-key';
    tdK.textContent = k;
    const tdV = document.createElement('td');
    tdV.className = 'kv-value';
    const label = translate && v !== null ? labelForAttribute(k, v, version) : undefined;
    tdV.textContent = label !== undefined ? `${String(v)} — ${label}` : String(v);
    tr.append(tdK, tdV);
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
  return tbl;
}

/**
 * Překreslí seznam a zachová pozici scrollu — přepnutí oka u kategorie,
 * filtru nebo rozbalení skupiny nemá seznam vracet na začátek.
 */
function renderRows(): void {
  const scrollTop = list.scrollTop;
  renderRowsContent();
  list.scrollTop = scrollTop;
}

function renderRowsContent(): void {
  list.innerHTML = '';
  // Ponecháme activeRow null jen pokud cíl už není v listu
  activeRow = null;

  // Index záznamu držíme z původního pole `ot.zaznamy` (před search filtrem)
  // kvůli popisku „bez ID (#N)“ — pořadí záznamu v souboru.
  const query = normalizeSearch(currentSearch);
  const filtered = currentObjekty
    .filter(matchesFilter)
    .map((ot) => {
      const matchesSearch = searchMatcher(ot, query);
      return {
        ot,
        zaznamy: ot.zaznamy
          .map((z, idx) => ({ z, idx }))
          // Odfiltrované záznamy (filtr úrovní) se skrývají úplně — stejné
          // chování jako filtr obsahové části a fulltext, a konzistentní
          // s mapou, kde odfiltrovaný prvek také zmizí.
          .filter(({ z }) => matchesSearch(z) && matchesFeatureFilter(z)),
      };
    })
    .filter(({ zaznamy }) => zaznamy.length > 0);

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'features-list-empty';
    empty.textContent = currentObjekty.length === 0
      ? 'Žádná data. Nahrajte JVF soubor.'
      : 'Žádné položky pro vybraný filtr.';
    list.appendChild(empty);
    return;
  }

  for (const { ot, zaznamy } of filtered) {
    const gKey = groupKey(ot);
    const expanded = expandedGroups.has(gKey);
    const project = isMultiProject()
      ? getProject(resolveProjectKey(ot) ?? '')
      : undefined;

    // Hlavička kategorie (objektového typu) — stejná podoba jako položka
    // legendy DTM: náhled symbolu, název, pod ním skupina · část · element.
    // Oko vpravo skrývá kategorii (společná viditelnost vrstev s panelem
    // vrstev, 2D mapou a 3D scénou).
    const layerKey = resolveLayerKey(ot);
    const layerVisible = isLayerVisible(layerKey);
    const header = document.createElement('div');
    header.className = `feature-group-header legend-item part-${ot.obsahovaCast}${layerVisible ? '' : ' layer-hidden'}`;
    header.dataset['element'] = ot.elementName;
    header.dataset['layerKey'] = layerKey;
    header.title = project
      ? `${ot.nazev} — ${ot.obsahovaCast} · projekt ${project.nazev} (klikni pro rozbalení)`
      : `${ot.nazev} — ${ot.obsahovaCast} (klikni pro rozbalení)`;

    const chevron = document.createElement('span');
    chevron.className = `group-chevron${expanded ? ' expanded' : ''}`;
    chevron.textContent = expanded ? '▾' : '▸';

    const info = document.createElement('div');
    info.className = 'legend-item-info';
    const nameSpan = document.createElement('span');
    nameSpan.className = 'legend-name feature-group-name';
    nameSpan.textContent = ot.nazev || ot.elementName;
    const metaSpan = document.createElement('span');
    metaSpan.className = 'legend-meta feature-group-element';
    metaSpan.textContent = [ot.skupinaObjektu || ot.kategorieObjektu, String(ot.obsahovaCast), ot.elementName]
      .filter(Boolean)
      .join(' · ');
    info.append(nameSpan, metaSpan);

    const countBadge = document.createElement('span');
    countBadge.className = 'group-count-badge group-count-features';
    countBadge.textContent = String(zaznamy.length);

    const eyeBtn = document.createElement('button');
    eyeBtn.type = 'button';
    eyeBtn.className = 'group-visibility-btn';
    eyeBtn.setAttribute('aria-pressed', String(layerVisible));
    eyeBtn.title = layerVisible
      ? 'Skrýt kategorii v mapě (i v panelu vrstev)'
      : 'Zobrazit kategorii v mapě (i v panelu vrstev)';
    eyeBtn.setAttribute('aria-label', eyeBtn.title);
    const eyeIcon = document.createElement('span');
    eyeIcon.className = 'material-symbols-outlined';
    eyeIcon.textContent = layerVisible ? 'visibility' : 'visibility_off';
    eyeBtn.appendChild(eyeIcon);
    eyeBtn.addEventListener('click', (ev) => {
      ev.stopPropagation(); // nerozbalovat skupinu
      toggleLayerVisible(layerKey);
      track('layer_toggle', { type: ot.elementName, visible: isLayerVisible(layerKey), via: 'features' });
    });

    // Projekt se v řádcích neukazuje (ani barevně) — je v detailu záznamu.
    header.append(chevron, buildLegendSwatchFor(ot), info, countBadge, eyeBtn);
    header.addEventListener('click', () => toggleGroup(gKey));
    list.appendChild(header);

    if (!expanded) continue;

    // Detail rows
    for (const { z, idx } of zaznamy) {
      // Identifikace záznamu: DTM ID, nebo interní UUID pro záznamy bez
      // ID (nové prvky `ZapisObjektu='i'`) — i ty jsou plnohodnotně
      // klikatelné (zoom, highlight, detail atributů).
      const objectId = resolveZaznamId(z, ot.zaznamy);
      const hasDtmId = dtmIdOf(z) !== null;
      const hasTarget = (z.geometrie?.length ?? 0) > 0;
      const key = recordKey(ot.elementName, objectId);
      const isActive = activeTarget !== null
        && activeTarget.elementName === ot.elementName
        && activeTarget.objectId === objectId;

      const row = document.createElement('div');
      row.className = `feature-row${hasTarget ? ' has-target' : ' no-target'}${isActive ? ' active' : ''}${layerVisible ? '' : ' layer-hidden'}`;
      row.dataset['element'] = ot.elementName;
      row.dataset['id'] = objectId;

      const zoomIcon = document.createElement('span');
      zoomIcon.className = 'feature-zoom-icon';
      zoomIcon.textContent = '⌖';
      zoomIcon.title = hasTarget ? 'Zoom na objekt' : 'Objekt nelze lokalizovat (chybí geometrie)';

      const zapis = zapisLabel(z.zapisObjektu);
      const zapisBadge = document.createElement('span');
      zapisBadge.className = `zapis-badge ${zapis.cls}`;
      zapisBadge.textContent = zapis.label;
      zapisBadge.title = `ZapisObjektu='${z.zapisObjektu}'`;

      const idSpan = document.createElement('span');
      idSpan.className = 'feature-row-id';
      // Zobrazujeme surové DTM ID (bez případného projektového prefixu
      // v `objectId`) — projekt identifikuje tečka v hlavičce skupiny.
      idSpan.textContent = hasDtmId ? z.commonAttributes!.id! : `bez ID (#${idx + 1})`;

      const popisSpan = document.createElement('span');
      popisSpan.className = 'feature-row-popis';
      popisSpan.textContent = z.commonAttributes?.popisObjektu ?? '';

      row.append(zoomIcon, zapisBadge, idSpan, popisSpan);
      if (hasTarget) {
        row.addEventListener('click', () => handleRowClick(row, ot.elementName, objectId));
      }
      list.appendChild(row);

      if (isActive) activeRow = row;

      // Detail (atributy) — vytvoříme vždy, ale display řídíme expandedRecords
      const detail = document.createElement('div');
      detail.className = 'feature-detail';
      detail.style.display = expandedRecords.has(key) ? '' : 'none';
      detail.appendChild(renderAttributes(z));
      list.appendChild(detail);
    }
  }
}

// ── Filter / search ───────────────────────────────────────────────────────────
/**
 * Klik na tlačítko filtru obsahových částí: „Vše" výběr zruší, část se
 * přidá do výběru / odebere z něj (lze jich zaškrtnout více). Výběr všech
 * částí = „Vše". Je to dimenze společného filtru prvků
 * (`state/featureFilter.ts`) — změna se přes posluchače promítne do
 * tlačítek, souhrnu, tabulky, 2D mapy i 3D scény.
 */
function setFilter(filter: ContentFilter, parts: readonly string[]): void {
  if (filter === 'all') {
    setContentPartFilter([]);
    return;
  }
  const next = new Set(getContentPartFilter());
  if (next.has(filter)) next.delete(filter);
  else next.add(filter);
  setContentPartFilter(next.size === parts.length ? [] : [...next]);
}

/**
 * Vykreslí tlačítka filtru obsahových částí podle načtených dat — jen části,
 * které v datech jsou (JVF: ZPS/TI/DI/…, UDM navíc ZPSUDM/DIUDM/OST, ŽXML
 * ZDT/ZDD/H3D/ODSZ/SKLEP), v pořadí `CONTENT_PART_ORDER`. Řada je vidět
 * vždy, když jsou data (i s jedinou částí — jednotné ovládání ve všech
 * režimech). Části, které z dat zmizely, z výběru vypadnou.
 */
function renderContentFilterChips(): void {
  const counts = new Map<string, number>();
  for (const ot of currentObjekty) {
    const part = String(ot.obsahovaCast);
    counts.set(part, (counts.get(part) ?? 0) + ot.zaznamy.length);
  }
  const parts = [...counts.keys()].sort(compareContentParts);
  const selected = getContentPartFilter();
  const kept = [...selected].filter((p) => counts.has(p));
  if (kept.length !== selected.size) {
    setContentPartFilter(kept); // posluchač tlačítka překreslí znovu
    return;
  }
  const isActive = (filter: ContentFilter): boolean =>
    filter === 'all' ? selected.size === 0 : selected.has(filter);

  filtersEl.innerHTML = '';
  filtersEl.style.display = parts.length === 0 ? 'none' : '';
  const addChip = (filter: ContentFilter, label: string, title: string): void => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `features-filter-btn${isActive(filter) ? ' active' : ''}`;
    btn.setAttribute('aria-pressed', String(isActive(filter)));
    btn.dataset['filter'] = filter;
    if (filter === 'all') {
      btn.textContent = label;
    } else {
      // Obsahová část = název tlustě podtržený barvou části (jako ve vrstvách a legendě).
      btn.appendChild(buildPartLabel(filter, label));
    }
    btn.title = title;
    btn.addEventListener('click', () => setFilter(filter, parts));
    filtersEl.appendChild(btn);
  };
  addChip('all', 'Vše', 'Zobrazit všechny obsahové části');
  for (const part of parts) {
    const n = counts.get(part) ?? 0;
    addChip(part, part, `${contentPartTitle(part)} — ${n} ${n === 1 ? 'záznam' : n < 5 ? 'záznamy' : 'záznamů'}`);
  }
}

// ── Panel open/close ──────────────────────────────────────────────────────────
export function showFeatures(objekty: ObjektovyTyp[]): void {
  currentObjekty = objekty;
  setAttributeFilterData(objekty);
  if (!expandedGroups.size && objekty.length > 0 && objekty.length <= 8) {
    // Auto-expand u malých souborů
    for (const ot of objekty) expandedGroups.add(groupKey(ot));
  }
  renderContentFilterChips();
  renderSummary();
  renderLevelChips();
  renderProjectChips();
  renderAttributeFilter();
  renderRows();
  panel.style.display = '';
  notifyMapAreaResized();
}

export function hideFeatures(): void {
  panel.style.display = 'none';
  clearHighlight();
  clearThreeHighlight();
  if (activeRow) { activeRow.classList.remove('active'); activeRow = null; }
  activeTarget = null;
  onHideCallback?.();
  notifyMapAreaResized();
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

  // Pokud filtr / search skryje typ, zruš filtr (uživatel klikl, chce vidět)
  if (found) {
    const { ot, zaznam: z } = found;
    if (!matchesFilter(ot)) {
      setContentPartFilter([]);
      needsRender = true;
    }
    if (currentSearch) {
      // Zkontroluj, jestli se objekt projde aktuálním filtrem; pokud ne, vyčisti
      if (!searchMatcher(ot)(z)) {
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

  // Aktualizovat target před renderem, aby renderRows nastavil active class
  activeTarget = { elementName, objectId };

  const rowSelector =
    `.feature-row[data-element="${CSS.escape(elementName)}"][data-id="${CSS.escape(objectId)}"]`;
  let row = needsRender ? null : list.querySelector<HTMLElement>(rowSelector);
  if (row) {
    // Rychlá cesta: řádek už v seznamu je — jen přesunout označení.
    if (activeRow && activeRow !== row) activeRow.classList.remove('active');
  } else {
    renderRows();
    row = list.querySelector<HTMLElement>(rowSelector);
  }

  if (row) {
    activeRow = row;
    row.classList.add('active');
    // Detail rozbalit
    const detailEl = row.nextElementSibling;
    if (detailEl?.classList.contains('feature-detail')) {
      (detailEl as HTMLElement).style.display = '';
    }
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
  map: OlMap,
  getLayers: () => JvfVectorLayer[],
  opts: { onHide?: () => void } = {},
): void {
  olMap = map;
  getJvfLayers = getLayers;
  onHideCallback = opts.onHide ?? null;
  initAttributeFilter(map, getLayers);

  // Escape — zavřít
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isFeaturesPanelVisible()) hideFeatures();
  });

  // Search
  attachSearchClear(searchInput);
  searchInput.addEventListener('input', () => {
    currentSearch = searchInput.value.trim();
    renderRows();
  });

  // Filtr prvků (obsahová část, úroveň umístění, projekt, atribut) — při každé
  // změně promítnout do:
  //   1. chips UI (sync active tříd),
  //   2. tabulky Přehledu prvků,
  //   3. 2D mapy (`layer.changed()` → style fn se přepočítá, vzor
  //      changesetToggle),
  //   4. 3D scény (přepočet visibility per objekt).
  // Viditelnost vrstev (panel vrstev / oko u kategorie) → hlavičky a řádky.
  subscribeLayerVisibility(() => {
    if (isFeaturesPanelVisible()) renderRows();
  });

  subscribeFeatureFilter(() => {
    // Odznak na tlačítku „Přehled prvků“ — filtr je aktivní, i když je panel zavřený.
    const active = isFeatureFilterActive();
    if (filterBadgeEl) filterBadgeEl.hidden = !active;
    renderContentFilterChips();
    renderSummary();
    renderLevelChips();
    renderProjectChips();
    renderAttributeFilter();
    renderRows();
    if (getJvfLayers) {
      for (const { olLayer } of getJvfLayers()) olLayer.changed();
    }
    applyFeatureFilter();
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
