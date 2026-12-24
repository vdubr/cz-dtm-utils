/**
 * Úchyt pro změnu šířky bočního panelu (Přehled prvků, panel kontroly) na
 * jeho levém okraji: tažení myší a z klávesnice šipky vlevo / vpravo
 * (R9 zadání pristupnost-panelu) — úchyt je `role="separator"` se svou
 * zastávkou tabulátoru, šipka vlevo panel rozšíří, vpravo zúží, vždy
 * o `KEY_STEP_PX` ve stejných mezích jako myš.
 */

/** Krok šířky panelu jedním stiskem šipky. */
export const KEY_STEP_PX = 24;
/** Největší šířka panelu jako podíl šířky okna. */
const MAX_WIDTH_RATIO = 0.6;

/** Šířka panelu omezená na `[minWidth, 60 % okna]`. */
export function clampPanelWidth(width: number, minWidth: number, windowWidth: number): number {
  return Math.max(minWidth, Math.min(windowWidth * MAX_WIDTH_RATIO, width));
}

export function attachPanelResize(
  handle: HTMLElement,
  panel: HTMLElement,
  opts: { minWidth: number; label: string },
): void {
  const { minWidth } = opts;
  handle.setAttribute('role', 'separator');
  handle.setAttribute('aria-orientation', 'vertical');
  handle.setAttribute('aria-label', opts.label);
  handle.tabIndex = 0;

  const setWidth = (width: number): void => {
    const next = clampPanelWidth(width, minWidth, window.innerWidth);
    panel.style.width = `${next}px`;
    syncAria(next);
  };
  const syncAria = (width = panel.offsetWidth): void => {
    handle.setAttribute('aria-valuemin', String(minWidth));
    handle.setAttribute('aria-valuemax', String(Math.round(window.innerWidth * MAX_WIDTH_RATIO)));
    handle.setAttribute('aria-valuenow', String(Math.round(width)));
  };
  handle.addEventListener('focus', () => syncAria());

  // Myš: tažení levého okraje (beze změny chování).
  handle.addEventListener('mousedown', (e) => {
    e.preventDefault();
    const startX = e.clientX;
    const startWidth = panel.offsetWidth;

    function onMove(ev: MouseEvent): void {
      setWidth(startWidth + startX - ev.clientX);
    }
    function onUp(): void {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
    }
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  });

  // Klávesnice: úchyt je na levém okraji — šipka vlevo panel rozšíří.
  handle.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
    e.preventDefault();
    setWidth(panel.offsetWidth + (e.key === 'ArrowLeft' ? KEY_STEP_PX : -KEY_STEP_PX));
  });
}
