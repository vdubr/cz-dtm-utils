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
export declare function extractText(val: unknown): string | null;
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
export declare const XML_ENTITY_OPTIONS: {
    readonly enabled: true;
    readonly maxTotalExpansions: number;
};
/**
 * `tagValueProcessor` pro `XMLParser`: hodnoty identifikátorů se nepřevádějí
 * na čísla (`parseTagValue`), ale zůstávají doslova jako text. Jinak by
 * `00123` ztratilo úvodní nuly a `1e5` se změnilo na `100000` — ID by pak
 * neodpovídalo souboru ani protokolu chyb IS DMVS. `null` = „neparsovat".
 */
export declare function keepIdentifierText(tagName: string, value: string): string | null;
/**
 * `XMLParser` se společnými volbami všech parserů JVF / dialektů / protokolu
 * chyb. Liší se jen tím, které elementy jsou vždy pole (`isArray`).
 */
export declare function createJvfXmlParser(isArray: NonNullable<X2jOptions['isArray']>): XMLParser;
/**
 * Hodnota z `fast-xml-parser` jako pole: pole beze změny, jednotlivá hodnota
 * → `[x]`, chybějící (`null`/`undefined`) → `[]`.
 */
export declare function asArray(v: unknown): unknown[];
/** Jako `asArray`, ale jen prvky, které jsou objekty (elementy s potomky). */
export declare function asObjectArray(v: unknown): Record<string, unknown>[];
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
export declare function pickChild(obj: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> | undefined;
/**
 * Extract a primitive attribute value from a parsed element value.
 * Handles the `{#text: ..., @_xmlns: ...}` wrapper form.
 */
export declare function extractAttributeValue(val: unknown): string | number | boolean | null;
//# sourceMappingURL=xml-helpers.d.ts.map