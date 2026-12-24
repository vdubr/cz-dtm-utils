import { test, expect, type Page } from '@playwright/test';
import { fixturePath, loadSample } from './helpers';

/**
 * Ovládání klávesnicí (zadání pristupnost-panelu #28): modální okna
 * zachytí fokus a po zavření ho vrátí, seznamy (panel vrstev, Přehled
 * prvků, panel kontroly) mají jednu zastávku tabulátoru a pohyb šipkami.
 * Po načtení ukázky se ovládá **jen klávesnicí** (`page.focus` jen jako
 * výchozí bod tam, kde by k prvku vedla dlouhá řada tabulátorů).
 */

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

/** Popis prvku s fokusem (id / třída / role / aria-*). */
function active(page: Page) {
  return page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    return {
      id: el?.id ?? '',
      className: typeof el?.className === 'string' ? el.className : '',
      role: el?.getAttribute('role') ?? null,
      key: el?.dataset['focusKey'] ?? null,
      expanded: el?.getAttribute('aria-expanded') ?? null,
      text: (el?.textContent ?? '').trim(),
    };
  });
}

/** Je fokus uvnitř prvku `selector`? */
function focusInside(page: Page, selector: string): Promise<boolean> {
  return page.evaluate((s) => document.querySelector(s)?.contains(document.activeElement) ?? false, selector);
}

/** Deset stisků tabulátoru (a pět zpět) fokus z okna nevyvede. */
async function expectTabTrapped(page: Page, selector: string): Promise<void> {
  for (let i = 0; i < 10; i++) {
    await page.keyboard.press('Tab');
    expect(await focusInside(page, selector)).toBe(true);
  }
  for (let i = 0; i < 5; i++) {
    await page.keyboard.press('Shift+Tab');
    expect(await focusInside(page, selector)).toBe(true);
  }
}

/**
 * Počet prvků typu `elementName`, které 2D mapa kreslí (viditelná vrstva,
 * style funkce vrací styl) — jako `drawnBy` ve smoke.spec.ts.
 */
function drawnCount(page: Page, elementName: string): Promise<number> {
  return page.evaluate((el) => {
    const d = (window as unknown as { __jvfDebug: {
      olMap: import('ol/Map').default;
      getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }>;
    } }).__jvfDebug;
    const res = d.olMap.getView().getResolution() ?? 1;
    let n = 0;
    for (const { olLayer } of d.getJvfLayers()) {
      if (!olLayer.getVisible()) continue;
      const fn = olLayer.getStyleFunction()!;
      for (const f of olLayer.getSource()!.getFeatures()) {
        if (f.get('jvfElementName') !== el) continue;
        const style = fn(f, res);
        if (Array.isArray(style) ? style.length > 0 : !!style) n++;
      }
    }
    return n;
  }, elementName);
}

test.describe('Panel vrstev — klávesnice', () => {
  test('jedna zastávka tabulátoru, šipky mezi položkami, mezerník vrstvu skryje a vrátí', async ({ page }) => {
    await loadSample(page);
    const items = page.locator('#jvf-layers-list .layer-item');
    // Položka je přepínací tlačítko; jen jedna je v pořadí tabulátoru.
    await expect(items.first()).toHaveJSProperty('tagName', 'BUTTON');
    await expect(page.locator('#jvf-layers-list .layer-item[tabindex="0"]')).toHaveCount(1);

    // Z hledání vrstvy tabulátorem do seznamu (na první položku).
    await page.focus('#layer-search');
    await page.keyboard.press('Tab');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await expect(items.nth(1)).toBeFocused();
    await expect(items.nth(1)).toHaveAttribute('tabindex', '0');
    await expect(items.first()).toHaveAttribute('tabindex', '-1');
    await page.keyboard.press('End');
    await expect(items.last()).toBeFocused();
    await page.keyboard.press('Home');
    await expect(items.first()).toBeFocused();
    await page.keyboard.press('ArrowDown');

    // Mezerník vrstvu skryje (aria-pressed i mapa), druhý ji vrátí.
    const item = items.nth(1);
    const element = (await item.getAttribute('data-layer-key'))!;
    expect(await drawnCount(page, element)).toBeGreaterThan(0);
    await page.keyboard.press('Space');
    await expect(item).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => drawnCount(page, element)).toBe(0);
    await expect(item).toBeFocused();
    await page.keyboard.press('Space');
    await expect(item).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => drawnCount(page, element)).toBeGreaterThan(0);

    // Tabulátor seznam opustí (žádná další položka vrstvy).
    await page.keyboard.press('Tab');
    expect(await focusInside(page, '#jvf-layers-list')).toBe(false);
  });

  test('hledání vrstvy dál filtruje a šipky přeskočí skryté položky', async ({ page }) => {
    await loadSample(page);
    const total = await page.locator('#jvf-layers-list .layer-item').count();
    await page.focus('#layer-search');
    await page.keyboard.type('budova');
    const shown = page.locator('#jvf-layers-list .layer-item:visible');
    await expect.poll(() => shown.count()).toBeLessThan(total);
    expect(await shown.count()).toBeGreaterThan(0);
    // Zastávka tabulátoru je na viditelné položce (před seznamem je ještě
    // křížek pro vymazání hledání).
    await page.keyboard.press('Tab');
    await expect(page.locator('.search-field:has(#layer-search) .search-clear')).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(shown.first()).toBeFocused();
    await page.keyboard.press('End');
    await expect(shown.last()).toBeFocused();
  });
});

