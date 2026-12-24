/**
 * Pohyb šipkami v seznamu s jednou zastávkou tabulátoru (pohyblivý
 * `tabindex`, R4 zadání pristupnost-panelu): položka s fokusem má
 * `tabindex="0"`, ostatní `-1`; tabulátor seznam opustí. Šipka dolů / nahoru
 * = další / předchozí viditelná položka, Home / End = první / poslední,
 * šipka vpravo / vlevo podle seznamu (rozbalit / sbalit skupinu).
 *
 * Položky se poznají podle selektoru a mají klíč v `data-focus-key` —
 * seznam se může přestavět celý (`preserve`), fokus se pak vrátí na položku
 * se stejným klíčem, a když zmizela (filtr), na nejbližší předchozí (R5).
 *
 * Čistá logika (`nextRovingIndex`, `resolveFocusKey`) je bez DOM a má unit
 * testy; zbytek pracuje s prvky stránky (seznamy nemají JS virtualizaci).
 */

/** Klávesy, které posouvají fokus v seznamu. */
const MOVE_KEYS = new Set(['ArrowDown', 'ArrowUp', 'Home', 'End']);

/**
 * Index položky, na kterou přejít klávesou `key` z položky `current`
 * (`-1` = žádná) v seznamu o `count` položkách; `null` = klávesa nepohybuje
 * nebo není kam. Na koncích seznamu se nepřetáčí.
 */
export function nextRovingIndex(key: string, current: number, count: number): number | null {
  if (count <= 0) return null;
  switch (key) {
    case 'ArrowDown':
      return current < 0 ? 0 : Math.min(current + 1, count - 1);
    case 'ArrowUp':
      return current < 0 ? 0 : Math.max(current - 1, 0);
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return null;
  }
}

/**
 * Klíč položky, která má po změně seznamu převzít fokus (a `tabindex="0"`):
 * `wanted`, pokud v seznamu zůstal; jinak nejbližší předchozí položka podle
 * původního pořadí `previousKeys`, která zůstala; jinak nejbližší
 * následující; jinak první dostupná (`available` v pořadí seznamu).
 */
export function resolveFocusKey(
  wanted: string | null,
  previousKeys: readonly string[],
  available: readonly string[],
): string | null {
  if (available.length === 0) return null;
  if (wanted === null) return available[0]!;
  const has = new Set(available);
  if (has.has(wanted)) return wanted;
  const at = previousKeys.indexOf(wanted);
  if (at >= 0) {
    for (let i = at - 1; i >= 0; i--) if (has.has(previousKeys[i]!)) return previousKeys[i]!;
    for (let i = at + 1; i < previousKeys.length; i++) if (has.has(previousKeys[i]!)) return previousKeys[i]!;
  }
  return available[0]!;
}

/**
 * Výsledek šipky vpravo / vlevo v seznamu: `true` = obslouženo (fokus
 * zůstává), klíč = přejít na položku s tímto klíčem, `false` = nic.
 */
type ArrowResult = boolean | string;

export interface RovingFocusOptions {
  /**
   * Selektor položek seznamu; každá má `data-focus-key` a vzniká
   * s `tabindex="-1"` (stejně tak její ovládací prvky) — zastávku
   * tabulátoru (`0`) pak dostane jen aktuální.
   */
  itemSelector: string;
  /** Šipka vpravo na položce (rozbalit skupinu). */
  onExpand?: (item: HTMLElement) => ArrowResult;
  /** Šipka vlevo na položce (sbalit skupinu, z řádku na hlavičku). */
  onCollapse?: (item: HTMLElement) => ArrowResult;
  /**
   * Ovládací prvky patřící k položce (oko v hlavičce skupiny) — jsou
   * v pořadí tabulátoru jen u aktuální položky, hned za ní.
   */
  companionsOf?: (item: HTMLElement) => HTMLElement[];
  /** Položka, ke které patří ovládací prvek `el` (šipky fungují i z něj). */
  itemOf?: (el: HTMLElement) => HTMLElement | null;
}

export interface RovingFocus {
  /**
   * Přestaví seznam (`render`) a zachová aktuální položku podle klíče;
   * byl-li fokus v seznamu, vrátí ho tam (i na ovládací prvek položky).
   */
  preserve(render: () => void): void;
  /** Udělá z položky s klíčem `key` aktuální (`tabindex="0"`), s `focus` i s fokusem. */
  focusKey(key: string, opts?: { focus?: boolean }): boolean;
  /** Srovná `tabindex` po změně viditelnosti položek (hledání, sbalení skupiny). */
  sync(): void;
}

/** Položka není skrytá (`hidden`, `display: none` v inline stylu) až po kontejner. */
function isShownWithin(el: HTMLElement, container: HTMLElement): boolean {
  for (let node: HTMLElement | null = el; node && node !== container; node = node.parentElement) {
    if (node.hidden || node.style.display === 'none') return false;
  }
  return true;
}

