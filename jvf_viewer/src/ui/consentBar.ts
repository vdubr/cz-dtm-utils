/**
 * Souhlasová lišta sledování používání: „Ano“ = zapamatovat anonymní ID
 * prohlížeče (rozpoznání vracejícího se uživatele) na 12 měsíců, „Ne“ =
 * měření jako dosud. Po volbě se v obou případech otevře formulář zpětné
 * vazby. Ukáže se jen tam, kde se měří (produkce), a jen bez platné volby;
 * volbu jde změnit v O aplikaci (`openConsentBar`).
 */
import { applyConsent, isMeasuring } from '../analytics.js';
import { readConsent } from '../state/measureConsent.js';
import { openFeedbackModal } from './feedbackModal.js';
import { openInfoModal } from './infoModal.js';

let bar: HTMLElement | null = null;

function build(): HTMLElement {
  const el = document.createElement('section');
  el.id = 'consent-bar';
  el.className = 'consent-bar';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', 'Souhlas se sledováním používání');
  el.hidden = true;
  el.innerHTML = `
    <p class="consent-text">
      <strong>Rádi bychom sledovali, jak aplikaci používáte</strong>, abychom ji mohli zlepšovat.
      Smíme si k tomu pamatovat anonymní ID tohoto prohlížeče? Poznáme tak, kdo se k aplikaci
      vrací. Bez osobních údajů, na 12 měsíců.
      <span class="consent-state" data-cb="state"></span>
    </p>
    <div class="consent-actions">
      <button type="button" class="btn btn-primary" data-cb="grant">Ano</button>
      <button type="button" class="btn btn-outlined" data-cb="deny">Ne</button>
      <button type="button" class="consent-link" data-cb="about">Více v O aplikaci</button>
    </div>`;
  document.body.appendChild(el);
  const q = (name: string): HTMLElement => el.querySelector<HTMLElement>(`[data-cb="${name}"]`)!;
  q('grant').addEventListener('click', () => choose('granted'));
  q('deny').addEventListener('click', () => choose('denied'));
  q('about').addEventListener('click', () => openInfoModal());
  return el;
}

/** Uloží volbu, skryje lištu a nabídne zpětnou vazbu (po „Ano“ i „Ne“). */
function choose(choice: 'granted' | 'denied'): void {
  applyConsent(choice);
  if (bar) bar.hidden = true;
  openFeedbackModal('consent');
}

/** Ukáže lištu (i s platnou volbou — změna v O aplikaci). */
export function openConsentBar(): void {
  if (!isMeasuring()) return;
  bar ??= build();
  const cur = readConsent();
  const state = bar.querySelector<HTMLElement>('[data-cb="state"]')!;
  state.textContent = cur === 'granted' ? 'Teď: ano.' : cur === 'denied' ? 'Teď: ne.' : '';
  bar.hidden = false;
}

/** Při startu: lišta jen tam, kde se měří, a jen bez platné volby. */
export function setupConsentBar(): void {
  if (isMeasuring() && readConsent() === null) openConsentBar();
}
