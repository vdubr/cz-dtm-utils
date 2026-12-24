// Nejdřív celé veřejné API 1.4.3 (doménové typy, ENTITY_CATALOG=1.4.3 pro
// zpětnou kompatibilitu, enumy, sdílené atributy, registr verzí)…
export * from './1.4.3/index.js';

// …a poté verzní router, jehož `parseJvfDtm` (dispatch dle verze, R3/R4)
// přebíjí stejnojmenný export z 1.4.3 (explicitní re-export uvedený jako
// poslední má v použitém bundleru přednost před `export *`).
export {
  parseJvfDtm,
  parseJvfDtmWithData,
  getEntityCatalog,
  getEnumLabels,
  getBooleanAttrs,
  labelForAttribute,
  resolveDtmVersion,
  resolveDialectVersion,
  detectVersionString,
  sniffVersionByStructure,
  isErrorProtocolXml,
} from './router.js';
export type { EntityCatalog, EntityMeta as CatalogEntityMeta, GeomKind } from './catalog.js';

// Data verzí (katalog, číselníky, styly) — 1.4.3 vždy, ostatní verze až po
// `loadVersionData` (čtenáři výše jsou synchronní a čtou mezipaměť).
export { loadVersionData, isVersionDataLoaded } from './versionData.js';
export type { VersionData } from './versionData.js';
// Popis verzí (struktura XSD → jádro parseru, načítač dat) — R7.
export { VERSION_DESCRIPTORS } from './versionDescriptors.js';
export type { VersionDescriptor } from './versionDescriptors.js';

// Registr dialektů (UDM, ŽXML) — detekce a parsování.
export { PARSER_DIALECTS, getParserDialect } from './dialects/registry.js';
export type { ParserDialect } from './dialects/registry.js';
export { parseStaniceniData } from './dialects/zxml.js';

// UDM (Univerzální datový model ČKZ) — přímý vstup bez routeru.
export { parseUdm, detectUdmVersionString } from './udm-2.1.1/parser.js';

// Vzhled objektů dialektů (barvy, tloušťky, vzory linií, symboly, natočení)
// — viewer i export do CAD.
export {
  getStyleTable,
  getExtensionTable,
  getObjectStyle,
  resolveAppearance,
  resolveExtensionAppearance,
  resolveRepresentativeAppearance,
  resolveRotationDeg,
  usesDialectStyle,
} from './styles/resolve.js';
export type { Appearance, AttrRule, CaseRule, LineStroke, LineSymbol, ObjectStyle, StyleTable } from './styles/types.js';
// Pořadí vzhledu dialekt → rozšíření číselníku → Katalog DTM ČR — jediné
// místo pro viewer i export do CAD.
export {
  listLookVariants,
  lookSourceOf,
  OTHER_VALUES_LABEL,
  resolveLook,
  resolveRepresentativeLook,
} from './styles/look.js';
export type { LookOptions, LookVariant, ResolvedLook } from './styles/look.js';
export { listStyleVariants, type StyleVariant } from './styles/variants.js';
export { endConnectors, offsetPolyline, pointsAlongLine, type PointAlong } from './styles/lineGeometry.js';

// Katalog kartografických symbolů DTM ČR (ČÚZK) — vzhled čistého JVF DTM
// podle typu geometrie a hodnot atributů (viewer i export do CAD).
export {
  SYMBOLOGY as KATALOG_SYMBOLOGY,
  FALLBACK_COLORS as KATALOG_FALLBACK_COLORS,
  DEFAULT_COLOR as KATALOG_DEFAULT_COLOR,
} from './katalog/symbology.js';
export type { ObjectSymbology, SymbolVariant } from './katalog/symbology.js';
export { VARIANT_ATTR as KATALOG_VARIANT_ATTR } from './katalog/variantAttrMap.js';
export {
  katalogGeomOf,
  parseKatalogLineStyle,
  resolveKatalogLook,
  resolveKatalogRepresentativeLook,
  resolveKatalogVariantLooks,
  resolveKatalogVariantValue,
} from './katalog/resolve.js';
export type { KatalogGeom, KatalogLook } from './katalog/resolve.js';
export {
  katalogLookToAppearance,
  katalogSymbolId,
  resolveKatalogAppearance,
  resolveKatalogRepresentativeAppearance,
} from './katalog/appearance.js';
// Tabulky vzhledu dialektů (UDM_STYLES, ZXML_STYLES) se z kořene
// neexportují — jsou součástí dat verze (`getStyleTable` po
// `loadVersionData`); vzhled záznamu řeší getObjectStyle / resolveAppearance.
export type { UdmAppearance, UdmAttrRule, UdmObjectStyle } from './udm-2.1.1/generated/styles.js';

// Protokol chyb (ServisJVFDTM/ProtokolChyb) — samostatný artefakt (R5).
export { parseErrorProtocol } from './1.5.0.1/error-protocol.js';
export type { ErrorProtocol, ProtokolKontrola, ProtokolChyba } from 'jvf-dtm-types';