test.describe('Modální okna — fokus', () => {
  test('O aplikaci: fokus v okně, tabulátor nevyjde ven, Esc zavře a vrátí fokus na spouštěč', async ({ page }) => {
    await page.focus('#btn-app-launcher');
    await page.keyboard.press('Enter');
    await expect(page.locator('#app-launcher')).toBeVisible();
    // Z dlaždice nástroje tabulátorem na odkaz „O aplikaci a historie verzí“.
    for (let i = 0; i < 10 && !(await active(page)).text.startsWith('O aplikaci'); i++) {
      await page.keyboard.press('Tab');
    }
    expect((await active(page)).text).toContain('O aplikaci');
    await page.keyboard.press('Enter');
    await expect(page.locator('#info-modal')).toBeVisible();
    expect(await focusInside(page, '#info-modal [role="dialog"]')).toBe(true);
    await expectTabTrapped(page, '#info-modal [role="dialog"]');
    await page.keyboard.press('Escape');
    await expect(page.locator('#info-modal')).toBeHidden();
    expect((await active(page)).id).toBe('btn-app-launcher');
  });

  test('Legenda: fokus v hledání, tabulátor nevyjde ven, Esc zavře jen okno (ne Přehled prvků) a vrátí fokus', async ({ page }) => {
    await loadSample(page);
    await page.focus('#btn-features');
    await page.keyboard.press('Enter');
    await expect(page.locator('#features-panel')).toBeVisible();
    await page.focus('#btn-legend');
    await page.keyboard.press('Enter');
    await expect(page.locator('#legend-modal')).toBeVisible();
    await expect(page.locator('#legend-modal-search')).toBeFocused();
    await expectTabTrapped(page, '#legend-modal [role="dialog"]');
    await page.keyboard.press('Escape');
    await expect(page.locator('#legend-modal')).toBeHidden();
    await expect(page.locator('#btn-legend')).toBeFocused();
    // Esc patřil oknu — Přehled prvků zůstal otevřený; další Esc ho zavře.
    await expect(page.locator('#features-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#features-panel')).toBeHidden();
  });

  test('potvrzovací dialog (druhý soubor): fokus na hlavním tlačítku, tabulátor nevyjde ven, Esc vrátí fokus', async ({ page }) => {
    await loadSample(page);
    await page.focus('#btn-upload');
    // Výběr souboru tlačítkem „Nahrát soubor“ (dialog prohlížeče nahrazuje setInputFiles).
    await page.setInputFiles('#file-input', fixturePath('ukazka_DI.xml'));
    await expect(page.locator('#confirm-modal')).toBeVisible();
    await expect(page.locator('#confirm-modal-footer .btn-primary')).toBeFocused();
    await expect(page.locator('#confirm-modal-footer .btn-primary')).toHaveText('Přidat');
    await expectTabTrapped(page, '#confirm-modal [role="dialog"]');
    await page.keyboard.press('Escape');
    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('#btn-upload')).toBeFocused();
    // Zrušeno — druhý projekt se nepřidal.
    await expect(page.locator('.project-item')).toHaveCount(1);
  });

  test('křížky oken mají přístupný název', async ({ page }) => {
    for (const id of ['info-modal-close', 'legend-modal-close', 'confirm-modal-close']) {
      await expect(page.locator(`#${id}`)).toHaveAttribute('aria-label', 'Zavřít');
    }
  });
});
