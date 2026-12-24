/**
 * Výběr podkladové mapy nad mapou (ZM / ortofoto / „Prázdná"), rychlé
 * tlačítko „Letecká" a posuvník sytosti. Stav drží `state/basemapChoice`,
 * vrstvy vytváří `map/cuzk.ts`; tady je jen UI a promítnutí stavu do 2D vrstev.
 */
import type TileLayer from 'ol/layer/Tile.js';
import type Map from 'ol/Map.js';
import { track } from '../analytics.js';
import { setupMapCard } from './mapCard.js';
import { setSliderValue } from './m3Slider.js';
import {
  getBasemapChoice,
  setBasemapChoice,
  getBasemapChoiceOpacity,
  setBasemapChoiceOpacity,
  subscribeBasemapChoice,
  type BasemapChoice,
} from '../state/basemapChoice.js';

export function setupBaseLayerSwitcher(
  map: Map,
  zmLayer: TileLayer,
  ortofotoLayer: TileLayer
): void {
  map.addLayer(zmLayer);
  map.addLayer(ortofotoLayer);

  const btns = document.querySelectorAll<HTMLButtonElement>('#base-layer-btns .base-btn');
  const opacitySlider = document.getElementById('basemap-opacity') as HTMLInputElement | null;

  /** Poslední podklad mimo leteckou mapu — kam vrací rychlé tlačítko. */
  let lastNonAerial: BasemapChoice = getBasemapChoice() === 'ortofoto' ? 'zm' : getBasemapChoice();

  // Jediný zdroj pravdy je sdílený stav basemapChoice — 2D vrstvy jsou jen
  // jeho konzument (3D texturu na terénu konzumuje toggle3d).
  function applyChoiceTo2d(): void {
    const kind = getBasemapChoice();
    const opacity = getBasemapChoiceOpacity();
    zmLayer.setVisible(kind === 'zm');
    ortofotoLayer.setVisible(kind === 'ortofoto');
    zmLayer.setOpacity(opacity);
    ortofotoLayer.setOpacity(opacity);
    btns.forEach((b) => {
      const active = b.dataset['layer'] === kind;
      b.classList.toggle('active', active);
      b.setAttribute('aria-checked', String(active));
      b.closest('.basemap-item')?.classList.toggle('active', active);
    });
    // Posuvník sytosti pod vybranou mapou; bez podkladu („Prázdná") nemá smysl.
    const opacityRow = document.getElementById('basemap-opacity-row');
    const activeItem = document.querySelector<HTMLElement>(`#base-layer-btns .basemap-item[data-layer="${kind}"]`);
    if (opacityRow) {
      // Přesunout jen při změně podkladu — přesun prvku v DOM během tažení
      // (změna sytosti volá tuto funkci také) by tažení posuvníku přerušil.
      if (kind !== 'none' && activeItem && opacityRow.parentElement !== activeItem) activeItem.appendChild(opacityRow);
      opacityRow.hidden = kind === 'none';
    }
    if (opacitySlider) opacitySlider.disabled = kind === 'none';
    // Rychlé tlačítko: na letecké mapě nabízí návrat na předchozí podklad.
    if (kind !== 'ortofoto') lastNonAerial = kind;
    const quick = document.getElementById('btn-basemap-quick');
    if (quick) {
      const toAerial = kind !== 'ortofoto';
      const label = toAerial ? 'Letecká' : lastNonAerial === 'none' ? 'Prázdná' : 'Základní';
      quick.querySelector('[data-quick-label]')!.textContent = label;
      quick.querySelector('[data-quick-icon]')!.textContent = toAerial ? 'flight' : 'map';
      quick.title = toAerial ? 'Přepnout na leteckou mapu (ortofoto)' : `Zpět na podklad ${label}`;
    }
  }
  subscribeBasemapChoice(applyChoiceTo2d);
  applyChoiceTo2d();

  // Seznam podkladů s náhledy: Základní mapa / Letecká (ortofoto) / Prázdná.
  // „Prázdná" (`none`) = bez podkladu, pod vrstvami je pozadí mapy podle
  // motivu (bílé / černé, viz toggle3d.ts).
  btns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setBasemapChoice((btn.dataset['layer'] ?? 'none') as BasemapChoice);
      track('basemap_change', { basemap: btn.dataset['layer'] ?? 'none' });
    });
  });

  setupBasemapCard();

  if (opacitySlider) {
    setSliderValue(opacitySlider, Math.round(getBasemapChoiceOpacity() * 100));
    opacitySlider.addEventListener('input', () => {
      setBasemapChoiceOpacity(Number(opacitySlider.value) / 100);
    });
  }
}

/**
 * Plovoucí výběr podkladu nad mapou (jako mapy.cz): „Podkladová mapa" otevře /
 * zavře kartu se seznamem náhledů (zavře ji i klik mimo nebo Esc), „Letecká"
 * přepne rychle na ortofoto a zpět na předchozí podklad.
 */
function setupBasemapCard(): void {
  setupMapCard('btn-basemap-menu', 'basemap-card');
  const quick = document.getElementById('btn-basemap-quick') as HTMLButtonElement | null;
  quick?.addEventListener('click', () => {
    const target = getBasemapChoice() === 'ortofoto' ? quickReturn() : 'ortofoto';
    setBasemapChoice(target);
    track('basemap_change', { basemap: target });
  });
}

/** Kam se vrátí rychlé tlačítko z letecké mapy (podle popisku tlačítka). */
function quickReturn(): BasemapChoice {
  const label = document.querySelector('#btn-basemap-quick [data-quick-label]')?.textContent;
  return label === 'Prázdná' ? 'none' : 'zm';
}
