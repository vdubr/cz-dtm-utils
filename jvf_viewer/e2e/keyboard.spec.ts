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

/** Zvýrazněný záznam ve 2D mapě (dev háček). */
function highlighted2d(page: Page) {
  return page.evaluate(() =>
    (window as unknown as { __jvfDebug: { highlightedRef2d: () => { elementName: string; objectId: string } | null } })
      .__jvfDebug.highlightedRef2d());
}

/** Otevře Přehled prvků klávesnicí a přejde tabulátorem z hledání do seznamu. */
async function enterFeatureList(page: Page): Promise<void> {
  await page.focus('#btn-features');
  await page.keyboard.press('Enter');
  await expect(page.locator('#features-panel')).toBeVisible();
  await page.focus('#features-search');
  await page.keyboard.press('Tab');
}

test.describe('Přehled prvků — klávesnice', () => {
  test('rozbalení Enterem s fokusem na hlavičce, výběr řádku Enterem, šipka vlevo na hlavičku, Esc zavře panel', async ({ page }) => {
    await loadSample(page);
    await enterFeatureList(page);
    const toggles = page.locator('#features-list .feature-group-toggle');
    const first = toggles.first();
    // Jedna zastávka tabulátoru: první hlavička (tlačítko rozbalení).
    await expect(first).toBeFocused();
    await expect(page.locator('#features-list [data-focus-key][tabindex="0"]')).toHaveCount(1);
    // ukazka_ZPS (8 typů) se rozbalí sama → Enter sbalí, druhý Enter rozbalí;
    // seznam se přitom staví znovu a fokus zůstává na hlavičce (R5).
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Enter');
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await expect(first).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await expect(first).toBeFocused();
    // Šipka vlevo sbalí, vpravo rozbalí.
    await page.keyboard.press('ArrowLeft');
    await expect(first).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('ArrowDown');
    await expect(toggles.nth(1)).toBeFocused();
    await page.keyboard.press('ArrowUp');
    await page.keyboard.press('ArrowRight');
    await expect(first).toHaveAttribute('aria-expanded', 'true');
    await expect(first).toBeFocused();

    // Šipka dolů na první řádek; Enter prvek vybere a zvýrazní v mapě.
    await page.keyboard.press('ArrowDown');
    const row = page.locator('#features-list .feature-row.has-target').first();
    await expect(row).toBeFocused();
    await expect(row).toHaveAttribute('role', 'button');
    await expect(row).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-current', 'true');
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(row).toHaveClass(/active/);
    await expect.poll(() => highlighted2d(page)).toEqual({
      elementName: await row.getAttribute('data-element'),
      objectId: await row.getAttribute('data-id'),
    });
    await expect(row).toBeFocused();
    // Mezerník na dalším řádku vybere ten (předchozí výběr zruší).
    await page.keyboard.press('ArrowDown');
    const row2 = page.locator('#features-list .feature-row.has-target').nth(1);
    await expect(row2).toBeFocused();
    await page.keyboard.press('Space');
    await expect(row2).toHaveAttribute('aria-current', 'true');
    await expect(row).not.toHaveAttribute('aria-current', 'true');

    // Šipka vlevo z řádku skočí na hlavičku jeho skupiny.
    await page.keyboard.press('ArrowLeft');
    await expect(first).toBeFocused();
    // Esc zavře panel a fokus se vrátí na tlačítko „Přehled prvků“.
    await page.keyboard.press('Escape');
    await expect(page.locator('#features-panel')).toBeHidden();
    await expect(page.locator('#btn-features')).toBeFocused();
  });

  test('oko kategorie z klávesnice skryje vrstvu a skupinu nerozbalí; tabulátor seznam opustí', async ({ page }) => {
    await loadSample(page);
    await enterFeatureList(page);
    const header = page.locator('#features-list .feature-group-header').first();
    const toggle = header.locator('.feature-group-toggle');
    const eye = header.locator('.group-visibility-btn');
    // Sbalit skupinu, ať je vidět, že ji oko nerozbalí.
    await page.keyboard.press('Enter');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Oko je v pořadí tabulátoru hned za aktuální hlavičkou (ostatní oka ne).
    await page.keyboard.press('Tab');
    await expect(eye).toBeFocused();
    await expect(page.locator('#features-list .group-visibility-btn[tabindex="0"]')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(header).toHaveClass(/layer-hidden/);
    await expect(eye).toHaveAttribute('aria-pressed', 'false');
    await expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // Seznam se přestavěl (viditelnost vrstev) — fokus zůstal na oku.
    await expect(eye).toBeFocused();
    const key = (await header.getAttribute('data-layer-key'))!;
    await expect(page.locator(`#jvf-layers-list .layer-item[data-layer-key="${key}"]`)).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Space');
    await expect(header).not.toHaveClass(/layer-hidden/);
    await expect(eye).toBeFocused();
    // Šipka dolů z oka = další hlavička.
    await page.keyboard.press('ArrowDown');
    await expect(page.locator('#features-list .feature-group-toggle').nth(1)).toBeFocused();
    // Tabulátor: oko aktuální hlavičky, pak ven ze seznamu.
    await page.keyboard.press('Tab');
    await expect(page.locator('#features-list .group-visibility-btn').nth(1)).toBeFocused();
    await page.keyboard.press('Tab');
    expect(await focusInside(page, '#features-list')).toBe(false);
  });

  test('hledání přestaví seznam, fokus zůstane v poli; zmizelá položka předá zastávku tabulátoru nejbližší předchozí', async ({ page }) => {
    await loadSample(page);
    await enterFeatureList(page);
    const items = page.locator('#features-list [data-focus-key]');
    await page.keyboard.press('End');
    await expect(items.last()).toBeFocused();
    const headers = page.locator('#features-list .feature-group-header');
    const groupsBefore = await headers.count();
    // Hledání názvu první skupiny vyřadí poslední skupinu i s aktuálním
    // řádkem; fokus zůstává v poli hledání (seznam si ho nebere).
    const name = (await page.locator('#features-list .feature-group-name').first().textContent())!.trim();
    await page.focus('#features-search');
    await page.keyboard.type(name);
    await expect.poll(() => headers.count()).toBeLessThan(groupsBefore);
    await expect(page.locator('#features-search')).toBeFocused();
    // Zastávka tabulátoru přešla na nejbližší předchozí položku, která zůstala
    // (poslední řádek zbylé skupiny) — tabulátorem (přes křížek hledání) na ni.
    await expect(page.locator('#features-list [data-focus-key][tabindex="0"]')).toHaveCount(1);
    const stop = await page.locator('#features-list [data-focus-key][tabindex="0"]').getAttribute('data-focus-key');
    expect(stop).toBe(await items.last().getAttribute('data-focus-key'));
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    await expect(items.last()).toBeFocused();
  });

  test('výběr prvku klikem v mapě fokus z mapy nepřesune; řádek se stane zastávkou tabulátoru', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    // Počkat, až doběhne přiblížení na data (jako selection.spec.ts).
    const view = () => page.evaluate(() => {
      const v = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug.olMap.getView();
      return [...v.getCenter()!, v.getResolution()!];
    });
    await expect.poll(async () => {
      const a = await view();
      await page.waitForTimeout(150);
      const b = await view();
      return a.reduce((s, x, i) => s + Math.abs(x - b[i]!), 0);
    }).toBeLessThan(0.001);
    const box = (await page.locator('#map-container').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const active = page.locator('.feature-row.active');
    await expect(active).toHaveCount(1);
    await expect(active).toHaveAttribute('aria-current', 'true');
    await expect(active).toHaveAttribute('tabindex', '0');
    expect(await focusInside(page, '#features-panel')).toBe(false);
  });

  test('úchyt šířky panelu: šipka vlevo / vpravo změní šířku o 24 px v mezích', async ({ page }) => {
    await loadSample(page);
    await page.focus('#btn-features');
    await page.keyboard.press('Enter');
    const panel = page.locator('#features-panel');
    const handle = page.locator('#features-panel-resize');
    await expect(handle).toHaveAttribute('role', 'separator');
    await expect(handle).toHaveAttribute('aria-orientation', 'vertical');
    await expect(handle).toHaveAttribute('tabindex', '0');
    // Úchyt je první zastávkou tabulátoru panelu (před křížkem): z křížku zpět.
    await page.focus('#features-panel .sheet-close-btn');
    await page.keyboard.press('Shift+Tab');
    await expect(handle).toBeFocused();
    const width = () => panel.evaluate((el) => el.getBoundingClientRect().width);
    const w0 = await width();
    await page.keyboard.press('ArrowLeft');
    expect(await width()).toBeCloseTo(w0 + 24, 0);
    await expect(handle).toHaveAttribute('aria-valuenow', String(Math.round(w0 + 24)));
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await width()).toBeCloseTo(w0 - 24, 0);
    // Meze: nejméně 280 px, nejvýš 60 % okna.
    for (let i = 0; i < 40; i++) await page.keyboard.press('ArrowRight');
    expect(await width()).toBeCloseTo(280, 0);
    for (let i = 0; i < 60; i++) await page.keyboard.press('ArrowLeft');
    const vw = await page.evaluate(() => window.innerWidth);
    expect(await width()).toBeCloseTo(vw * 0.6, 0);

    // Myš beze změny: tažením úchytu doprava o 100 px se panel zúží o 100 px.
    const before = await width();
    const b = (await handle.boundingBox())!;
    await page.mouse.move(b.x + b.width / 2, b.y + 200);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2 + 100, b.y + 200, { steps: 5 });
    await page.mouse.up();
    expect(await width()).toBeCloseTo(before - 100, 0);
  });

  test('ID záznamu jde označit myší (řádek není tlačítko)', async ({ page }) => {
    await loadSample(page);
    await page.locator('#btn-features').click();
    const id = page.locator('#features-list .feature-row.has-target .feature-row-id').first();
    await expect(id).toBeVisible();
    const text = (await id.textContent())!.trim();
    const b = (await id.boundingBox())!;
    await page.mouse.move(b.x + 1, b.y + b.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width - 1, b.y + b.height / 2, { steps: 8 });
    await page.mouse.up();
    const selected = await page.evaluate(() => window.getSelection()?.toString() ?? '');
    expect(selected.length).toBeGreaterThan(5);
    expect(text).toContain(selected.trim());
  });
});

