/**
 * Viditelnost záznamu v mapě (2D) a ve 3D scéně — **jediné pravidlo**.
 *
 * Záznam (jeho prvek 2D / objekt 3D) nese značky `RecordTags` — klíč vrstvy,
 * typ zápisu, úroveň umístění, projekt, obsahovou část a odkaz na atributy.
 * `isRecordVisible` je skládá s aktuálním stavem přepínačů jako průnik (AND):
 *
 *   1. viditelnost vrstvy (`state/layerVisibility.ts`) — jen s
 *      `includeLayer: true` (3D); ve 2D vrstvu skrývá OL vrstva sama
 *      (`olLayer.setVisible`), stylová funkce ji neřeší,
 *   2. typy změn z karty „Změny" (`state/changesetToggle.ts`, i / u / d),
 *   3. filtr prvků (`state/featureFilter.ts`) — úroveň, projekt, obsahová
 *      část, hodnota atributu.
 *
 * Nový rozměr filtru = stav v `state/featureFilter.ts` → značka v
 * `RecordTags` → podmínka zde; 2D i 3D ho převezmou bez dalších úprav.
 *
 * Tabulka Přehledu prvků má záměrně jiný rozsah (bez vrstvy, typů změn
 * a obsahové části po záznamech) — `matchesFeatureFilter`.
 */
import type { ObjektovyTyp, ZaznamObjektu } from 'jvf-parser';
import { isChangesetZapis, isShowZapis } from './changesetToggle.js';
import {
  isAttributeVisible,
  isContentPartVisible,
  isLevelVisible,
  isProjectVisible,
  resolveLevelKey,
  type LevelKey,
  type RecordAttributes,
} from './featureFilter.js';
import { isLayerVisible } from './layerVisibility.js';
import { resolveLayerKey, resolveProjectKey } from './projects.js';

/**
 * Název vlastnosti, pod kterou 2D prvek (`feature.get`) i 3D objekt
 * (`userData`) nese značky svého záznamu.
 */
export const RECORD_TAGS_PROP = 'jvfTags';

/** Značky záznamu pro rozhodnutí o viditelnosti (chybějící značka = dimenze záznam neskrývá). */
export interface RecordTags {
  /** Klíč vrstvy (`resolveLayerKey`, při více projektech s prefixem projektu). */
  layerKey?: string;
  /** `ZapisObjektu` záznamu (i / u / d / r). */
  zapis?: string;
  /** Úroveň umístění (`resolveLevelKey`). */
  level?: LevelKey;
  /** Id projektu (`resolveProjectKey`), `null` bez provenience. */
  projectId?: string | null;
  /** Obsahová část typu (ZPS, TI, …). */
  part?: string;
  /** Odkaz (ne kopie) na `ZaznamObjektu.attributes`. */
  attrs?: RecordAttributes;
}

/**
 * Značky záznamu z dat — jeden objekt na záznam, sdílený všemi jeho
 * geometriemi (2D prvky i 3D objekty). `attrs` je odkaz, ne kopie.
 */
export function buildRecordTags(ot: ObjektovyTyp, zaznam: ZaznamObjektu): RecordTags {
  return {
    layerKey: resolveLayerKey(ot),
    zapis: zaznam.zapisObjektu,
    level: resolveLevelKey(zaznam),
    projectId: resolveProjectKey(ot),
    part: String(ot.obsahovaCast),
    attrs: zaznam.attributes,
  };
}

export interface RecordVisibilityOptions {
  /** Posuzovat i viditelnost vrstvy (3D `true`; 2D `false` — vrstvu nese `olLayer`). */
  includeLayer: boolean;
}

/** Je záznam s danými značkami vidět? Bez značek vždy. */
export function isRecordVisible(tags: RecordTags | undefined, opts: RecordVisibilityOptions): boolean {
  if (!tags) return true;
  if (opts.includeLayer && tags.layerKey !== undefined && !isLayerVisible(tags.layerKey)) return false;
  if (isChangesetZapis(tags.zapis) && !isShowZapis(tags.zapis)) return false;
  if (!isLevelVisible(tags.level)) return false;
  if (!isProjectVisible(tags.projectId)) return false;
  if (!isContentPartVisible(tags.part)) return false;
  if (!isAttributeVisible(tags.attrs)) return false;
  return true;
}
