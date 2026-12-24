/**
 * Data verzí datového modelu (katalog entit, číselníky, booleany, styly
 * a rozšíření dialektu) — **načítají se až podle verze souboru** (#24, R2–R4).
 *
 * Generovaná data každé verze mají stovky kB; dřív se při importu parseru
 * načetla všechna najednou. Teď:
 *   - `1.4.3` (`DEFAULT_VERSION`, re-export z kořene balíčku) je v mezipaměti
 *     vždy (statický import),
 *   - ostatní verze se načtou dynamickým importem `loadVersionData(verze)`
 *     (`load` v popisu verze, `versionDescriptors.ts`) — bundler z nich
 *     udělá samostatné soubory,
 *   - čtenáři (`getEntityCatalog`, `getEnumLabels`, `getBooleanAttrs`,
 *     `labelForAttribute`, `getStyleTable`, `getExtensionTable`,
 *     `usesDialectStyle` …) zůstávají **synchronní** a čtou mezipaměť;
 *     nenačtená verze je chyba (R3), nikdy tichý pád na data jiné verze.
 */
import type { JvfVersion } from 'jvf-dtm-types';
import { DATA_143, VERSION_DESCRIPTORS, knownVersion, type VersionData } from './versionDescriptors.js';

export type { VersionData };

/** Mezipaměť načtených dat — `1.4.3` vždy (R4). */
const cache = new Map<JvfVersion, VersionData>([['1.4.3', DATA_143]]);
/** Rozpracovaná načtení — souběžná volání sdílí jeden `Promise`. */
const pending = new Map<JvfVersion, Promise<void>>();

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
    p = VERSION_DESCRIPTORS[v]
      .load()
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
