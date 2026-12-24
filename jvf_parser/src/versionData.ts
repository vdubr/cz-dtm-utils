/**
 * Data verzí datového modelu (katalog entit, číselníky, booleany, styly
 * a rozšíření dialektu) — **načítají se až podle verze souboru** (#24, R2–R4).
 *
 * Generovaná data každé verze mají stovky kB; dřív se při importu parseru
 * načetla všechna najednou. Teď:
 *   - `1.4.3` (`DEFAULT_VERSION`, re-export z kořene balíčku) je v mezipaměti
 *     vždy (statický import),
 *   - ostatní verze se načtou dynamickým importem `loadVersionData(verze)` —
 *     bundler z nich udělá samostatné soubory,
 *   - čtenáři (`getEntityCatalog`, `getEnumLabels`, `getBooleanAttrs`,
 *     `labelForAttribute`, `getStyleTable`, `getExtensionTable`,
 *     `usesDialectStyle` …) zůstávají **synchronní** a čtou mezipaměť;
 *     nenačtená verze je chyba (R3), nikdy tichý pád na data jiné verze.
 */
import { DEFAULT_VERSION, dialectOf, isSupportedVersion, type JvfVersion } from 'jvf-dtm-types';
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

/** Tvar generovaného modulu `enum-labels`. */
interface LabelModule {
  ENUM_LABELS: Record<string, Record<string, string>>;
  BOOLEAN_ATTRS: readonly string[];
}

function fromModules(catalog: EntityCatalog, labels: LabelModule): VersionData {
  return { catalog, labels: labels.ENUM_LABELS, booleanAttrs: new Set(labels.BOOLEAN_ATTRS) };
}

/** Data 1.4.3 — staticky, vždy v mezipaměti (R4). */
const DATA_143: VersionData = fromModules(CATALOG_143, LABELS_143);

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

/**
 * Načítače dat podle verze — každá podporovaná verze musí mít záznam
 * (úplnost hlídá kompilátor). Cesty importů jsou literály, aby je bundler
 * viděl a rozdělil do samostatných souborů.
 */
export const VERSION_DATA_LOADERS: Readonly<Record<JvfVersion, () => Promise<VersionData>>> = {
  '1.4.3': () => Promise.resolve(DATA_143),
  '1.5.0.1': () =>
    loadCore(import('./1.5.0.1/generated/entities.js'), import('./1.5.0.1/generated/enum-labels.js')),
  '1.5.0.2': () =>
    loadCore(import('./1.5.0.2/generated/entities.js'), import('./1.5.0.2/generated/enum-labels.js')),
  'udm-2.1.1': async () => {
    const [core, styles] = await Promise.all([
      loadCore(import('./udm-2.1.1/generated/entities.js'), import('./udm-2.1.1/generated/enum-labels.js')),
      import('./udm-2.1.1/generated/styles.js'),
    ]);
    return { ...core, styles: styles.UDM_STYLES };
  },
  'zxml-1.4.2.1': async () => {
    const [core, styles] = await Promise.all([
      loadCore(import('./zxml-1.4.2.1/generated/entities.js'), import('./zxml-1.4.2.1/generated/enum-labels.js')),
      loadZxmlStyles(),
    ]);
    return { ...core, ...styles };
  },
  'zxml-1.5.1.6': async () => {
    const [core, styles] = await Promise.all([
      loadCore(import('./zxml-1.5.1.6/generated/entities.js'), import('./zxml-1.5.1.6/generated/enum-labels.js')),
      loadZxmlStyles(),
    ]);
    return { ...core, ...styles };
  },
};

/** Mezipaměť načtených dat — `1.4.3` vždy (R4). */
const cache = new Map<JvfVersion, VersionData>([['1.4.3', DATA_143]]);
/** Rozpracovaná načtení — souběžná volání sdílí jeden `Promise`. */
const pending = new Map<JvfVersion, Promise<void>>();

/**
 * Neznámá verze → nejnovější verze téhož dialektu, u JVF `DEFAULT_VERSION`
 * (graceful — volající může mít v ruce surové id ze staršího/novějšího souboru).
 */
export function knownVersion(version: string): JvfVersion {
  if (isSupportedVersion(version)) return version;
  return dialectOf(version)?.latest ?? DEFAULT_VERSION;
}

/**
 * Načte katalog, číselníky a styly verze (neznámou verzi stejně jako čtenáři
 * přes `knownVersion`); opakované volání je levné. Při selhání (síť) se
 * `Promise` odmítne a další volání to zkusí znovu — prohlížeč si ale
 * neúspěšný dynamický import modulu pamatuje až do obnovení stránky.
 */
export function loadVersionData(version: JvfVersion | string): Promise<void> {
  const v = knownVersion(version);
  if (cache.has(v)) return Promise.resolve();
  let p = pending.get(v);
  if (!p) {
    p = VERSION_DATA_LOADERS[v]()
      .then((data) => {
        cache.set(v, data);
      })
      .finally(() => pending.delete(v));
    pending.set(v, p);
  }
  return p;
}

/** Jsou data verze načtená (synchronní čtenáři je smí číst)? */
export function isVersionDataLoaded(version: JvfVersion | string): boolean {
  return cache.has(knownVersion(version));
}

/**
 * Data verze z mezipaměti. Nenačtená verze → chyba (R3): tichý návrat
 * prázdných dat nebo dat jiné verze by vedl k popiskům a vzhledu špatné verze.
 */
export function getVersionData(version: JvfVersion | string): VersionData {
  const v = knownVersion(version);
  const data = cache.get(v);
  if (!data) throw new Error(`jvf-parser: data verze ${v} nejsou načtena — zavolej loadVersionData()`);
  return data;
}
