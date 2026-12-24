import type { TopologyError } from 'jvf-topology';
import { notifyMapAreaResized } from '../viewer3d/canvasResize.js';
import { clearAllHighlights, highlightRef } from '../view/highlight.js';
import { clearSelection, setSelection } from '../state/selection.js';
import { plural } from '../util/text.js';
import { attachRovingFocus, type RovingFocus } from './rovingFocus.js';

type FilterType = 'all' | 'error' | 'warning';

// ── DOM refs ──────────────────────────────────────────────────────────────────
const panel      = document.getElementById('error-panel')       as HTMLElement;
const resizeHandle = document.getElementById('error-panel-resize') as HTMLElement;
const errorList  = document.getElementById('error-list')        as HTMLDivElement;
const summaryEl  = document.getElementById('error-summary')     as HTMLDivElement;
const filterBtns = panel.querySelectorAll<HTMLButtonElement>('.filter-btn');

// ── State ─────────────────────────────────────────────────────────────────────
let currentErrors: TopologyError[] = [];
let currentFilter: FilterType = 'all';
let activeRow: HTMLElement | null = null;
let onHideCallback: (() => void) | null = null;
const expandedGroups = new Set<string>();
/** Pohyb šipkami v seznamu nálezů (`initErrorPanel`). */
let roving: RovingFocus | null = null;

/** Klíč prvního ovladatelného řádku skupiny `code`, nebo `null`. */
function firstRowKey(code: string): string | null {
  return errorList.querySelector<HTMLElement>(`.error-row[data-group="${CSS.escape(code)}"][data-focus-key]`)
    ?.dataset['focusKey'] ?? null;
}

// ── Summary ───────────────────────────────────────────────────────────────────
function renderSummary(): void {
  const errors   = currentErrors.filter((e) => e.severity === 'error').length;
  const warnings = currentErrors.filter((e) => e.severity === 'warning').length;

  if (currentErrors.length === 0) {
    summaryEl.textContent = 'Žádné problémy.';
    summaryEl.className = 'error-summary summary-ok';
  } else {
    const parts: string[] = [];
    if (errors   > 0) parts.push(`${errors} ${plural(errors, 'chyba', 'chyby', 'chyb')}`);
    if (warnings > 0) parts.push(`${warnings} varování`);
    summaryEl.textContent = parts.join(', ');
    summaryEl.className = errors > 0 ? 'error-summary summary-errors' : 'error-summary summary-warnings';
  }
}

// ── Group toggle ──────────────────────────────────────────────────────────────
function toggleGroup(code: string): void {
  if (expandedGroups.has(code)) {
    expandedGroups.delete(code);
  } else {
    expandedGroups.add(code);
  }
  const expanded = expandedGroups.has(code);

  const headerEl = errorList.querySelector<HTMLElement>(`.error-group-header[data-code="${CSS.escape(code)}"]`);
  if (headerEl) {
    headerEl.setAttribute('aria-expanded', String(expanded));
    const chevron = headerEl.querySelector<HTMLElement>('.group-chevron');
    if (chevron) {
      chevron.textContent = expanded ? '▾' : '▸';
      chevron.classList.toggle('expanded', expanded);
    }
  }

  errorList
    .querySelectorAll<HTMLElement>(`.error-row[data-group="${CSS.escape(code)}"]`)
    .forEach((r) => { r.style.display = expanded ? '' : 'none'; });
  // Sbalená skupina skryla aktuální řádek → zastávka tabulátoru na hlavičku.
  roving?.sync();
}

// ── Row click ─────────────────────────────────────────────────────────────────
/** Označí vybraný řádek (`active`, `aria-current`), zruší označení předchozího. */
function setActiveRow(row: HTMLElement | null): void {
  if (activeRow && activeRow !== row) {
    activeRow.classList.remove('active');
    activeRow.removeAttribute('aria-current');
  }
  activeRow = row;
  row?.classList.add('active');
  row?.setAttribute('aria-current', 'true');
}

function handleRowClick(row: HTMLElement, err: TopologyError): void {
  // Druhý klik na stejný řádek → zrušit výběr (toggle off).
  if (activeRow === row) {
    setActiveRow(null);
    clearSelection('errors');
    clearAllHighlights();
    return;
  }

  setActiveRow(row);
  applyHighlight(err);
}