export function attachRovingFocus(container: HTMLElement, opts: RovingFocusOptions): RovingFocus {
  const { itemSelector } = opts;
  const companionsOf = opts.companionsOf ?? (() => []);
  /** Klíč aktuální položky (ta s `tabindex="0"`). */
  let currentKey: string | null = null;

  const allItems = (): HTMLElement[] => [...container.querySelectorAll<HTMLElement>(itemSelector)];
  const visibleItems = (): HTMLElement[] => allItems().filter((el) => isShownWithin(el, container));
  const keyOf = (el: HTMLElement): string => el.dataset['focusKey'] ?? '';

  /** Položka seznamu, ke které patří prvek `el` (sama položka nebo její ovládací prvek). */
  function itemFor(el: HTMLElement | null): HTMLElement | null {
    if (!el || !container.contains(el)) return null;
    if (el.matches(itemSelector)) return el;
    return opts.itemOf?.(el) ?? null;
  }

  /** Viditelná položka s klíčem `key`, nebo `null`. */
  function findItem(key: string): HTMLElement | null {
    const el = container.querySelector<HTMLElement>(`[data-focus-key="${CSS.escape(key)}"]`);
    return el && el.matches(itemSelector) && isShownWithin(el, container) ? el : null;
  }

  /**
   * Z `current` udělá jedinou zastávku tabulátoru (s jejími ovládacími
   * prvky). Položky a ovládací prvky vznikají s `tabindex="-1"` (stará
   * zastávka se najde selektorem) — seznam má i tisíce řádků a průchod
   * všemi by zdržel přestavbu.
   */
  function applyTabIndex(current: HTMLElement | null): void {
    const on = current ? [current, ...companionsOf(current)] : [];
    container.querySelectorAll<HTMLElement>('[tabindex="0"]').forEach((el) => {
      if (!on.includes(el)) el.tabIndex = -1;
    });
    for (const el of on) el.tabIndex = 0;
  }

  /** Vybere aktuální položku podle `currentKey` (zmizela → předchozí podle `previousKeys`). */
  function settle(previousKeys: readonly string[]): HTMLElement | null {
    let current = currentKey === null ? null : findItem(currentKey);
    if (!current) {
      const items = visibleItems();
      const key = resolveFocusKey(currentKey, previousKeys, items.map(keyOf));
      current = items.find((el) => keyOf(el) === key) ?? null;
    }
    currentKey = current ? keyOf(current) : null;
    applyTabIndex(current);
    return current;
  }

  function moveTo(item: HTMLElement): void {
    currentKey = keyOf(item);
    applyTabIndex(item);
    item.focus();
  }

  container.addEventListener('focusin', (e) => {
    const item = itemFor(e.target as HTMLElement);
    if (!item || keyOf(item) === currentKey) return;
    currentKey = keyOf(item);
    applyTabIndex(item);
  });

  container.addEventListener('keydown', (e) => {
    if (e.altKey || e.ctrlKey || e.metaKey || e.defaultPrevented) return;
    const target = e.target as HTMLElement;
    const item = itemFor(target);
    if (!item) return;

    if (MOVE_KEYS.has(e.key)) {
      const items = visibleItems();
      const next = nextRovingIndex(e.key, items.indexOf(item), items.length);
      if (next === null) return;
      e.preventDefault();
      moveTo(items[next]!);
      return;
    }
    if (target !== item) return; // ovládací prvek položky — jen šipky nahoru / dolů

    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      const handler = e.key === 'ArrowRight' ? opts.onExpand : opts.onCollapse;
      const result = handler?.(item) ?? false;
      if (result === false) return;
      e.preventDefault();
      if (typeof result === 'string') api.focusKey(result, { focus: true });
      return;
    }
    // Řádek s `role="button"` (ne skutečné tlačítko): Enter / mezerník = klik.
    if ((e.key === 'Enter' || e.key === ' ') && item.getAttribute('role') === 'button'
      && !(item instanceof HTMLButtonElement)) {
      e.preventDefault();
      item.click();
    }
  });

  const api: RovingFocus = {
    preserve(render) {
      const active = document.activeElement as HTMLElement | null;
      const focusedItem = itemFor(active);
      const companionIndex = focusedItem && active !== focusedItem
        ? companionsOf(focusedItem).indexOf(active!)
        : -1;
      const previousKeys = currentKey === null ? [] : allItems().map(keyOf);
      render();
      const current = settle(previousKeys);
      if (!focusedItem || !current) return;
      // Fokus byl v seznamu — vrátit ho (bez odrolování: pozici drží volající).
      const target = companionIndex >= 0 ? companionsOf(current)[companionIndex] ?? current : current;
      target.focus({ preventScroll: true });
    },
    focusKey(key, { focus = false } = {}) {
      const item = findItem(key);
      if (!item) return false;
      currentKey = key;
      applyTabIndex(item);
      if (focus) item.focus();
      return true;
    },
    sync() {
      settle(allItems().map(keyOf));
    },
  };
  return api;
}
