import { XMLParser, type X2jOptions } from 'fast-xml-parser';

/**
 * Extract text content from a parsed element value.
 *
 * fast-xml-parser represents elements like `<Foo xmlns="bar">text</Foo>` as:
 *   { "#text": "text", "@_xmlns": "bar" }
 *
 * But elements without xmlns are represented as plain primitives.
 * This helper handles both cases.
 */
export function extractText(val: unknown): string | null {
  if (val == null) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return String(val);
  if (typeof val === 'boolean') return String(val);
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const textNode = obj['#text'];
    if (textNode != null) {
      if (typeof textNode === 'string') return textNode;
      if (typeof textNode === 'number') return String(textNode);
      if (typeof textNode === 'boolean') return String(textNode);
    }
    // empty object (empty element)
    return null;
  }
  return null;
}

/** Identifikátory (`ID`, `IDZmeny`, `IDObjektu`, `IDRDTI`, …) — vždy text. */
const IDENTIFIER_TAG = /^ID(?:[A-Z]|$)/;

/**
 * Zpracování entit pro `XMLParser` (všechny parsery JVF / dialektů / protokolu).
 *
 * `fast-xml-parser` ve výchozím stavu povolí nejvýš 1 000 rozbalení entit
 * na soubor — počítá i standardní entity XML (`&quot;`, `&amp;`, `&lt;`…).
 * Reálné soubory jich mají víc (ŽXML: JSON v atributu SŽ `KonsolidacniText`
 * s tisíci `&quot;`) a načítání by spadlo. Standardní entity jsou neškodné,
 * počet se proto neomezuje; entity z DTD (útok „billion laughs") dál hlídají
 * limity délky, hloubky a počtu definic knihovny.
 */
export const XML_ENTITY_OPTIONS = {
  enabled: true,
  maxTotalExpansions: Number.MAX_SAFE_INTEGER,
} as const;

/**
 * `tagValueProcessor` pro `XMLParser`: hodnoty identifikátorů se nepřevádějí
 * na čísla (`parseTagValue`), ale zůstávají doslova jako text. Jinak by
 * `00123` ztratilo úvodní nuly a `1e5` se změnilo na `100000` — ID by pak
 * neodpovídalo souboru ani protokolu chyb IS DMVS. `null` = „neparsovat".
 */
export function keepIdentifierText(tagName: string, value: string): string | null {
  return IDENTIFIER_TAG.test(tagName) ? null : value;
}

/**
 * `XMLParser` se společnými volbami všech parserů JVF / dialektů / protokolu
 * chyb. Liší se jen tím, které elementy jsou vždy pole (`isArray`).
 */
export function createJvfXmlParser(isArray: NonNullable<X2jOptions['isArray']>): XMLParser {
  return new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    removeNSPrefix: true,
    isArray,
    // Zachová textový obsah elementů, které mohou být čistá čísla.
    parseTagValue: true,
    // ID zůstávají doslova jako text (úvodní nuly, „1e5" apod.).
    tagValueProcessor: keepIdentifierText,
    parseAttributeValue: true,
    trimValues: true,
    processEntities: XML_ENTITY_OPTIONS,
  });
}

/**
 * Hodnota z `fast-xml-parser` jako pole: pole beze změny, jednotlivá hodnota
 * → `[x]`, chybějící (`null`/`undefined`) → `[]`.
 */
export function asArray(v: unknown): unknown[] {
  return Array.isArray(v) ? v : v != null ? [v] : [];
}

/** Jako `asArray`, ale jen prvky, které jsou objekty (elementy s potomky). */
export function asObjectArray(v: unknown): Record<string, unknown>[] {
  return asArray(v).filter((x): x is Record<string, unknown> => typeof x === 'object' && x !== null);
}

/**
 * Pick the first present child among `keys` from a parsed element object.
 *
 * Historically GML elements were looked up under both the plain name
 * (`Polygon`) and the namespace-prefixed variant (`gml:Polygon`), because
 * `fast-xml-parser` can be configured either way. Since `createJvfXmlParser()` sets
 * `removeNSPrefix: true`, the prefixed variant never actually occurs at
 * runtime — callers still pass both forms defensively, so this helper keeps
 * that behaviour in one place instead of duplicating the loop everywhere.
 */
export function pickChild(
  obj: Record<string, unknown>,
  keys: readonly string[]
): Record<string, unknown> | undefined {
  for (const key of keys) {
    const val = obj[key];
    if (val != null && typeof val === 'object') {
      return val as Record<string, unknown>;
    }
  }
  return undefined;
}

/**
 * Extract a primitive attribute value from a parsed element value.
 * Handles the `{#text: ..., @_xmlns: ...}` wrapper form.
 */
export function extractAttributeValue(val: unknown): string | number | boolean | null {
  if (val == null) return null;
  if (typeof val === 'string') return val;
  if (typeof val === 'number') return val;
  if (typeof val === 'boolean') return val;
  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const textNode = obj['#text'];
    if (textNode != null) {
      if (typeof textNode === 'string') return textNode;
      if (typeof textNode === 'number') return textNode;
      if (typeof textNode === 'boolean') return textNode;
    }
    return null;
  }
  return null;
}
