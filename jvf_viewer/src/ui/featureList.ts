/**
 * Seznam Přehledu prvků: skupiny podle objektového typu (hlavička jako
 * v legendě, oko vrstvy, rozbalení), řádky záznamů, detail řádku a výběr
 * řádku (zvýraznění a přiblížení přes `view/highlight.ts`). Rozbalené
 * skupiny a záznamy a aktivní řádek drží tento modul; prvek seznamu, data
 * a hledání dostává od `featuresPanel.ts` (`initFeatureList`) — nic se
 * nečte při importu.
 */
import type { ObjektovyTyp, ZaznamObjektu, ZapisObjektuType } from 'jvf-parser';
import { clearAllHighlights, highlightRef } from '../view/highlight.js';
import { clearSelection, getSelection, setSelection, type Selection } from '../state/selection.js';
import { dtmIdOf, resolveZaznamId } from '../state/zaznamId.js';
import { isLayerVisible, toggleLayerVisible } from '../state/layerVisibility.js';
import { normalizeSearch } from './searchField.js';
import { searchMatcher } from '../state/featureListLogic.js';
import { buildLegendSwatchFor } from './symbolSwatch.js';
import { track } from '../analytics.js';
import { matchesFeatureFilter } from '../state/featureFilter.js';
import { getProject, isMultiProject, resolveLayerKey, resolveProjectKey } from '../state/projects.js';
import { renderAttributes } from './featureRecordDetail.js';
import { matchesFilter } from './featureFilterChips.js';

/** Prvek seznamu a data panelu, nad kterými seznam pracuje. */
interface FeatureListContext {
  list: HTMLDivElement;
  /** Objektové typy zobrazené v panelu (`showFeatures`). */
  getObjekty: () => ObjektovyTyp[];
  /** Aktuální hledání (po prodlevě psaní). */
  getSearch: () => string;
}

let context: FeatureListContext | null = null;

/** Předá seznamu jeho prvek stránky a přístup k datům panelu (`featuresPanel.ts`). */
export function initFeatureList(ctx: FeatureListContext): void {
  context = ctx;
}

function listContext(): FeatureListContext {
  if (!context) throw new Error('Přehled prvků: seznam není inicializovaný (initFeatureList).');
  return context;
}

/** Aktivní (vybraný) řádek seznamu, nebo `null`. */
export function getActiveRow(): HTMLElement | null {
  return activeRow;
}

export function setActiveRow(row: HTMLElement | null): void {
  activeRow = row;
}

let activeRow: HTMLElement | null = null;

export const expandedGroups = new Set<string>();
export const expandedRecords = new Set<string>();
/**
 * Záznam řádku seznamu — detail (tabulka atributů) se staví až při jeho
 * rozbalení (`showRowDetail`), ne pro každý řádek rozbalené skupiny.
 */
const rowRecords = new WeakMap<HTMLElement, ZaznamObjektu>();

// ── Utils ─────────────────────────────────────────────────────────────────────
/** Vybraný prvek, pokud výběr drží tento panel (`state/selection.ts`). */
export function activeTarget(): Selection | null {
  const selection = getSelection();
  return selection?.source === 'features' ? selection : null;
}

export function recordKey(elementName: string, objectId: string): string {
  return `${elementName}::${objectId}`;
}

/**
 * Klíč skupiny v seznamu — elementName kvalifikovaný projektem, aby při
 * více projektech šly skupiny stejného typu rozbalovat nezávisle.
 * Při jednom projektu je klíč čistý elementName (beze změny chování).
 */
export function groupKey(ot: ObjektovyTyp): string {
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
    clearSelection('features');
    clearAllHighlights();
    // Sbalit detail
    expandedRecords.delete(recordKey(elementName, objectId));
    hideRowDetail(row);
    return;
  }

  if (activeRow) activeRow.classList.remove('active');
  activeRow = row;
  setSelection({ elementName, objectId, source: 'features' });
  row.classList.add('active');

  // Rozbalit detail tohoto záznamu
  expandedRecords.add(recordKey(elementName, objectId));
  showRowDetail(row);

  applyHighlight(elementName, objectId);
}

/** Detail (atributy) pod řádkem — element hned za řádkem, nebo `null`. */
function rowDetail(row: HTMLElement): HTMLElement | null {
  const next = row.nextElementSibling;
  return next?.classList.contains('feature-detail') ? (next as HTMLElement) : null;
}

/** Zobrazí detail řádku; poprvé ho postaví (tabulka atributů záznamu). */
export function showRowDetail(row: HTMLElement): void {
  const existing = rowDetail(row);
  if (existing) {
    existing.style.display = '';
    return;
  }
  const z = rowRecords.get(row);
  if (!z) return;
  const detail = document.createElement('div');
  detail.className = 'feature-detail';
  detail.appendChild(renderAttributes(z));
  row.after(detail);
}

function hideRowDetail(row: HTMLElement): void {
  const detail = rowDetail(row);
  if (detail) detail.style.display = 'none';
}

/** Řádek v panelu: zvýraznit prvek a přiblížit na něj (klik do mapy zvýrazní bez přiblížení). */
function applyHighlight(elementName: string, objectId: string): void {
  highlightRef({ elementName, objectId }, { zoom: true });
}

// ── Render ────────────────────────────────────────────────────────────────────

/**
 * Překreslí seznam a zachová pozici scrollu — přepnutí oka u kategorie,
 * filtru nebo rozbalení skupiny nemá seznam vracet na začátek.
 */
export function renderRows(): void {
  const { list } = listContext();
  const scrollTop = list.scrollTop;
  renderRowsContent();
  list.scrollTop = scrollTop;
}

function renderRowsContent(): void {
  const { list } = listContext();
  const currentObjekty = listContext().getObjekty();
  const currentSearch = listContext().getSearch();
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

  const selected = activeTarget();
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
      const isActive = selected !== null
        && selected.elementName === ot.elementName
        && selected.objectId === objectId;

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

      // Detail (atributy) jen u rozbaleného záznamu; ostatní se postaví až
      // při rozbalení (`showRowDetail`) — skupina má i tisíce řádků.
      rowRecords.set(row, z);
      if (expandedRecords.has(key)) showRowDetail(row);
    }
  }
}
