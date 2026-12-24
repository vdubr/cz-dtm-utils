/**
 * Výběr prvku v mapě — **jediný stav** „co je vybráno" pro 2D i 3D.
 *
 * Vybrat lze prvek (řádek Přehledu prvků, klik do mapy) nebo nález kontroly
 * (řádek panelu chyb); `source` říká, který panel výběr drží. Panely si dál
 * pamatují vlastní věci k výběru (aktivní řádek, celý objekt chyby), ale
 * po přepnutí 2D ↔ 3D obnovuje zvýraznění `view/viewSync.ts` odsud.
 *
 * Stejný vzor singletonu jako ostatní stavové moduly (`state/viewMode.ts`).
 */

/** Panel, ze kterého výběr pochází. */
export type SelectionSource = 'features' | 'errors';

export interface Selection {
  /** Objektový typ (`elementName`, u nálezu `TopologyError.objektovyTyp`). */
  readonly elementName: string;
  /** Klíč záznamu vieweru, nebo holé DTM ID (nález kontroly). */
  readonly objectId: string;
  readonly source: SelectionSource;
}

export type SelectionListener = (selection: Selection | null) => void;

let current: Selection | null = null;
const listeners = new Set<SelectionListener>();

function sameSelection(a: Selection | null, b: Selection | null): boolean {
  if (a === null || b === null) return a === b;
  return a.elementName === b.elementName && a.objectId === b.objectId && a.source === b.source;
}

function notify(): void {
  for (const listener of listeners) listener(current);
}

/** Aktuální výběr (`null` = nic vybráno). */
export function getSelection(): Selection | null {
  return current;
}

/** Nastaví výběr (nahradí předchozí, i z jiného panelu). Posluchače volá jen při změně. */
export function setSelection(selection: Selection | null): void {
  const next = selection ? { ...selection } : null;
  if (sameSelection(current, next)) return;
  current = next;
  notify();
}

/**
 * Zruší výběr. S `source` jen tehdy, když výběr pochází z daného panelu
 * (zavření panelu chyb nezruší výběr prvku a naopak).
 */
export function clearSelection(source?: SelectionSource): void {
  if (current === null) return;
  if (source !== undefined && current.source !== source) return;
  current = null;
  notify();
}

/** Odběr změny výběru. Vrací funkci pro odhlášení. */
export function subscribeSelection(listener: SelectionListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
