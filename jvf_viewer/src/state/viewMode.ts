/**
 * Sdílený stav „je aktivní 2D, nebo 3D zobrazení".
 *
 * Přepíná ho jen `ui/toggle3d.ts` (`setIs3dActive`); ostatní moduly stav čtou
 * (`getIs3dActive`) nebo se přihlásí k odběru. Přepnutí má **dva okamžiky**:
 *
 * 1. `onViewModeChange` — příznak se změnil. Volá se hned na začátku
 *    přepnutí, **před** stavbou 3D scény / obnovou velikosti 2D mapy
 *    (měření a dotaz na parcelu se na něm ukončí).
 * 2. `onViewModeApplied` — nové zobrazení je připravené (3D scéna postavená,
 *    resp. 2D mapa má po přepnutí platnou velikost). Na něm
 *    `view/viewSync.ts` obnovuje zvýraznění výběru (`state/selection.ts`).
 *    Posluchači se volají v pořadí přihlášení.
 *
 * Stejný vzor singletonu jako `basemapChoice` / `changesetToggle`.
 */

export type ViewModeListener = (is3d: boolean) => void;
export type ViewModeAppliedListener = () => void;

let is3dActive = false;

const changeListeners = new Set<ViewModeListener>();
const appliedListeners = new Set<ViewModeAppliedListener>();

export function getIs3dActive(): boolean {
  return is3dActive;
}

/**
 * Nastaví příznak 3D a při skutečné změně hned oznámí posluchačům
 * `onViewModeChange`. Volá jen `ui/toggle3d.ts`.
 */
export function setIs3dActive(on: boolean): void {
  if (is3dActive === on) return;
  is3dActive = on;
  for (const listener of changeListeners) listener(is3dActive);
}

/** Odběr okamžiku „příznak 2D / 3D se změnil". Vrací funkci pro odhlášení. */
export function onViewModeChange(listener: ViewModeListener): () => void {
  changeListeners.add(listener);
  return () => changeListeners.delete(listener);
}

/** Odběr okamžiku „nové zobrazení je připravené". Vrací funkci pro odhlášení. */
export function onViewModeApplied(listener: ViewModeAppliedListener): () => void {
  appliedListeners.add(listener);
  return () => appliedListeners.delete(listener);
}

/** Oznámí, že nové zobrazení je připravené. Volá jen `ui/toggle3d.ts`. */
export function notifyViewModeApplied(): void {
  for (const listener of appliedListeners) listener();
}
