/**
 * Fokus v modálních oknech (O aplikaci, Legenda, potvrzení, protokol chyb,
 * zpětná vazba): při otevření přesune fokus do okna, tabulátor nechá
 * kroužit uvnitř a po zavření vrátí fokus tam, odkud bylo okno otevřeno.
 *
 * Okna se mohou vrstvit (potvrzení nad Legendou) — fokus zachytává a na
 * Escape reaguje jen to nejvyšší. Co Escape udělá (zavřít okno), určuje
 * okno samo (`onEscape`); stisk se dál nešíří, takže nezavře zároveň
 * Přehled prvků, panel kontroly ani nižší okno.
 */

const FOCUSABLE = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
].join(', ');

interface OpenModal {
  dialog: HTMLElement;
  /** Prvek s fokusem před otevřením (kam se fokus vrátí). */
  returnTo: HTMLElement | null;
  onEscape?: () => void;
}

/** Otevřená okna — poslední je nahoře. */
const stack: OpenModal[] = [];

function isShown(el: HTMLElement): boolean {
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
}

/** Viditelné ovladatelné prvky okna (karty) v pořadí dokumentu. */
export function focusablesIn(dialog: HTMLElement): HTMLElement[] {
  return [...dialog.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(isShown);
}

function focusFirst(dialog: HTMLElement): void {
  const target = focusablesIn(dialog)[0];
  if (target) {
    target.focus();
    return;
  }
  // Okno bez ovládacích prvků: fokus na okno samotné.
  if (!dialog.hasAttribute('tabindex')) dialog.tabIndex = -1;
  dialog.focus();
}

function top(): OpenModal | undefined {
  return stack[stack.length - 1];
}

/**
 * Klávesy nejvyššího okna (capture na `window` — dřív než posluchači na
 * `document`): Escape zavře okno, tabulátor na okraji okna přeskočí na
 * druhý konec (fokus okno neopustí).
 */
function onKeydown(e: KeyboardEvent): void {
  const current = top();
  if (!current) return;
  if (e.key === 'Escape' && current.onEscape) {
    e.stopPropagation();
    e.preventDefault();
    current.onEscape();
    return;
  }
  if (e.key !== 'Tab') return;
  const items = focusablesIn(current.dialog);
  if (items.length === 0) {
    e.preventDefault();
    return;
  }
  const active = document.activeElement as HTMLElement | null;
  const index = active ? items.indexOf(active) : -1;
  const inside = active !== null && current.dialog.contains(active);
  if (e.shiftKey && (index === 0 || !inside || active === current.dialog)) {
    e.preventDefault();
    items[items.length - 1]!.focus();
  } else if (!e.shiftKey && (index === items.length - 1 || !inside)) {
    e.preventDefault();
    items[0]!.focus();
  }
}

/** Pojistka: fokus, který se dostal mimo nejvyšší okno, vrátit dovnitř. */
function onFocusIn(e: FocusEvent): void {
  const current = top();
  const target = e.target as Node | null;
  if (!current || !target || current.dialog.contains(target)) return;
  focusFirst(current.dialog);
}

/**
 * Zachytí fokus v okně `dialog` (prvek s `role="dialog"`). Fokus přejde na
 * `initialFocus`, jinak na první ovladatelný prvek okna, jinak na okno.
 * `onEscape` = co udělat při Escape, dokud je okno nahoře (zavřít ho).
 * Vrácená funkce zachytávání zruší a fokus vrátí na prvek, který ho měl
 * před otevřením (pokud ještě je v dokumentu a je vidět). Volat ji
 * opakovaně je neškodné.
 */
export function openModalFocus(
  dialog: HTMLElement,
  opts: { initialFocus?: HTMLElement | null; onEscape?: () => void } = {},
): () => void {
  const active = document.activeElement;
  const entry: OpenModal = {
    dialog,
    returnTo: active instanceof HTMLElement && active !== document.body && !dialog.contains(active) ? active : null,
    onEscape: opts.onEscape,
  };
  if (stack.length === 0) {
    window.addEventListener('keydown', onKeydown, true);
    document.addEventListener('focusin', onFocusIn);
  }
  stack.push(entry);
  if (opts.initialFocus && isShown(opts.initialFocus)) opts.initialFocus.focus();
  else focusFirst(dialog);

  let released = false;
  return () => {
    if (released) return;
    released = true;
    const index = stack.indexOf(entry);
    if (index >= 0) stack.splice(index, 1);
    if (stack.length === 0) {
      window.removeEventListener('keydown', onKeydown, true);
      document.removeEventListener('focusin', onFocusIn);
    }
    const back = entry.returnTo;
    const below = top();
    if (back && back.isConnected && isShown(back) && (!below || below.dialog.contains(back))) back.focus();
    else if (below) focusFirst(below.dialog);
  };
}
