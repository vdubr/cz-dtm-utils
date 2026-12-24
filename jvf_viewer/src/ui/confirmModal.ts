/**
 * Generický confirm/alert modal s konfigurovatelnými tlačítky.
 *
 * Singleton — používá DOM elementy `#confirm-modal*` z `index.html`.
 * Volání `showConfirm` vrací Promise s labelem zvoleného tlačítka, nebo
 * `null` při zavření přes křížek / Escape / klik mimo dialog.
 *
 * Fokus (`ui/modalFocus.ts`): po otevření na hlavním tlačítku (`primary`,
 * jinak na prvním), tabulátor zůstává v dialogu, po zavření
 * se vrátí na prvek, který dialog otevřel.
 */
import { openModalFocus } from './modalFocus.js';

interface ConfirmButton {
  /** Text na tlačítku. Stejný řetězec se vrací z Promise jako identifikátor volby. */
  label: string;
  /** Vizuální styl. Default `secondary`. */
  variant?: 'primary' | 'secondary' | 'danger';
}

interface ConfirmOptions {
  title: string;
  /** HTML obsah těla modalu. Volající je zodpovědný za escapování. */
  bodyHtml: string;
  buttons: ConfirmButton[];
}

let initialized = false;
let currentResolve: ((value: string | null) => void) | null = null;
/** Zachycení fokusu otevřeného dialogu (`null` = zavřený). */
let releaseFocus: (() => void) | null = null;

/** Zavře dialog s volbou `value` (`null` = zrušeno). */
function finish(value: string | null): void {
  if (currentResolve) {
    currentResolve(value);
    currentResolve = null;
  }
  const overlay = document.getElementById('confirm-modal');
  if (overlay) overlay.style.display = 'none';
  releaseFocus?.();
  releaseFocus = null;
}

function ensureInit(): void {
  if (initialized) return;
  initialized = true;

  const overlay = document.getElementById('confirm-modal');
  const closeBtn = document.getElementById('confirm-modal-close');
  if (!overlay || !closeBtn) return;

  closeBtn.addEventListener('click', () => finish(null));

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay) finish(null);
  });
}

export function showConfirm(opts: ConfirmOptions): Promise<string | null> {
  ensureInit();

  const overlay = document.getElementById('confirm-modal');
  const titleEl = document.getElementById('confirm-modal-title');
  const bodyEl = document.getElementById('confirm-modal-body');
  const footerEl = document.getElementById('confirm-modal-footer');
  if (!overlay || !titleEl || !bodyEl || !footerEl) {
    return Promise.resolve(null);
  }

  // Pokud je už nějaký dialog otevřen, ten první se zruší (resolve null).
  if (currentResolve) {
    currentResolve(null);
    currentResolve = null;
  }

  titleEl.textContent = opts.title;
  bodyEl.innerHTML = opts.bodyHtml;
  footerEl.innerHTML = '';

  const buttons: HTMLButtonElement[] = [];
  for (const btn of opts.buttons) {
    const el = document.createElement('button');
    const variant = btn.variant ?? 'secondary';
    el.type = 'button';
    el.className = `btn btn-${variant}`;
    el.dataset['variant'] = variant;
    el.textContent = btn.label;
    el.addEventListener('click', () => finish(btn.label));
    footerEl.appendChild(el);
    buttons.push(el);
  }

  overlay.style.display = 'flex';
  // Nevratná akce (`danger`, např. odebrat projekt) fokus nedostane — Enter
  // hned po otevření ji nemá potvrdit.
  const main = buttons.find((b) => b.dataset['variant'] === 'primary') ?? buttons[0];
  if (releaseFocus) {
    // Dialog nahradil předchozí (ten se zrušil) — fokus už je zachycený,
    // návrat zůstává na prvek, který otevřel ten první.
    main?.focus();
  } else {
    const dialog = overlay.querySelector<HTMLElement>('[role="dialog"]') ?? overlay;
    releaseFocus = openModalFocus(dialog, { initialFocus: main, onEscape: () => finish(null) });
  }

  return new Promise((resolve) => {
    currentResolve = resolve;
  });
}