/**
 * Vybraný nález: výběr do `state/selection.ts` a zvýraznění s přiblížením
 * v aktivním zobrazení. Nález bez objektu (`objectId`) výběr v mapě zruší,
 * zvýraznění nechá (jako dřív — nález se nedá lokalizovat).
 */
function applyHighlight(err: TopologyError): void {
  if (!err.objectId) {
    clearSelection('errors');
    return;
  }
  const ref = { elementName: err.objektovyTyp, objectId: err.objectId };
  setSelection({ ...ref, source: 'errors' });
  highlightRef(ref, { zoom: true });
}

// ── Render rows ───────────────────────────────────────────────────────────────
/** Překreslí seznam nálezů; fokus v seznamu zůstane na položce se stejným klíčem (R5). */
function renderRows(): void {
  if (roving) roving.preserve(renderRowsContent);
  else renderRowsContent();
}

function renderRowsContent(): void {
  errorList.innerHTML = '';
  activeRow = null;
  clearSelection('errors');

  const filtered =
    currentFilter === 'all'
      ? currentErrors
      : currentErrors.filter((e) => e.severity === currentFilter);

  if (filtered.length === 0) {
    const empty = document.createElement('div');
    empty.className = 'error-list-empty';
    empty.textContent = currentErrors.length === 0 ? 'Žádné problémy.' : 'Žádné položky pro vybraný filtr.';
    errorList.appendChild(empty);
    return;
  }

  // Group by error code
  const groups = new Map<string, TopologyError[]>();
  for (const err of filtered) {
    const list = groups.get(err.code) ?? [];
    list.push(err);
    groups.set(err.code, list);
  }
  // Klíč řádku pro pohyb šipkami = pořadí nálezu v kontrole (nemění se filtrem).
  const errorIndex = new Map(currentErrors.map((e, i) => [e, i]));

  for (const [code, errors] of groups) {
    const expanded = expandedGroups.has(code);
    const severity = errors.some((e) => e.severity === 'error') ? 'error' : 'warning';

    // ── Group header ──────────────────────────────────────────────────────────
    // Celá hlavička je tlačítko (nemá vnořené ovládací prvky, R1).
    const header = document.createElement('button');
    header.type = 'button';
    header.tabIndex = -1;
    header.className = `error-group-header error-group-${severity}`;
    header.dataset['code'] = code;
    header.dataset['focusKey'] = `g:${code}`;
    header.setAttribute('aria-expanded', String(expanded));
    header.title = 'Kliknout pro rozbalení / sbalení';

    const chevron = document.createElement('span');
    chevron.className = `group-chevron${expanded ? ' expanded' : ''}`;
    chevron.textContent = expanded ? '▾' : '▸';
    chevron.setAttribute('aria-hidden', 'true'); // stav nese aria-expanded

    const badge = document.createElement('span');
    badge.className = `severity-badge severity-${severity}`;
    badge.textContent = severity === 'error' ? 'E' : 'W';

    const codeSpan = document.createElement('span');
    codeSpan.className = 'error-group-code';
    codeSpan.textContent = code;

    const countBadge = document.createElement('span');
    countBadge.className = `group-count-badge group-count-${severity}`;
    countBadge.textContent = String(errors.length);

    header.append(chevron, badge, codeSpan, countBadge);
    header.addEventListener('click', () => toggleGroup(code));
    errorList.appendChild(header);

    // ── Detail rows ───────────────────────────────────────────────────────────
    for (const err of errors) {
      const hasTarget = !!err.objectId;
      // Řádek není `<button>` — ID se z něj kopíruje výběrem textu (R2).
      const row = document.createElement('div');
      row.className = `error-row error-row-${err.severity}${hasTarget ? ' has-target' : ' no-target'}`;
      row.dataset['group'] = code;
      row.style.display = expanded ? '' : 'none';
      if (hasTarget) {
        row.setAttribute('role', 'button');
        row.tabIndex = -1;
        row.dataset['focusKey'] = `r:${errorIndex.get(err)}`;
      } else {
        // Nález bez objektu nejde přiblížit: mimo pořadí fokusu i šipky.
        row.setAttribute('aria-disabled', 'true');
      }

      const typeSpan = document.createElement('span');
      typeSpan.className = 'error-row-type';
      typeSpan.textContent = err.objektovyTyp;

      const idSpan = document.createElement('span');
      idSpan.className = 'error-row-id';
      idSpan.textContent = err.objectId ?? '—';

      const msgSpan = document.createElement('span');
      msgSpan.className = 'error-row-msg';
      msgSpan.textContent = err.message;

      const zoomIcon = document.createElement('span');
      zoomIcon.className = 'error-zoom-icon';
      zoomIcon.textContent = '⌖';
      zoomIcon.title = hasTarget ? 'Zoom na objekt' : 'Objekt nelze lokalizovat';

      row.append(zoomIcon, typeSpan, idSpan, msgSpan);
      row.addEventListener('click', () => handleRowClick(row, err));
      errorList.appendChild(row);
    }
  }
}

