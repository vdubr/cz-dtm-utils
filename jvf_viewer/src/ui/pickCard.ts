/**
 * Výběrová karta „Prvky v tomto místě (N)" — otevře ji klik do mapy (2D i 3D),
 * když je pod kurzorem víc prvků. Najetí na řádek (nebo fokus klávesnicí)
 * prvek dočasně zvýrazní, klik ho vybere stejně jako přímý klik na prvek.
 *
 * Zavírá se ✕, Esc, klikem mimo kartu a z app/pickInteraction.ts při posunu mapy, přepnutí
 * pohledu nebo změně dat (`closePickCard`).
 */
import type { ObjektovyTyp } from 'jvf-parser';
import { buildLegendSwatchFor } from './symbolSwatch.js';

export interface PickCardItem {
  elementName: string;
  objectId: string;
  /** Český název typu objektu (z katalogu). */
  typeName: string;
  /** Surové DTM ID záznamu (bez projektového prefixu), nebo popisek „bez ID". */
  idLabel: string;
  /** `popisObjektu` záznamu (může být prázdný). */
  popis: string;
  /** Objektový typ kvůli značce v řádku. */
  ot?: ObjektovyTyp;
}

export interface PickCardHandlers {
  /** Dočasné zvýraznění prvku (`null` = vrátit původní stav). */
  onPreview: (item: PickCardItem | null) => void;
  /** Uživatel prvek vybral. */
  onSelect: (item: PickCardItem) => void;
}

const MARGIN = 8;   // odstup karty od okraje mapy
const OFFSET = 12;  // odstup karty od místa kliku

let card: HTMLElement | null = null;
let handlers: PickCardHandlers | null = null;
let previewing = false;

export function isPickCardOpen(): boolean {
  return !!card && !card.hidden;
}

export function closePickCard(): void {
  if (!card || card.hidden) return;
  card.hidden = true;
  card.replaceChildren();
  const h = handlers;
  handlers = null;
  if (previewing) {
    previewing = false;
    h?.onPreview(null);
  }
}

function ensureCard(): HTMLElement | null {
  if (card) return card;
  const mapArea = document.getElementById('map-area');
  if (!mapArea) return null;
  card = document.createElement('div');
  card.id = 'pick-card';
  card.className = 'pick-card';
  card.setAttribute('role', 'dialog');
  card.hidden = true;
  mapArea.appendChild(card);

  // Klik mimo kartu ji zavře (capture: dřív, než klik zpracuje mapa).
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Node | null;
    if (isPickCardOpen() && t && !card!.contains(t)) closePickCard();
  }, { capture: true });
  // Esc zavře jen kartu: capture na `window` běží před posluchači na
  // `document` (Přehled prvků zavírá Esc taky) a dál událost nepustí.
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && isPickCardOpen()) {
      e.stopPropagation();
      closePickCard();
    }
  }, { capture: true });
  card.addEventListener('mouseleave', () => preview(null));
  card.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = [...card!.querySelectorAll<HTMLButtonElement>('.pick-card-row')];
    if (rows.length === 0) return;
    e.preventDefault();
    const i = rows.indexOf(document.activeElement as HTMLButtonElement);
    const next = e.key === 'ArrowDown'
      ? (i + 1) % rows.length
      : (i <= 0 ? rows.length - 1 : i - 1);
    rows[next]!.focus();
  });
  return card;
}

function preview(item: PickCardItem | null): void {
  if (!handlers) return;
  if (item === null && !previewing) return;
  previewing = item !== null;
  handlers.onPreview(item);
}

function buildRow(item: PickCardItem): HTMLButtonElement {
  const row = document.createElement('button');
  row.type = 'button';
  row.className = 'pick-card-row';
  row.title = `${item.typeName} — ${item.elementName}`;
  if (item.ot) row.appendChild(buildLegendSwatchFor(item.ot));
  const info = document.createElement('span');
  info.className = 'pick-card-info';
  const name = document.createElement('span');
  name.className = 'pick-card-name';
  name.textContent = item.typeName;
  const meta = document.createElement('span');
  meta.className = 'pick-card-meta';
  meta.textContent = item.popis ? `${item.idLabel} · ${item.popis}` : item.idLabel;
  info.append(name, meta);
  row.appendChild(info);
  row.addEventListener('mouseenter', () => preview(item));
  row.addEventListener('focus', () => preview(item));
  row.addEventListener('click', () => {
    const h = handlers;
    previewing = false; // výběr zvýraznění nastaví sám — nevracet
    closePickCard();
    h?.onSelect(item);
  });
  return row;
}

/** Otevře kartu u bodu obrazovky (`clientX`, `clientY`) se seznamem prvků. */
export function openPickCard(
  items: readonly PickCardItem[],
  at: { clientX: number; clientY: number },
  h: PickCardHandlers,
): void {
  closePickCard();
  const el = ensureCard();
  if (!el) return;
  handlers = h;

  const head = document.createElement('div');
  head.className = 'pick-card-head';
  const title = document.createElement('span');
  title.className = 'pick-card-title';
  title.id = 'pick-card-title';
  title.textContent = `Prvky v tomto místě (${items.length})`;
  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'pick-card-close';
  close.title = 'Zavřít (Esc)';
  close.setAttribute('aria-label', 'Zavřít');
  close.innerHTML = '<span class="material-symbols-outlined">close</span>';
  close.addEventListener('click', () => closePickCard());
  head.append(title, close);

  const list = document.createElement('div');
  list.className = 'pick-card-list';
  for (const item of items) list.appendChild(buildRow(item));

  el.setAttribute('aria-labelledby', title.id);
  el.append(head, list);
  el.hidden = false;

  // Umístění: vpravo dole od kliku; když se nevejde, na druhou stranu; vždy
  // uvnitř mapy.
  const area = el.parentElement!.getBoundingClientRect();
  const w = el.offsetWidth;
  const hgt = el.offsetHeight;
  const x = at.clientX - area.left;
  const y = at.clientY - area.top;
  let left = x + OFFSET;
  if (left + w > area.width - MARGIN) left = x - OFFSET - w;
  let top = y + OFFSET;
  if (top + hgt > area.height - MARGIN) top = y - OFFSET - hgt;
  el.style.left = `${Math.max(MARGIN, Math.min(left, area.width - MARGIN - w))}px`;
  el.style.top = `${Math.max(MARGIN, Math.min(top, area.height - MARGIN - hgt))}px`;
}
