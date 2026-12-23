import { test, expect, type Page } from '@playwright/test';
import { fixturePath, loadSample } from './helpers';

/**
 * Chyby při načtení a vykreslení (zadání `chyby-nacteni-a-vykresleni`):
 * pravdivá hláška podle fáze (neplatný soubor / chyba zobrazení), žádná
 * ztráta dat a zotavení 3D scény. Žádný test nesmí záviset na `alert()`.
 */

const INVALID_XML = '<?xml version="1.0" encoding="UTF-8"?>\n<JVFDTM>\n  <DataJVFDTM>\n    <Neuzavreny>\n  </DataJVFDTM>\n</JVFDTM>\n';

test.beforeEach(async ({ page }) => {
  // Případný `alert()` by test zablokoval — zavřít a zaznamenat jako chybu.
  page.on('dialog', (d) => {
    void d.dismiss();
    test.info().annotations.push({ type: 'alert', description: d.message() });
    expect(d.message(), 'neočekávaný alert()').toBe('');
  });
  await page.goto('./');
});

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
