/**
 * Sdílený stav motivu aplikace (světlý / tmavý).
 *
 * Mění ho jen přepínač v hlavičce (`ui/toggle3d.ts` → `setTheme`). Promítnutí
 * do DOM (atribut `data-theme` na `<html>`, podle kterého se řídí CSS, barva
 * `theme-color`, pozadí mapy a 3D scény, ikona tlačítka) dělá posluchač
 * v `toggle3d.ts`; kód, který motiv potřebuje (varianty podvrstev překryvů
 * pro tmavý motiv), ho čte odsud — ne z atributu `data-theme`.
 *
 * Motiv se mezi návštěvami neukládá; výchozí je světlý. Stejný vzor
 * singletonu jako `basemapChoice` / `viewMode`.
 */

export type Theme = 'light' | 'dark';

let theme: Theme = 'light';

type Listener = (theme: Theme) => void;
const listeners = new Set<Listener>();

export function getTheme(): Theme {
  return theme;
}

/** Nastaví motiv a při skutečné změně oznámí posluchačům (v pořadí přihlášení). */
export function setTheme(value: Theme): void {
  if (theme === value) return;
  theme = value;
  for (const listener of listeners) listener(theme);
}

/** Přihlásí odběr změn motivu. Vrací funkci pro odhlášení. */
export function subscribeTheme(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}
