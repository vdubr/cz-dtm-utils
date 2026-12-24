import { test, expect, type Page } from '@playwright/test';
import { fixturePath, loadSample, tiffF32, type JvfDebug } from './helpers';

/**
 * Chyby při načtení a vykreslení (zadání `chyby-nacteni-a-vykresleni`):
 * pravdivá hláška podle fáze (neplatný soubor / chyba zobrazení), žádná
 * ztráta dat a zotavení 3D scény. Žádný test nesmí záviset na `alert()`.
 */

const INVALID_XML = '<?xml version="1.0" encoding="UTF-8"?>\n<JVFDTM>\n  <DataJVFDTM>\n    <Neuzavreny>\n  </DataJVFDTM>\n</JVFDTM>\n';

/** `alert()` a neodchycené chyby / odmítnutí promise na stránce během testu. */
let alerts: string[] = [];
let pageErrors: string[] = [];

test.beforeEach(async ({ page }) => {
  alerts = [];
  pageErrors = [];
  // Případný `alert()` by test zablokoval — zavřít a na konci testu ohlásit.
  page.on('dialog', (d) => {
    alerts.push(d.message());
    void d.dismiss();
  });
  page.on('pageerror', (err) => pageErrors.push(err.message));
  await page.goto('./');
});

test.afterEach(() => {
  expect(alerts, 'žádný alert()').toEqual([]);
  expect(pageErrors, 'žádná neodchycená chyba (pageerror)').toEqual([]);
});

/** Dev háček `window.__jvfDebug` na stránce. */
function debug<T>(page: Page, fn: (d: JvfDebug) => T): Promise<T> {
  return page.evaluate(`(${fn.toString()})(window.__jvfDebug)`) as Promise<T>;
}

/**
 * `/api/dmr5g` bez sítě: odpověď je malý GeoTIFF; `delayMs(n)` = zpoždění
 * n-tého požadavku (od 1). Vrací počet vyřízených požadavků.
 */
async function mockDmr5g(page: Page, delayMs: (n: number) => number = () => 0): Promise<{ done: () => number; started: () => number }> {
  const tiff = tiffF32();
  let started = 0;
  let done = 0;
  await page.route('**/api/dmr5g**', async (route) => {
    const n = ++started;
    const ms = delayMs(n);
    if (ms > 0) await new Promise((r) => setTimeout(r, ms));
    await route.fulfill({ status: 200, contentType: 'image/tiff', body: tiff }).catch(() => { /* stránka už zanikla */ });
    done++;
  });
  return { done: () => done, started: () => started };
}

/** Přepne do 3D a zapne terén (počká na načtení `expected` dílů). */
async function enter3dWithTerrain(page: Page, expected: number): Promise<void> {
  await page.locator('#btn-3d').click();
  await expect(page.locator('#three-canvas')).toBeVisible();
  await page.locator('#btn-terrain').click();
  await expect(page.locator('#btn-terrain')).toHaveAttribute('aria-pressed', 'true');
  await expect.poll(() => debug(page, (d) => d.getVisibleTerrainCount())).toBe(expected);
}

test.describe('Načtení souboru — fáze chyby', () => {
  test('neplatný XML: hláška se zprávou parseru (řádek), projekt se nepřidá', async ({ page }) => {
    await page.setInputFiles('#file-input', {
      name: 'neplatny.xml',
      mimeType: 'text/xml',
      buffer: Buffer.from(INVALID_XML),
    });
    await expect(page.locator('#confirm-modal-title')).toHaveText('Neplatný soubor');
    const body = page.locator('#confirm-modal-body');
    await expect(body).toContainText('neplatny.xml');
    await expect(body).toContainText('platný JVF DTM soubor');
    await expect(body).toContainText('Podrobnosti');
    await expect(body).toContainText('řádek');
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await page.locator('#confirm-modal-footer button', { hasText: 'Rozumím' }).click();
    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('.project-item')).toHaveCount(0);
  });

  test('textový soubor po načtené ukázce: hláška s podrobnostmi, ukázka zůstane', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.setInputFiles('#file-input', {
      name: 'text<b>.xml',
      mimeType: 'text/xml',
      buffer: Buffer.from('toto není XML, jen text'),
    });
    await page.locator('#confirm-modal-footer button', { hasText: 'Nahradit' }).click();
    await expect(page.locator('#confirm-modal-title')).toHaveText('Neplatný soubor');
    // Název souboru je escapovaný (žádný <b> v DOM).
    await expect(page.locator('#confirm-modal-body')).toContainText('text<b>.xml');
    await expect(page.locator('#confirm-modal-body b')).toHaveCount(0);
    await expect(page.locator('#confirm-modal-body')).toContainText('Podrobnosti');
    await page.locator('#confirm-modal-footer button', { hasText: 'Rozumím' }).click();
    await expect(page.locator('.project-item')).toHaveCount(1);
    await expect(page.locator('.project-item .project-name')).toContainText('ukazka_ZPS.xml');
  });
});

