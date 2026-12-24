/**
 * Modál „Zpětná vazba“ — hodnocení hvězdičkami 1–5, slovní hodnocení,
 * „Co vám v aplikaci chybí?“ a volitelný kontaktní e-mail. Odesílá se jako
 * odpověď průzkumu PostHog Surveys (`sendFeedback` v `analytics.ts`), jen
 * tam, kde se měří (produkce). Dostupné vždy: tlačítko vpravo dole nad
 * mapou, spouštěč nástrojů, O aplikaci, souhlasová lišta.
 */
import { isMeasuring, isMeasuringBlocked, sendFeedback, track, type AnalyticsEvents } from '../analytics.js';
import { markFeedbackSent } from '../state/feedbackSent.js';
import { getAppMode } from '../state/appMode.js';
import { getIs3dActive } from '../state/viewMode.js';
import { openModalFocus } from './modalFocus.js';

type Via = AnalyticsEvents['feedback_open']['via'];

let overlay: HTMLDivElement | null = null;
let rating: number | null = null;

const STAR_LABELS = ['Vůbec nejsem spokojen', 'Spíš nespokojen', 'Ujde to', 'Spokojen', 'Velmi spokojen'];

function build(): HTMLDivElement {
  const el = document.createElement('div');
  el.id = 'feedback-modal';
  el.className = 'modal-overlay';
  el.style.display = 'none';
  el.innerHTML = `
    <div class="modal-dialog feedback-dialog" role="dialog" aria-modal="true" aria-labelledby="feedback-title">
      <div class="modal-header">
        <h2 id="feedback-title">Zpětná vazba</h2>
        <button type="button" class="modal-close" data-fb="close" title="Zavřít" aria-label="Zavřít">
          <span class="material-symbols-outlined">close</span>
        </button>
      </div>
      <div class="modal-body">
        <form class="feedback-form" data-fb="form" novalidate>
          <fieldset class="feedback-stars-field">
            <legend>Jak jste s aplikací spokojeni?</legend>
            <div class="feedback-stars" role="radiogroup" aria-label="Hodnocení 1 až 5 hvězdiček" data-fb="stars">
              ${STAR_LABELS.map((l, i) => `<button type="button" class="feedback-star" role="radio" aria-checked="false" data-value="${i + 1}" title="${i + 1} — ${l}" aria-label="${i + 1} z 5 — ${l}" tabindex="${i === 0 ? 0 : -1}"><span class="material-symbols-outlined" aria-hidden="true">star</span></button>`).join('')}
            </div>
          </fieldset>
          <label class="feedback-field">Slovní hodnocení
            <textarea data-fb="text" rows="3" maxlength="4000" placeholder="Co se vám líbí, co nefunguje…"></textarea>
          </label>
          <label class="feedback-field">Co vám v aplikaci chybí?
            <textarea data-fb="missing" rows="3" maxlength="4000" placeholder="Funkce, data, nástroj…"></textarea>
          </label>
          <label class="feedback-field">Kdo jsem a k čemu prohlížečku používám
            <textarea data-fb="about" rows="2" maxlength="4000" placeholder="Např. geodet, projektant, správce sítě — kontrola dat před odevzdáním…"></textarea>
          </label>
          <label class="feedback-field">Kontaktní e-mail <span class="feedback-optional">(nepovinné — jen pokud chcete odpověď)</span>
            <input type="email" data-fb="email" maxlength="200" autocomplete="email" placeholder="vas@email.cz" />
          </label>
          <p class="feedback-note" data-fb="note" hidden></p>
          <div class="feedback-actions">
            <button type="button" class="btn btn-outlined" data-fb="cancel">Zrušit</button>
            <button type="submit" class="btn btn-primary" data-fb="submit" disabled>Odeslat</button>
          </div>
        </form>
        <div class="feedback-thanks" data-fb="thanks" hidden>
          <span class="material-symbols-outlined" aria-hidden="true">favorite</span>
          <p><strong>Děkujeme za zpětnou vazbu!</strong> Pomáhá nám aplikaci zlepšovat.</p>
          <button type="button" class="btn btn-primary" data-fb="done">Zavřít</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(el);

  const q = <T extends HTMLElement>(name: string): T => el.querySelector<T>(`[data-fb="${name}"]`)!;
  const stars = [...el.querySelectorAll<HTMLButtonElement>('.feedback-star')];
  const text = q<HTMLTextAreaElement>('text');
  const missing = q<HTMLTextAreaElement>('missing');
  const about = q<HTMLTextAreaElement>('about');
  const email = q<HTMLInputElement>('email');
  const submit = q<HTMLButtonElement>('submit');
  const note = q<HTMLParagraphElement>('note');

  const setRating = (v: number | null, focus = false): void => {
    rating = v;
    stars.forEach((s, i) => {
      const on = v !== null && i < v;
      s.classList.toggle('on', on);
      s.setAttribute('aria-checked', String(v === i + 1));
      s.tabIndex = (v === null ? i === 0 : v === i + 1) ? 0 : -1;
    });
    if (focus && v !== null) stars[v - 1]?.focus();
    update();
  };
  const emailOk = (): boolean => email.value.trim() === '' || email.checkValidity();
  const update = (): void => {
    const any = rating !== null || text.value.trim() !== '' || missing.value.trim() !== '' || about.value.trim() !== '';
    submit.disabled = !isMeasuring() || !any || !emailOk();
    email.setAttribute('aria-invalid', String(!emailOk()));
  };

  // Náhled při najetí myší: hvězdička a všechny předchozí slabě vybarvené.
  const preview = (n: number): void => stars.forEach((s, i) => s.classList.toggle('hover', i < n));
  q('stars').addEventListener('mouseleave', () => preview(0));
  stars.forEach((s, i) => {
    s.addEventListener('mouseenter', () => preview(i + 1));
    s.addEventListener('click', () => setRating(rating === i + 1 ? null : i + 1));
    s.addEventListener('keydown', (e) => {
      const cur = rating ?? 0;
      if (e.key === 'ArrowRight' || e.key === 'ArrowUp') setRating(Math.min(5, cur + 1), true);
      else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') setRating(Math.max(1, cur - 1), true);
      else return;
      e.preventDefault();
    });
  });
  for (const f of [text, missing, about, email]) f.addEventListener('input', update);

  q<HTMLFormElement>('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = true; // během odesílání nejde odeslat podruhé
    note.hidden = true;
    const ok = await sendFeedback({
      rating,
      text: text.value,
      missing: missing.value,
      about: about.value,
      email: email.value,
      mode: getAppMode(),
      view: getIs3dActive() ? '3d' : '2d',
    });
    if (!ok) {
      // Odpověď zůstává ve formuláři — jde odeslat znovu.
      note.textContent = 'Zpětnou vazbu se nepodařilo odeslat. Zkuste to prosím znovu — odesílání může blokovat rozšíření prohlížeče.';
      note.hidden = false;
      update();
      return;
    }
    q('form').hidden = true;
    q('thanks').hidden = false;
    // Kdo odpověděl, tomu se tlačítko nad mapou už neukazuje (state/feedbackSent.ts).
    markFeedbackSent();
    const mapBtn = document.getElementById('btn-feedback');
    if (mapBtn) mapBtn.hidden = true;
    q<HTMLButtonElement>('done').focus();
  });

  q('close').addEventListener('click', closeFeedbackModal);
  q('cancel').addEventListener('click', closeFeedbackModal);
  q('done').addEventListener('click', closeFeedbackModal);
  el.addEventListener('click', (e) => {
    if (e.target === el) closeFeedbackModal();
  });

  // Reset formuláře při každém otevření po odeslání.
  el.addEventListener('fb-open', () => {
    if (!q('thanks').hidden) {
      q('thanks').hidden = true;
      q('form').hidden = false;
      text.value = missing.value = about.value = email.value = '';
      setRating(null);
    }
    note.hidden = isMeasuring();
    note.textContent = isMeasuring()
      ? ''
      : isMeasuringBlocked()
        ? 'Zpětnou vazbu teď nejde odeslat — odesílání nejspíš blokuje rozšíření prohlížeče (blokátor reklam).'
        : 'Zpětnou vazbu lze odeslat jen na superjvf.cz.';
    update();
  });
  return el;
}

/** Zachycení fokusu otevřeného formuláře (`null` = zavřený). */
let releaseFocus: (() => void) | null = null;

function closeFeedbackModal(): void {
  if (overlay) overlay.style.display = 'none';
  releaseFocus?.();
  releaseFocus = null;
}

/** Otevře formulář zpětné vazby (`via` = odkud, pro měření). */
export function openFeedbackModal(via: Via): void {
  overlay ??= build();
  overlay.dispatchEvent(new Event('fb-open'));
  overlay.style.display = 'flex';
  track('feedback_open', { via });
  // Fokus na hvězdičku s tabindex 0; tabulátor zůstává ve formuláři, Escape
  // zavře jen formulář a fokus se vrátí na tlačítko, které ho otevřelo.
  const dialog = overlay.querySelector<HTMLElement>('[role="dialog"]') ?? overlay;
  const star = overlay.querySelector<HTMLButtonElement>('.feedback-star[tabindex="0"]');
  if (releaseFocus) star?.focus();
  else releaseFocus = openModalFocus(dialog, { initialFocus: star, onEscape: closeFeedbackModal });
}
