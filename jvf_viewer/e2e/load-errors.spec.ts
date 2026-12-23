import { test, expect } from '@playwright/test';
import { loadSample } from './helpers';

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
