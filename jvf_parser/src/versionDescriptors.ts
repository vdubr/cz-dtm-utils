/**
 * Popis verzí datového modelu pro parser (#24 R7) — jediné místo, podle
 * kterého se router, dialekty i mezipaměť dat verzí řídí:
 *   - `structure` — struktura XSD (`1.4` / `1.5`, z `JVF_VERSION_STRUCTURE`
 *     základní verze JVF) → které jádro parseru soubor čte,
 *   - `load` — dynamický import dat verze (katalog, číselníky, styly; R2).
 *
 * Přidání verze = položka sem (kompilátor hlídá úplnost proti `JvfVersion`)
 * + registr verzí / dialektů v `jvf-dtm-types`; router se nemění.
 */
import {
  DEFAULT_VERSION,
  dialectOf,
  structureOf,
  type JvfStructure,
  type JvfVersion,
} from 'jvf-dtm-types';
import type { EntityCatalog } from './catalog.js';
import type { StyleTable } from './styles/types.js';
import { ENTITY_CATALOG as CATALOG_143 } from './1.4.3/generated/entities.js';
import * as LABELS_143 from './1.4.3/generated/enum-labels.js';

/** Data jedné verze datového modelu. */
export interface VersionData {
  /** Katalog entit (`elementName` → metadata). */
  catalog: EntityCatalog;
  /** Číselníky `název atributu → { kód → popisek }`. */
  labels: Readonly<Record<string, Record<string, string>>>;
  /** Názvy `xs:boolean` atributů (v XML 0/1). */
  booleanAttrs: ReadonlySet<string>;
  /** Tabulka vzhledu dialektu (UDM, ŽXML); u čistého JVF chybí. */
  styles?: StyleTable;
  /** Rozšíření číselníků dialektu u objektů JVF (ŽXML); jinak chybí. */
  extensions?: StyleTable;
}

/** Popis verze datového modelu. */
export interface VersionDescriptor {
  /** Struktura XSD (podle základní verze JVF) — vybírá jádro parseru. */
  structure: JvfStructure;
  /** Načte data verze (`1.4.3` je v balíčku staticky, ostatní `import()`). */
  load: () => Promise<VersionData>;
}

/** Tvar generovaného modulu `enum-labels`. */
interface LabelModule {
  ENUM_LABELS: Record<string, Record<string, string>>;
  BOOLEAN_ATTRS: readonly string[];
}

function fromModules(catalog: EntityCatalog, labels: LabelModule): VersionData {
  return { catalog, labels: labels.ENUM_LABELS, booleanAttrs: new Set(labels.BOOLEAN_ATTRS) };
}

/** Data 1.4.3 — staticky, vždy v mezipaměti (R4). */
export const DATA_143: VersionData = fromModules(CATALOG_143, LABELS_143);

/** Katalog + číselníky verze dynamickým importem (oba moduly souběžně). */
async function loadCore(
  entities: Promise<{ ENTITY_CATALOG: EntityCatalog }>,
  labels: Promise<LabelModule>
): Promise<VersionData> {
  const [e, l] = await Promise.all([entities, labels]);
  return fromModules(e.ENTITY_CATALOG, l);
}

/**
 * Tabulky vzhledu ŽXML. Kódy objektů ŽXML jsou v 1.4.2.1 i 1.5.1.6 stejné,
 * obě verze proto sdílí jednu tabulku (styly SLD z LDM 1.5.0.2).
 */
async function loadZxmlStyles(): Promise<Pick<VersionData, 'styles' | 'extensions'>> {
  const m = await import('./zxml-1.5.1.6/generated/styles.js');
  return { styles: m.ZXML_STYLES, extensions: m.ZXML_JVF_EXTENSIONS };
}

/** Popis verze: struktura z registru `jvf-dtm-types` + načítač dat. */
function describe(version: JvfVersion, load: () => Promise<VersionData>): VersionDescriptor {
  const structure = structureOf(version);
  if (!structure) throw new Error(`jvf-parser: verze ${version} nemá v jvf-dtm-types základní verzi JVF`);
  return { structure, load };
}

/**
 * Popisy všech podporovaných verzí (úplnost hlídá kompilátor). Cesty importů
 * jsou literály, aby je bundler viděl a rozdělil do samostatných souborů.
 */
export const VERSION_DESCRIPTORS: Readonly<Record<JvfVersion, VersionDescriptor>> = {
  '1.4.3': describe('1.4.3', () => Promise.resolve(DATA_143)),
  '1.5.0.1': describe('1.5.0.1', () =>
    loadCore(import('./1.5.0.1/generated/entities.js'), import('./1.5.0.1/generated/enum-labels.js'))
  ),
  '1.5.0.2': describe('1.5.0.2', () =>
    loadCore(import('./1.5.0.2/generated/entities.js'), import('./1.5.0.2/generated/enum-labels.js'))
  ),
  'udm-2.1.1': describe('udm-2.1.1', async () => {
    const [core, styles] = await Promise.all([
      loadCore(import('./udm-2.1.1/generated/entities.js'), import('./udm-2.1.1/generated/enum-labels.js')),
      import('./udm-2.1.1/generated/styles.js'),
    ]);
    return { ...core, styles: styles.UDM_STYLES };
  }),
  'zxml-1.4.2.1': describe('zxml-1.4.2.1', async () => {
    const [core, styles] = await Promise.all([
      loadCore(import('./zxml-1.4.2.1/generated/entities.js'), import('./zxml-1.4.2.1/generated/enum-labels.js')),
      loadZxmlStyles(),
    ]);
    return { ...core, ...styles };
  }),
  'zxml-1.5.1.6': describe('zxml-1.5.1.6', async () => {
    const [core, styles] = await Promise.all([
      loadCore(import('./zxml-1.5.1.6/generated/entities.js'), import('./zxml-1.5.1.6/generated/enum-labels.js')),
      loadZxmlStyles(),
    ]);
    return { ...core, ...styles };
  }),
};

/** Popis verze, nebo `undefined` u neznámého id. */
export function descriptorOf(version: string): VersionDescriptor | undefined {
  return Object.hasOwn(VERSION_DESCRIPTORS, version) ? VERSION_DESCRIPTORS[version as JvfVersion] : undefined;
}

/** Je id popsaná verze čistého JVF DTM (ne dialektu)? */
export function isDescribedJvfVersion(version: string): version is JvfVersion {
  return !dialectOf(version) && descriptorOf(version) !== undefined;
}

/** Popsané verze čistého JVF DTM v pořadí popisu (od nejstarší). */
export function describedJvfVersions(): JvfVersion[] {
  return (Object.keys(VERSION_DESCRIPTORS) as JvfVersion[]).filter((v) => !dialectOf(v));
}

/**
 * Neznámá verze → nejnovější verze téhož dialektu, u JVF `DEFAULT_VERSION`
 * (graceful — volající může mít v ruce surové id ze staršího/novějšího souboru).
 */
export function knownVersion(version: string): JvfVersion {
  if (descriptorOf(version)) return version as JvfVersion;
  return dialectOf(version)?.latest ?? DEFAULT_VERSION;
}
