/**
 * Přepočet velikosti 3D plátna po změně rozložení stránky (otevření /
 * zavření postranního panelu). Samostatný modul, aby panely v `ui/`
 * nemusely importovat `ui/toggle3d.ts` (dřív importní cyklus).
 */
import { getIs3dActive } from '../state/viewMode.js';
import { resizeThreeScene } from './threeScene.js';

/**
 * Vynutí resize 3D canvasu na aktuální velikost `#map-area`.
 *
 * Volá se z míst, kde se layout změní v synchronní cestě (např. otevření /
 * zavření postranního error panelu), protože `ResizeObserver` u některých
 * prohlížečů nestřílí spolehlivě, když se sourozenecký flex element
 * skryje/zobrazí přes `display: none`. No-op když 3D není aktivní.
 *
 * Double-rAF: první rAF nás dostane za style/layout fázi, druhý za paint —
 * teprve potom má `clientWidth` opravdu nové rozměry. Single rAF občas
 * vrací staré hodnoty (Chrome batchuje reflow).
 *
 * Canvas má v CSS `width/height: 100%` a `renderer.setSize(.., .., false)`
 * (ne-style mode), takže prohlížeč mu po reflowu sám přidělí cílovou
 * velikost. Atribut canvas.width/.height jen synchronizuje framebuffer
 * s display velikostí.
 */
export function notifyMapAreaResized(): void {
  if (!getIs3dActive()) return;
  const canvas = document.getElementById('three-canvas') as HTMLCanvasElement | null;
  const mapArea = document.getElementById('map-area');
  if (!canvas || !mapArea) return;
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      if (!getIs3dActive()) return;
      const w = mapArea.clientWidth;
      const h = mapArea.clientHeight;
      if (w === 0 || h === 0) return;
      canvas.width = w;
      canvas.height = h;
      resizeThreeScene(canvas);
    });
  });
}
