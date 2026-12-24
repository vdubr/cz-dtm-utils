/**
 * Viditelnost objektů 3D scény: cílová viditelnost datového objektu
 * (`computeObjectVisibility` nad `isRecordVisible`), úroveň detailu bodů
 * se SVG ikonou (`lodVisible`) a promítnutí stavu do scény jedním průchodem
 * (`refreshThreeVisibility`, volá `view/viewSync.ts`).
 */
import type * as THREE from 'three';
import { isChangesetZapis, shouldHighlightZapis } from '../state/changesetToggle.js';
import { isRecordVisible, RECORD_TAGS_PROP, type RecordTags } from '../state/recordVisibility.js';
import { getSceneState } from './sceneState.js';
import { ZAPIS_HALO_TAG } from './zapisHalo3d.js';
import { requestThreeRender } from './renderRequest.js';

/**
 * Cílová viditelnost datového objektu scény — tenká obálka nad
 * `isRecordVisible` (`state/recordVisibility.ts`): viditelnost vrstvy
 * (`state/layerVisibility.ts` — scéna nemá vlastní kopii, stav přežije
 * zánik scény i přestavbu; klíč vrstvy je při více projektech kvalifikovaný
 * projektem — viz `resolveLayerKey`), typy změn a filtr prvků jako průnik.
 *
 * Používají ji build scény, `updateSpriteVisibility` a
 * `refreshThreeVisibility`, takže žádný přepínač nemůže omylem „od-skrýt"
 * objekt skrytý jiným.
 * Pozn.: SVG sprity mají navíc pravidlo vzdálenosti kamery
 * (`updateSpriteVisibility`), které se s tímto výsledkem také kombinuje AND.
 */
export function computeObjectVisibility(obj: THREE.Object3D): boolean {
  return isRecordVisible(recordTagsOf(obj), { includeLayer: true });
}

/** Značky záznamu datového objektu scény (`undefined` u nedatových objektů). */
export function recordTagsOf(obj: THREE.Object3D): RecordTags | undefined {
  return obj.userData[RECORD_TAGS_PROP] as RecordTags | undefined;
}

/** Úroveň detailu bodu se SVG ikonou: ikona jen dost velká, puntík jen místo malé ikony. */
export function lodVisible(obj: THREE.Object3D): boolean {
  if (obj.userData['jvfSprite'] === true) return obj.userData['jvfSpriteBig'] !== false;
  const sprite = obj.userData['jvfDotFor'] as THREE.Object3D | undefined;
  return sprite ? sprite.userData['jvfSpriteBig'] === false : true;
}

/**
 * Promítne do 3D scény aktuální stav viditelnosti — vrstvy
 * (`state/layerVisibility.ts`), typy změn z karty „Změny" a filtr prvků —
 * **jedním průchodem scénou**: každému datovému objektu přepočítá
 * `visible` (`computeObjectVisibility` AND úroveň detailu bodů) a lemům
 * změn (`ZAPIS_HALO_TAG`) zapne / vypne viditelnost podle „Obarvit změny".
 *
 * `scope.layerKey` omezí přepočet viditelnosti objektů na jednu vrstvu
 * (klíč z `resolveLayerKey`); lemy změn se přepočítají vždy.
 *
 * No-op bez 3D scény — stav je globální a uplatní se při příštím buildu.
 */
export function refreshThreeVisibility(scope?: { layerKey?: string }): void {
  const state = getSceneState();
  if (!state) return;
  const onlyLayer = scope?.layerKey;
  state.scene.traverse((obj) => {
    const tags = recordTagsOf(obj);
    if (!tags) return;
    if (onlyLayer === undefined || tags.layerKey === onlyLayer) {
      obj.visible = computeObjectVisibility(obj) && lodVisible(obj);
    }
    if (!isChangesetZapis(tags.zapis)) return;
    const show = shouldHighlightZapis(tags.zapis);
    for (const child of obj.children) {
      if (child.userData[ZAPIS_HALO_TAG] === true) child.visible = show;
    }
  });
  requestThreeRender();
}
