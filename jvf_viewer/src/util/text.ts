/** Výčet česky: „A", „A a B", „A, B a C" (spojka posledního členu volitelná, např. „ i "). */
export function joinCs(items: readonly string[], last = ' a '): string {
  if (items.length < 2) return items[0] ?? '';
  return `${items.slice(0, -1).join(', ')}${last}${items[items.length - 1]}`;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Escapuje text pro vložení do HTML (obsah i hodnota atributu). */
export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);
}

/** Český tvar podle počtu: 1 → `one`, 2–4 → `few`, jinak (0, 5+, …) → `many`. */
export function plural(n: number, one: string, few: string, many: string): string {
  return n === 1 ? one : n > 1 && n < 5 ? few : many;
}