// ── Filter ────────────────────────────────────────────────────────────────────
function setFilter(filter: FilterType): void {
  currentFilter = filter;
  filterBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset['filter'] === filter);
  });
  renderRows();
}

// ── Panel open/close ──────────────────────────────────────────────────────────
export function showErrors(errors: TopologyError[]): void {
  currentErrors = errors;
  currentFilter = 'all';
  expandedGroups.clear();
  filterBtns.forEach((btn) => {
    btn.classList.toggle('active', btn.dataset['filter'] === 'all');
  });
  renderSummary();
  renderRows();
  panel.style.display = '';
  // 3D canvas musí přepočítat svůj framebuffer — ResizeObserver někdy
  // nevystřelí, když se mění velikost přes display: none/'' sourozence.
  notifyMapAreaResized();
}

export function hideErrors(): void {
  // Fokus v panelu (Esc v seznamu, křížek) by se zavřením ztratil — vrátit
  // ho na tlačítko „Zkontrolovat“, které panel otevírá.
  const hadFocus = panel.contains(document.activeElement);
  panel.style.display = 'none';
  clearAllHighlights();
  setActiveRow(null);
  clearSelection('errors');
  onHideCallback?.();
  // Stejně tak při zavření — viz showErrors.
  notifyMapAreaResized();
  if (hadFocus) document.getElementById('btn-validate')?.focus();
}

export function isPanelVisible(): boolean {
  return panel.style.display !== 'none';
}

// ── Init ──────────────────────────────────────────────────────────────────────
export function initErrorPanel(opts: { onHide?: () => void } = {}): void {
  onHideCallback = opts.onHide ?? null;
  // Výběr nálezu po přepnutí 2D ↔ 3D obnovuje view/viewSync.ts ze state/selection.

  // Pohyb šipkami (R4): hlavičky a řádky nálezů = jedna zastávka tabulátoru;
  // šipka vpravo / vlevo rozbalí / sbalí skupinu, z řádku skočí na hlavičku;
  // Enter / mezerník na řádku = klik (přiblížit na prvek).
  roving = attachRovingFocus(errorList, {
    itemSelector: '[data-focus-key]',
    onExpand: (item) => {
      const code = item.dataset['code'];
      if (!code) return false;
      if (!expandedGroups.has(code)) {
        toggleGroup(code);
        return true;
      }
      return firstRowKey(code) ?? false;
    },
    onCollapse: (item) => {
      const code = item.dataset['code'];
      if (code) {
        if (!expandedGroups.has(code)) return false;
        toggleGroup(code);
        return true;
      }
      const group = item.dataset['group'];
      return group ? `g:${group}` : false;
    },
  });

  // Escape key
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isPanelVisible()) hideErrors();
  });

  // Filter buttons
  filterBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setFilter((btn.dataset['filter'] as FilterType) ?? 'all');
    });
  });

  // Resize handle — drag left edge of panel
  resizeHandle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = panel.offsetWidth;

    function onMove(ev: MouseEvent): void {
      const delta = startX - ev.clientX;
      const newWidth = Math.max(240, Math.min(window.innerWidth * 0.6, startWidth + delta));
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
