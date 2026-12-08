/**
 * Stavový řádek u spodního okraje mapy (2D i 3D): průběžně vypisuje všechny
 * prvky pod kurzorem — „Pod kurzorem (3): Hranice budovy ×2 · Podrobný bod ZPS".
 *
 * Plní ho hover handlery v main.ts (stejný hit-test jako klik a kurzor, nejvýš
 * jednou za snímek). Viditelný jen s načtenými daty; `#map-area.has-hover-status`
 * nastaví `--hover-status-h`, o kterou se posunou ovládací prvky u spodního
 * okraje (nástroje, 3D navigace, atribuce). Na dotykových zařízeních bez
 * hoveru je skrytý (CSS).
 */

export interface HoverFeatureRef {
  elementName: string;
  objectId: string;
}

const EMPTY_TEXT = 'Najeďte na prvek — zde se vypíšou všechny prvky pod kurzorem';

let mapArea: HTMLElement | null = null;
let el: HTMLElement | null = null;
let textEl: HTMLElement | null = null;
let resolveTypeName: (elementName: string) => string = (n) => n;
let lastKey = '';

/** Vytvoří řádek v `#map-area`. `typeName` převede elementName na český název typu. */
export function setupHoverStatus(typeName: (elementName: string) => string): void {
  resolveTypeName = typeName;
  mapArea = document.getElementById('map-area');
  if (!mapArea || el) return;
  el = document.createElement('div');
  el.id = 'hover-status';
  el.className = 'hover-status is-empty';
  el.setAttribute('aria-hidden', 'true'); // průběžný výpis pro myš, ne pro čtečku
  // Kolečko nad řádkem nezoomuje mapu pod ním (klik a tažení zachytí CSS).
  el.addEventListener('wheel', (e) => e.preventDefault(), { passive: false });
  textEl = document.createElement('span');
  textEl.className = 'hover-status-text';
  textEl.textContent = EMPTY_TEXT;
  el.appendChild(textEl);
  mapArea.appendChild(el);
}

/** Zobrazí / skryje řádek (jen s načtenými daty). */
export function setHoverStatusEnabled(on: boolean): void {
  mapArea?.classList.toggle('has-hover-status', on);
  if (!on) showHoverFeatures([]);
}

/** Text výpisu: typy v pořadí od nejvrchnějšího, stejné typy sloučené (×N). */
export function formatHoverFeatures(
  list: readonly HoverFeatureRef[],
  typeName: (elementName: string) => string = resolveTypeName,
): string {
  if (list.length === 0) return '';
  const counts = new Map<string, number>();
  for (const f of list) counts.set(f.elementName, (counts.get(f.elementName) ?? 0) + 1);
  const parts = [...counts].map(([name, n]) => (n > 1 ? `${typeName(name)} ×${n}` : typeName(name)));
  return `Pod kurzorem (${list.length}): ${parts.join(' · ')}`;
}

/** Aktualizuje výpis (bez práce s DOM, když se seznam nezměnil). */
export function showHoverFeatures(list: readonly HoverFeatureRef[]): void {
  if (!el || !textEl) return;
  const key = list.map((f) => `${f.elementName}\u0000${f.objectId}`).join('\u0001');
  if (key === lastKey) return;
  lastKey = key;
  const text = formatHoverFeatures(list);
  el.classList.toggle('is-empty', text === '');
  textEl.textContent = text || EMPTY_TEXT;
  el.title = text;
}