/** Počet 2D vrstev JVF a kolik z nich je opravdu v mapě (dev háček `__jvfDebug`). */
function jvfLayersOnMap(page: Page): Promise<{ total: number; onMap: number }> {
  return page.evaluate(() => {
    const d = (window as unknown as { __jvfDebug: {
      olMap: import('ol/Map').default;
      getJvfLayers: () => Array<{ olLayer: import('ol/layer/Base').default }>;
    } }).__jvfDebug;
    const mapLayers = new Set(d.olMap.getAllLayers());
    const layers = d.getJvfLayers();
    return { total: layers.length, onMap: layers.filter((l) => mapLayers.has(l.olLayer as never)).length };
  });
}

test.describe('Chyba zobrazení — původní data zůstanou', () => {
  for (const choice of ['Nahradit', 'Přidat'] as const) {
    test(`„${choice}" s chybou přestavby: hláška, v Projektech jen původní projekt a mapa ho kreslí`, async ({ page }) => {
      await loadSample(page, 'ukazka_ZPS.xml');
      const before = await jvfLayersOnMap(page);
      expect(before.total).toBeGreaterThan(0);

      await page.evaluate(() => (window as unknown as { __jvfDebug: { failNextRebuild: () => void } }).__jvfDebug.failNextRebuild());
      await page.setInputFiles('#file-input', fixturePath('ukazka_DI.xml'));
      await page.locator('#confirm-modal-footer button', { hasText: choice }).click();

      await expect(page.locator('#confirm-modal-title')).toHaveText('Soubor se nepodařilo zobrazit');
      const body = page.locator('#confirm-modal-body');
      await expect(body).toContainText('ukazka_DI.xml');
      await expect(body).toContainText('nepodařilo se ho zobrazit');
      await expect(body).toContainText('Vynucená chyba přestavby');
      await expect(page.locator('#loading-overlay')).toBeHidden();
      await page.locator('#confirm-modal-footer button', { hasText: 'Rozumím' }).click();

      await expect(page.locator('.project-item')).toHaveCount(1);
      await expect(page.locator('.project-item .project-name')).toContainText('ukazka_ZPS.xml');
      expect(await jvfLayersOnMap(page)).toEqual(before);
      await expect(page.locator('#btn-validate')).toBeEnabled();

      // Po chybě jde další soubor načíst normálně.
      await page.setInputFiles('#file-input', fixturePath('ukazka_DI.xml'));
      await page.locator('#confirm-modal-footer button', { hasText: 'Přidat' }).click();
      await expect(page.locator('.project-item')).toHaveCount(2);
    });
  }
});