test.describe('Panel kontroly — klávesnice', () => {
  test('Enter na hlavičce skupiny nálezů rozbalí, Enter na řádku přiblíží na prvek, Esc zavře panel', async ({ page }) => {
    await loadSample(page);
    await page.focus('#btn-validate');
    await page.keyboard.press('Enter');
    await expect(page.locator('#error-panel')).toBeVisible();
    // Za filtry Vše / Chyby / Varování je seznam — jedna zastávka tabulátoru.
    await page.focus('.error-filters .filter-btn:last-child');
    await page.keyboard.press('Tab');
    const header = page.locator('#error-list .error-group-header').first();
    await expect(header).toBeFocused();
    await expect(header).toHaveJSProperty('tagName', 'BUTTON');
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#error-list [data-focus-key][tabindex="0"]')).toHaveCount(1);

    await page.keyboard.press('Enter');
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    await expect(header).toBeFocused();

    // Šipka dolů na první nález s objektem; Enter ho vybere a přiblíží.
    await page.keyboard.press('ArrowDown');
    const row = page.locator('#error-list .error-row.has-target').first();
    await expect(row).toBeFocused();
    await expect(row).toHaveAttribute('role', 'button');
    const resolution = () => page.evaluate(() =>
      (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug.olMap.getView().getResolution()!);
    const before = await resolution();
    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-current', 'true');
    await expect.poll(() => highlighted2d(page)).not.toBeNull();
    await expect.poll(resolution).toBeLessThan(before);
    await expect(row).toBeFocused();

    // Šipka vlevo: z řádku na hlavičku, pak sbalit.
    await page.keyboard.press('ArrowLeft');
    await expect(header).toBeFocused();
    await page.keyboard.press('ArrowLeft');
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await expect(row).toBeHidden();
    // Šipka vpravo rozbalí znovu, Esc zavře panel s návratem fokusu.
    await page.keyboard.press('ArrowRight');
    await expect(header).toHaveAttribute('aria-expanded', 'true');
    await page.keyboard.press('Escape');
    await expect(page.locator('#error-panel')).toBeHidden();
    await expect(page.locator('#btn-validate')).toBeFocused();
  });
});

test.describe('Panel projektů — klávesnice (beze změny, rozhodnutí T1)', () => {
  test('hlavička sbalí seznam Enterem, akce řádku jsou tlačítka v pořadí tabulátoru', async ({ page }) => {
    await loadSample(page);
    await page.focus('#projects-header');
    await page.keyboard.press('Enter');
    await expect(page.locator('#projects-header')).toHaveAttribute('aria-expanded', 'false');
    await page.keyboard.press('Enter');
    await expect(page.locator('#projects-header')).toHaveAttribute('aria-expanded', 'true');
    // Přiblížit, skrýt, odebrat — klik na řádek je jen zkratka tlačítka přiblížení.
    for (const cls of ['project-zoom-btn', 'project-visibility-btn', 'project-remove-btn']) {
      await page.keyboard.press('Tab');
      expect((await active(page)).className).toContain(cls);
    }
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

test.describe('Pole hledání — přístupný název', () => {
  test('hledání v panelu vrstev, Přehledu prvků, filtru atributu a Legendě má název (nejen zástupný text)', async ({ page }) => {
    await loadSample(page);
    await expect(page.getByRole('textbox', { name: 'Hledat vrstvu', exact: true })).toBeVisible();

    await page.locator('#btn-features').click();
    await expect(page.getByRole('textbox', { name: 'Hledat v Přehledu prvků', exact: true })).toBeVisible();
    const select = page.locator('#features-attr-filter .attr-filter-select');
    await select.focus();
    await expect.poll(() => select.locator('option').count()).toBeGreaterThan(1);
    const attr = await select.locator('option').nth(1).getAttribute('value');
    await select.selectOption({ index: 1 });
    await expect(page.getByRole('searchbox', { name: `Hledat v hodnotách atributu ${attr}`, exact: true })).toBeVisible();

    await page.locator('#btn-legend').click();
    await expect(page.locator('#legend-modal')).toBeVisible();
    await expect(page.getByRole('textbox', { name: 'Hledat v legendě', exact: true })).toBeVisible();
  });
});

test.describe('Karty nad mapou — klávesnice', () => {
  test('Podkladová mapa: Enter přesune fokus do karty (vybraný podklad), Tab v kartě, Esc vrátí fokus na tlačítko', async ({ page }) => {
    await loadSample(page);
    await page.focus('#btn-basemap-menu');
    await page.keyboard.press('Enter');
    await expect(page.locator('#basemap-card')).toBeVisible();
    // Fokus na zvoleném podkladu (radio „Základní mapa").
    expect(await active(page)).toMatchObject({ role: 'radio', text: 'Základní mapa' });
    // Další ovládací prvek karty (sytost) — obsah je z klávesnice dosažitelný.
    await page.keyboard.press('Tab');
    expect(await focusInside(page, '#basemap-card')).toBe(true);
    expect((await active(page)).id).toBe('basemap-opacity');
    await page.keyboard.press('Escape');
    await expect(page.locator('#basemap-card')).toBeHidden();
    await expect(page.locator('#btn-basemap-menu')).toBeFocused();
  });

  test('DTM: Enter přesune fokus do karty, Esc ji zavře a vrátí fokus na tlačítko', async ({ page }) => {
    await loadSample(page);
    await page.focus('#btn-dtm-menu');
    await page.keyboard.press('Enter');
    await expect(page.locator('#dtm-card')).toBeVisible();
    expect(await focusInside(page, '#dtm-card')).toBe(true);
    await page.keyboard.press('Escape');
    await expect(page.locator('#dtm-card')).toBeHidden();
    await expect(page.locator('#btn-dtm-menu')).toBeFocused();
  });

  test('myší beze změny: klik kartu otevře a fokus zůstane na tlačítku, druhý klik ji zavře', async ({ page }) => {
    await loadSample(page);
    for (const [btn, card] of [['#btn-basemap-menu', '#basemap-card'], ['#btn-dtm-menu', '#dtm-card']] as const) {
      await page.locator(btn).click();
      await expect(page.locator(card)).toBeVisible();
      await expect(page.locator(btn)).toBeFocused();
      await page.locator(btn).click();
      await expect(page.locator(card)).toBeHidden();
    }
  });
});
