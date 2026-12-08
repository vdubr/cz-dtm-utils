/**
 * Souhlasová lišta (anonymní ID pro měření používání): „Povolit“ = zapamatovat
 * anonymní ID prohlížeče (rozpoznání vracejícího se uživatele) na 12 měsíců
 * a extent vlastních dat v metrech; „Pouze anonymně“ = bez ID a extent jen
 * zaokrouhlený na 1 km (`extentProps` v `analytics.ts`). Volba jde do
 * statistik (vlastnost `consent` u každé události, `/analytics`).
 *
 * Po volbě se v obou případech otevře formulář zpětné vazby; vede k němu i
 * odkaz „Vyplnit zpětnou vazbu“. „Co měříme?“ rozbalí výčet měřených údajů.
 * Ukáže se jen tam, kde se měří (produkce), a jen bez platné volby; volbu jde
 * změnit v O aplikaci (`openConsentBar`).
 */
import { applyConsent, isMeasuring } from '../analytics.js';
import { readConsent } from '../state/measureConsent.js';
import { openFeedbackModal } from './feedbackModal.js';

let bar: HTMLElement | null = null;

function build(): HTMLElement {
  const el = document.createElement('section');
  el.id = 'consent-bar';
  el.className = 'consent-bar';
  el.setAttribute('role', 'region');
  el.setAttribute('aria-label', 'Souhlas s anonymním ID pro měření používání');
  el.hidden = true;
  el.innerHTML = `
    <span class="material-symbols-outlined consent-icon" aria-hidden="true">engineering</span>
    <div class="consent-body">
      <p class="consent-text">
        <strong class="consent-title">Pomozte nám zlepšit aplikaci.</strong>
        Aktuálně sbíráme anonymizovaná data o používání aplikace. Když nám dovolíte
        uložit si na 12 měsíců náhodné ID vašeho prohlížeče, lépe pochopíme, jak se
        k funkcím vracíte.
      </p>
      <p class="consent-text">
        Budeme také rádi za vyplnění krátké zpětné vazby.
        <span class="consent-state" data-cb="state"></span>
      </p>
      <p class="consent-links">
        <button type="button" class="consent-link" data-cb="feedback">Vyplnit zpětnou vazbu</button>
        <span aria-hidden="true">·</span>
        <button type="button" class="consent-link" data-cb="what" aria-expanded="false" aria-controls="consent-detail">Co měříme?</button>
      </p>
      <div class="consent-detail" id="consent-detail" data-cb="detail" hidden>
        <ul>
          <li>Které funkce používáte a jak dlouho s aplikací pracujete (načtení souboru
            či ukázky, kontrola, Přehled prvků, 3D, export do CAD…).</li>
          <li>U kliku na prvek jen typ objektu (např. „budova“) — nikdy ID prvků,
            atributy, názvy souborů ani údaje o parcelách.</li>
          <li>U vlastních načtených dat ohraničující obdélník (extent): po povolení
            s přesností na metry, <strong>jinak zaokrouhlený na 1 km</strong>.
            Nikdy jednotlivé body ani geometrie.</li>
          <li>Přibližný kraj podle IP adresy (samotná IP se neukládá).</li>
          <li>Po povolení navíc náhodné ID tohoto prohlížeče na 12 měsíců. Volbu
            můžete kdykoli změnit v O aplikaci.</li>
        </ul>
      </div>
    </div>
    <div class="consent-actions">
      <button type="button" class="btn btn-primary consent-choice" data-cb="grant">Povolit</button>
      <button type="button" class="btn btn-secondary consent-choice" data-cb="deny">Pouze anonymně</button>
    </div>`;
  // Nad mapou (vystředěná na plochu mapy, ne na celé okno).
  (document.getElementById('map-area') ?? document.body).appendChild(el);
  const q = (name: string): HTMLElement => el.querySelector<HTMLElement>(`[data-cb="${name}"]`)!;
  q('grant').addEventListener('click', () => choose('granted'));
  q('deny').addEventListener('click', () => choose('denied'));
  q('feedback').addEventListener('click', () => openFeedbackModal('consent'));
  q('what').addEventListener('click', () => {
    const detail = q('detail');
    detail.hidden = !detail.hidden;
    q('what').setAttribute('aria-expanded', String(!detail.hidden));
  });
  return el;
}

/** Uloží volbu, skryje lištu a nabídne zpětnou vazbu (po obou volbách). */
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
  state.textContent = cur === 'granted' ? 'Teď: povoleno.' : cur === 'denied' ? 'Teď: pouze anonymně.' : '';
  bar.hidden = false;
}

/** Při startu: lišta jen tam, kde se měří, a jen bez platné volby. */
export function setupConsentBar(): void {
  if (isMeasuring() && readConsent() === null) openConsentBar();
}