test.describe('3D: terén a nové scény', () => {
  test('souběh terénu: zpožděný terén staré scény se do nové nepřilepí', async ({ page }) => {
    // Požadavky 2 a 3 (terén scény se dvěma projekty) se zdrží, aby dorazily
    // až po vzniku poslední scény (jeden projekt, jeden díl terénu).
    const dmr = await mockDmr5g(page, (n) => (n === 2 || n === 3 ? 2500 : 0));
    await loadSample(page, 'ukazka_ZPS.xml');
    await enter3dWithTerrain(page, 1);

    // Přidat → scéna se 2 projekty = 2 díly terénu (zdržené).
    await page.setInputFiles('#file-input', fixturePath('ukazka_DI.xml'));
    await page.locator('#confirm-modal-footer button', { hasText: 'Přidat' }).click();
    await expect(page.locator('.project-item')).toHaveCount(2);
    await expect.poll(() => dmr.started()).toBe(3);
    // Hned nato Nahradit → nová scéna s 1 projektem = 1 díl terénu.
    await page.setInputFiles('#file-input', fixturePath('ukazka_KI.xml'));
    await page.locator('#confirm-modal-footer button', { hasText: 'Nahradit' }).click();
    await expect(page.locator('.project-item')).toHaveCount(1);
    await expect.poll(() => debug(page, (d) => d.getVisibleTerrainCount())).toBe(1);

    // Až dorazí zdržené díly staré scény, poslední scéna má dál jen svůj díl.
    await expect.poll(() => dmr.done(), { timeout: 10_000 }).toBe(4);
    await page.waitForTimeout(300); // dekódování TIFF a sestavení meshe po odpovědi
    expect(await debug(page, (d) => d.getVisibleTerrainCount())).toBe(1);
    await expect(page.locator('#btn-terrain')).toHaveAttribute('aria-pressed', 'true');
    expect((await debug(page, (d) => d.scene3dStats()))?.objects).toBeGreaterThan(0);
  });

  test('selhání automatického načtení terénu: hláška, tlačítko Terén vypnuté, scéna kreslí data', async ({ page }) => {
    await mockDmr5g(page);
    await loadSample(page, 'ukazka_ZPS.xml');
    await enter3dWithTerrain(page, 1);

    // DMR teď selže; další soubor ve 3D postaví novou scénu a terén načte sama.
    await page.unroute('**/api/dmr5g**');
    await page.route('**/api/dmr5g**', (route) => route.fulfill({ status: 500, body: 'chyba' }));
    await page.setInputFiles('#file-input', fixturePath('ukazka_DI.xml'));
    await page.locator('#confirm-modal-footer button', { hasText: 'Přidat' }).click();

    await expect(page.locator('#confirm-modal-title')).toHaveText('Terén se nepodařilo načíst');
    await expect(page.locator('#confirm-modal-body')).toContainText('Nepodařilo se načíst terén z ČÚZK DMR5G');
    await expect(page.locator('#confirm-modal-body')).toContainText('HTTP 500');
    await expect(page.locator('#btn-terrain')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#confirm-modal-footer button', { hasText: 'Rozumím' }).click();
    await expect(page.locator('.project-item')).toHaveCount(2);
    expect((await debug(page, (d) => d.scene3dStats()))?.objects).toBeGreaterThan(0);
    expect(await debug(page, (d) => d.getVisibleTerrainCount())).toBe(0);
  });
});

test.describe('3D: ztráta WebGL kontextu', () => {
  /** Budova 200×200 m (`test_klik_plocha.xml`) ve 3D, scéna má objekty. */
  async function enter3dWithBuilding(page: Page): Promise<void> {
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await expect.poll(() => debug(page, (d) => d.scene3dStats()?.objects ?? 0)).toBeGreaterThan(0);
  }

  /** Prvek pod hranou budovy (raycast ve 3D přes dev háček `pick3d`). */
  async function pickBuilding(page: Page): Promise<unknown> {
    const edge = await debug(page, (d) => d.project3d(-520700, -1164200, 0));
    if (!edge) return null;
    return page.evaluate(([x, y]) =>
      (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug.pick3d(x!, y!), [edge.x, edge.y]);
  }

  async function loseContext(page: Page): Promise<void> {
    expect(await debug(page, (d) => d.loseContext3d())).toBe(true);
    await expect(page.locator('#confirm-modal-title')).toHaveText('3D zobrazení se přerušilo');
    await expect(page.locator('#confirm-modal-body')).toContainText('grafická karta uvolnila prostředky');
  }

  test('„Obnovit 3D": scéna se postaví znovu a klik na prvek funguje', async ({ page }) => {
    await enter3dWithBuilding(page);
    // Výchozí stav: klik na budovu ji vybere (po prvním vykreslení scény).
    await expect.poll(() => pickBuilding(page)).not.toBeNull();
    await loseContext(page);
    await page.locator('#confirm-modal-footer button', { hasText: 'Obnovit 3D' }).click();
    await expect(page.locator('#confirm-modal')).toBeHidden();

    await expect.poll(() => debug(page, (d) => d.isContextLost3d())).toBe(false);
    await expect.poll(() => debug(page, (d) => d.scene3dStats()?.objects ?? 0)).toBeGreaterThan(0);
    await expect(page.locator('#three-canvas')).toBeVisible();
    await expect(page.locator('#btn-3d')).toHaveClass(/active/);
    await expect.poll(() => pickBuilding(page)).not.toBeNull();
  });

  test('„Zpět do 2D": mapa 2D je vidět a další vstup do 3D funguje', async ({ page }) => {
    await enter3dWithBuilding(page);
    await loseContext(page);
    await page.locator('#confirm-modal-footer button', { hasText: 'Zpět do 2D' }).click();
    await expect(page.locator('#map-container')).toBeVisible();
    await expect(page.locator('#three-canvas')).toBeHidden();
    await expect(page.locator('#btn-view-2d')).toHaveClass(/active/);

    // Plátno je sdílené — po návratu do 3D se scéna zase kreslí.
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await expect.poll(() => debug(page, (d) => d.scene3dStats()?.objects ?? 0)).toBeGreaterThan(0);
    expect(await debug(page, (d) => d.isContextLost3d())).toBe(false);
  });
});
