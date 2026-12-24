import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, type Page } from '@playwright/test';

const dirname = path.dirname(fileURLToPath(import.meta.url));

/** Absolutní cesta k ukázkovému JVF souboru v `public/fixtures/`. */
export function fixturePath(name: string): string {
  return path.join(dirname, '..', 'public', 'fixtures', name);
}

/**
 * Načte JVF soubor přes skrytý `#file-input` (stejná cesta, kterou používá
 * i tlačítko „Nahrát soubor") a počká, než dojede parsování a vykreslení.
 *
 * Signál dokončení: skryje se loading overlay, povolí se akční tlačítka
 * a v panelu vrstev zmizí prázdný stav a objeví se řádky vrstev.
 */
export async function loadSample(page: Page, name = 'ukazka_ZPS.xml'): Promise<void> {
  await page.setInputFiles('#file-input', fixturePath(name));

  await expect(page.locator('#loading-overlay')).toBeHidden();
  await expect(page.locator('#btn-validate')).toBeEnabled();
  await expect(page.locator('#jvf-layers-list .empty-hint')).toHaveCount(0);
  await expect(page.locator('#jvf-layers-list .layer-item').first()).toBeVisible();
}

/** Otevře spouštěč nástrojů v hlavičce a klikne na dlaždici nástroje (dialog při načtených datech řeší test). */
export async function openTool(page: Page, mode: 'jvf' | 'udm' | 'zxml'): Promise<void> {
  await page.locator('#btn-app-launcher').click();
  await page.locator(`.app-launcher-tile[data-mode-btn="${mode}"]`).click();
}

/** Přepne nástroj spouštěčem v hlavičce (bez načtených dat — bez dialogu). */
export async function switchMode(page: Page, mode: 'jvf' | 'udm' | 'zxml'): Promise<void> {
  await openTool(page, mode);
  await expect(page.locator('html')).toHaveAttribute('data-app', mode);
}

/** Otevře kartu překryvu nad mapou (je-li zavřená) — přepínač a vrstvy překryvu jsou v ní. */
async function openOverlayCard(page: Page, id: 'dtm' | 'kn'): Promise<void> {
  if (await page.locator(`#${id}-card`).isHidden()) await page.locator(`#btn-${id}-menu`).click();
}

/** Otevře kartu „Katastr" nad mapou (je-li zavřená). */
export async function openKnCard(page: Page): Promise<void> {
  await openOverlayCard(page, 'kn');
}

/** Otevře kartu „DTM" nad mapou (je-li zavřená). */
export async function openDtmCard(page: Page): Promise<void> {
  await openOverlayCard(page, 'dtm');
}

/**
 * Minimální GeoTIFF (nekomprimovaný, 1 pásmo Float32) jako odpověď
 * `/api/dmr5g` — terén ve 3D bez sítě ČÚZK. Výšky stoupají po sloupcích
 * (300 m + sloupec), aby měl terén rozsah výšek (vrstevnice, barvy).
 */
export function tiffF32(width = 16, height = 16): Buffer {
  const tags: Array<[number, number, number]> = [
    // [tag, typ (3 = SHORT, 4 = LONG), hodnota]
    [256, 4, width], // ImageWidth
    [257, 4, height], // ImageLength
    [258, 3, 32], // BitsPerSample
    [259, 3, 1], // Compression = žádná
    [262, 3, 1], // Photometric = BlackIsZero
    [273, 4, 0], // StripOffsets — doplní se níže
    [277, 3, 1], // SamplesPerPixel
    [278, 4, height], // RowsPerStrip
    [279, 4, width * height * 4], // StripByteCounts
    [284, 3, 1], // PlanarConfiguration
    [339, 3, 3], // SampleFormat = IEEE float
  ];
  const ifdSize = 2 + tags.length * 12 + 4;
  const dataOffset = 8 + ifdSize;
  const buf = Buffer.alloc(dataOffset + width * height * 4);
  buf.write('II', 0, 'ascii');
  buf.writeUInt16LE(42, 2);
  buf.writeUInt32LE(8, 4);
  buf.writeUInt16LE(tags.length, 8);
  tags.forEach(([tag, type, value], i) => {
    const o = 10 + i * 12;
    buf.writeUInt16LE(tag, o);
    buf.writeUInt16LE(type, o + 2);
    buf.writeUInt32LE(1, o + 4);
    const v = tag === 273 ? dataOffset : value;
    if (type === 3) buf.writeUInt16LE(v, o + 8);
    else buf.writeUInt32LE(v, o + 8);
  });
  buf.writeUInt32LE(0, 10 + tags.length * 12);
  for (let row = 0; row < height; row++) {
    for (let col = 0; col < width; col++) buf.writeFloatLE(300 + col, dataOffset + (row * width + col) * 4);
  }
  return buf;
}

/** Dev háček `window.__jvfDebug` (jen vývojový server) — typ pro `page.evaluate`. */
export interface JvfDebug {
  scene3dStats: () => ({ objects: number } & Record<string, unknown>) | null;
  highlight2d: () => number;
  highlight3d: () => number | null;
  getVisibleTerrainCount: () => number;
  failNextRebuild: () => void;
  loseContext3d: () => boolean;
  restoreContext3d: () => boolean;
  isContextLost3d: () => boolean;
  pick3d: (x: number, y: number) => unknown;
  project3d: (x: number, y: number, z: number) => { x: number; y: number } | null;
  /** Klíče `vrstva::id` záznamů viditelných ve 3D; `null` bez scény. */
  visibleRecordKeys3d: () => string[] | null;
  /** Hodnota značky (`level`, `part`, `zapis`, …) u záznamů viditelných ve 3D. */
  visibleRecordTags3d: (tag: string) => string[] | null;
  /** Zvýrazněný záznam ve 2D / 3D (`null` = nic). */
  highlightedRef2d: () => { elementName: string; objectId: string } | null;
  highlightedRef3d: () => { elementName: string; objectId: string } | null;
  /** Prvky pod bodem 3D plátna (jako klik, bez výběru). */
  pick3dAll: (x: number, y: number) => Array<{ elementName: string; objectId: string }>;
  /** Filtr úrovní umístění přímo ve stavu (bez Přehledu prvků). */
  setLevelVisible: (key: string, visible: boolean) => void;
}
