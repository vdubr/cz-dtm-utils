/**
 * Id nástrojů (režimů aplikace) a jejich starší názvy — bez závislostí, aby je
 * sdílela aplikace (`state/appMode.ts`), stránka `/analytics` i `vite.config.ts`.
 */

/** Id nástrojů v pořadí spouštěče; u nástrojů dialektů zároveň cesta (`/udm`, `/zxml`). */
export const APP_MODE_IDS = ['jvf', 'udm', 'zxml'] as const;

export type AppModeId = (typeof APP_MODE_IDS)[number];

/**
 * Starší id nástrojů → současné. Platí pro cestu (`/jzm`), parametr
 * `?mode=jzm`, `VITE_APP_MODES` i události v analytice.
 * ŽXML se do 2026-12-09 jmenoval JŽM (`jzm`).
 */
export const LEGACY_APP_MODE_IDS: Readonly<Record<string, AppModeId>> = { jzm: 'zxml' };

export function isAppModeId(id: string): id is AppModeId {
  return (APP_MODE_IDS as readonly string[]).includes(id);
}

/** Současné id nástroje (starší název převede), nebo `null` pro neznámé id. */
export function normalizeAppModeId(id: string): AppModeId | null {
  const current = LEGACY_APP_MODE_IDS[id] ?? id;
  return isAppModeId(current) ? current : null;
}
