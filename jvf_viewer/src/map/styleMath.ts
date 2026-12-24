/**
 * Výpočty stylů 2D mapy — převody velikostí z Katalogu (mm na papíře při
 * referenčním měřítku) na metry v terénu a pixely obrazovky, měřítko bodových
 * SVG značek. Čistá aritmetika bez OpenLayers a DOM (unit testy v
 * `styleMath.test.ts`); používají `olStyles.ts` a `jvfLayers.ts`.
 */

/**
 * Referenční měřítko pro převod mm (papírová velikost v katalogu) na metry
 * v terénu. 1:500 znamená, že 1 mm na papíře = 0,5 m v terénu.
 */
export const REFERENCE_SCALE = 500;
export const MM_TO_METERS = 0.001;
/** Kolik metrů v terénu odpovídá 1 mm v katalogu. */
export const MM_TO_MAP_METERS = MM_TO_METERS * REFERENCE_SCALE;

/**
 * Bodové SVG symboly mají velikost definovanou ve světových souřadnicích
 * (terénu), ne v pixelech obrazovky. Konvence ČÚZK Katalogu kartografických
 * symbolů: 1 SVG-px = 0,01 mm na papíře. Při referenčním měřítku 1:500 to
 * znamená:
 *
 *   1 SVG-px = 0,01 mm × 500 = 5 mm = 0,005 m v terénu
 *
 * Symbol se tedy v mapě chová jako reálný objekt — při přiblížení se
 * zvětšuje, při oddálení zmenšuje stejně jako linie/plochy. OL `Icon.scale`
 * násobí nativní pixelovou šířku SVG, takže scale potřebný pro
 * "1 SVG-px = SVG_PX_TO_METERS metrů" je čistě `SVG_PX_TO_METERS / resolution`
 * (nezávisle na velikosti konkrétního SVG).
 */
export const SVG_PX_TO_METERS = 0.005;

/**
 * Nad touto resolution mapy se SVG symboly nahrazují malou barevnou tečkou
 * (CircleStyle). Důvod: při velkém oddálení by symbol byl menší než pixel
 * a nečitelný; jednotná tečka je rozeznatelnější.
 *
 * Při resolution = 4 m/px má 1 SVG-px = 0,005 m / 4 m/px = 0,00125 px,
 * takže 200 SVG-px symbol má ~0,25 px na obrazovce — neviditelný.
 */
export const HIDE_ICON_RESOLUTION = 4.0;

/**
 * Vypočítá `IconStyle.scale` pro aktuální resolution mapy. Vrací `null`
 * pokud je mapa příliš oddálená — volající má místo SVG vykreslit tečku.
 */
export function adaptiveIconScale(resolution: number): number | null {
  if (resolution <= 0) return SVG_PX_TO_METERS;
  if (resolution >= HIDE_ICON_RESOLUTION) return null;
  return SVG_PX_TO_METERS / resolution;
}

/**
 * Plochý seznam souřadnic (`srsDimension` = `dim`) → body [X, Y]; Z se
 * zahodí. Rozměr menší než 2 nebo neceločíselný vrátí prázdný seznam
 * (krok 0 by se zacyklil).
 */
export function flatCoordsToRing(flat: number[], dim: number): number[][] {
  const ring: number[][] = [];
  if (!Number.isInteger(dim) || dim < 2) return ring;
  for (let i = 0; i + 1 < flat.length; i += dim) {
    const x = flat[i];
    const y = flat[i + 1];
    if (x === undefined || y === undefined) continue;
    ring.push([x, y]);
  }
  return ring;
}

/**
 * Convert dash pattern from mm (on paper at REFERENCE_SCALE) to px on screen
 * at the given map resolution. Zoom-dependent — dash grows/shrinks with zoom.
 */
export function dashMmToPx(dashMm: number[], resolution: number): number[] {
  if (resolution <= 0) return dashMm;
  return dashMm.map((mm) => {
    const meters = mm * MM_TO_MAP_METERS;
    const px = meters / resolution;
    return Math.max(2, px);
  });
}
