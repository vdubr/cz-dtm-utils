/**
 * Souhlasová lišta měření: dovolí zapamatovat anonymní ID prohlížeče
 * (rozpoznání vracejícího se uživatele) na 12 měsíců. Ukáže se jen tam,
 * kde se měří (produkce), a jen bez platné volby; volbu jde změnit
 * v O aplikaci (`openConsentBar`). Obsahuje i odkaz na zpětnou vazbu.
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
  el.setAttribute('aria-label', 'Souhlas s měřením');
  el.hidden = true;
  el.innerHTML = `
    <p class="consent-text">
      Smíme si pamatovat <strong>anonymní ID tohoto prohlížeče</strong>? Pomůže nám poznat,
      kolik lidí se k aplikaci vrací. Bez osobních údajů, na 12 měsíců.
      <span class="consent-state" data-cb="state"></span>
    </p>
    <div class="consent-actions">
      <button type="button" class="btn btn-primary" data-cb="grant">Povolit</button>
      <button type="button" class="btn btn-outlined" data-cb="deny">Ne, děkuji</button>
      <button type="button" class="consent-link" data-cb="feedback">Napsat zpětnou vazbu</button>
      <button type="button" class="consent-link" data-cb="about">Více v O aplikaci</button>
    </div>`;
  document.body.appendChild(el);
  const q = (name: string): HTMLElement => el.querySelector<HTMLElement>(`[data-cb="${name}"]`)!;
  q('grant').addEventListener('click', () => choose('granted'));
  q('deny').addEventListener('click', () => choose('denied'));
  q('feedback').addEventListener('click', () => openFeedbackModal('consent'));
  q('about').addEventListener('click', () => openInfoModal());
  return el;
}

function choose(choice: 'granted' | 'denied'): void {
  applyConsent(choice);
  if (bar) bar.hidden = true;
}

/** Ukáže lištu (i s platnou volbou — změna v O aplikaci). */
export function openConsentBar(): void {
  if (!isMeasuring()) return;
  bar ??= build();
  const cur = readConsent();
  const state = bar.querySelector<HTMLElement>('[data-cb="state"]')!;
  state.textContent = cur === 'granted' ? 'Teď: povoleno.' : cur === 'denied' ? 'Teď: nepovoleno.' : '';
  bar.hidden = false;
}

/** Při startu: lišta jen tam, kde se měří, a jen bez platné volby. */
export function setupConsentBar(): void {
  if (isMeasuring() && readConsent() === null) openConsentBar();
}
