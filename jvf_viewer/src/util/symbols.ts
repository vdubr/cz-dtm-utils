/** Adresář SVG značek servírovaných z `public/symboly/`. */
export const SVG_BASE = `${import.meta.env.BASE_URL}symboly/`;

const svgTexts = new Map<string, Promise<string>>();

/**
 * Text SVG značky (`file` relativně k `public/symboly/`), stažený jednou na
 * soubor — další volání vrací stejný Promise. Při chybě sítě nebo ne-OK
 * odpovědi prázdný řetězec.
 */
export function fetchSymbolSvg(file: string): Promise<string> {
  let p = svgTexts.get(file);
  if (!p) {
    p = fetch(SVG_BASE + file)
      .then((r) => (r.ok ? r.text() : ''))
      .catch(() => '');
    svgTexts.set(file, p);
  }
  return p;
}
