/**
 * Plovoucí karty nad mapou (Podkladová mapa, DTM, Katastr — jako mapy.cz): tlačítko
 * otevře / zavře kartu, klik mimo nebo Esc ji zavře. Otevřená může být jen
 * jedna karta.
 *
 * Klávesnice: karta otevřená z klávesnice (Enter / mezerník na tlačítku)
 * převezme fokus — na zvolenou položku skupiny přepínačů (podklad), jinak
 * na první ovládací prvek — a tabulátor pokračuje jejím obsahem. Esc kartu
 * zavře a vrátí fokus na tlačítko. Otevření myší fokus nepřesouvá.
 */
import { focusablesIn } from './modalFocus.js';

const closers = new Map<string, () => void>();

/** Fokus do karty: zvolený přepínač (`role="radio"`), jinak první ovládací prvek. */
function focusIntoCard(card: HTMLElement): void {
  const checked = card.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]');
  const target = checked && focusablesIn(card).includes(checked) ? checked : focusablesIn(card)[0];
  target?.focus();
}

/** Zavře kartu `cardId` (je-li otevřená) — např. když její tlačítko zmizí. */
export function closeMapCard(cardId: string): void {
  closers.get(cardId)?.();
}

/** Naváže tlačítko `buttonId` na kartu `cardId`. */
export function setupMapCard(buttonId: string, cardId: string): void {
  const button = document.getElementById(buttonId) as HTMLButtonElement | null;
  const card = document.getElementById(cardId);
  if (!button || !card) return;

  const close = (focus = false): void => {
    if (card.hidden) return;
    card.hidden = true;
    button.setAttribute('aria-expanded', 'false');
    if (focus) button.focus();
  };
  closers.set(cardId, () => close());

  button.addEventListener('click', (e) => {
    e.stopPropagation();
    if (!card.hidden) {
      close();
      return;
    }
    for (const [id, closeOther] of closers) if (id !== cardId) closeOther();
    card.hidden = false;
    button.setAttribute('aria-expanded', 'true');
    // `detail === 0` = klik vyvolaný klávesou (Enter / mezerník), ne myší.
    if (e.detail === 0) focusIntoCard(card);
  });
  document.addEventListener('click', (e) => {
    const t = e.target as Node | null;
    if (!card.hidden && t && t.isConnected && !card.contains(t) && !button.contains(t)) close();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !card.hidden) close(true);
  });
}
