import { test, expect, type Page } from '@playwright/test';
import { loadSample, fixturePath, openDtmCard, openKnCard, openTool, switchMode, type JvfDebug } from './helpers';

/**
 * Modul měření načtený v prohlížeči z dev serveru (`import('/src/…')` uvnitř
 * `page.evaluate`). Cesta je adresa dev serveru, ne cesta k souboru, takže ji
 * TypeScript nerozliší (`as string`) — typ dodá tento alias.
 */
type MeasureMath = typeof import('../src/map/measureMath');

/**
 * Kolik prvků 2D mapy style funkce vrstev opravdu kreslí, seskupeno podle
 * vlastnosti prvku (`jvfElementName`, `jvfZapisObjektu`, …) nebo značky
 * záznamu (`tags.part`, `tags.level` — objekt `jvfTags`, viz
 * `state/recordVisibility.ts`). Odfiltrovaný prvek má styl `undefined` →
 * nepočítá se. Vyžaduje dev háček `window.__jvfDebug`.
 */
function drawnBy(page: Page, prop: string): Promise<Record<string, number>> {
  return page.evaluate((prop) => {
    const d = (window as unknown as { __jvfDebug: {
      olMap: import('ol/Map').default;
      getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }>;
    } }).__jvfDebug;
    const res = d.olMap.getView().getResolution() ?? 1;
    const out: Record<string, number> = {};
    for (const { olLayer } of d.getJvfLayers()) {
      if (!olLayer.getVisible()) continue; // skrytá vrstva se nekreslí vůbec
      const fn = olLayer.getStyleFunction()!;
      for (const f of olLayer.getSource()!.getFeatures()) {
        const style = fn(f, res);
        if (Array.isArray(style) ? style.length > 0 : !!style) {
          const key = prop.startsWith('tags.')
            ? String((f.get('jvfTags') as Record<string, unknown> | undefined)?.[prop.slice(5)])
            : String(f.get(prop));
          out[key] = (out[key] ?? 0) + 1;
        }
      }
    }
    return out;
  }, prop);
}

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test.describe('Základní stav aplikace', () => {
  test('stránka se načte s hlavičkou a prázdným stavem', async ({ page }) => {
    await expect(page).toHaveTitle(/JVF DTM Prohlížeč/);
    await expect(page.locator('#app-header h1')).toHaveText('JVF Prohlížeč');

    // Bez načtených dat jsou datové akce zakázané.
    await expect(page.locator('#btn-validate')).toBeDisabled();
    await expect(page.locator('#btn-features')).toBeDisabled();

    // Uprostřed panelu vrstev je vodotisk s výzvou k přetažení dat.
    await expect(page.locator('#jvf-layers-list .panel-empty-hint')).toBeVisible();
    await expect(page.locator('#jvf-layers-list .panel-empty-hint')).toHaveText(/Přetáhněte data ve formátu JVF/);
    // Ikona vodotisku otevře výběr souboru (stejně jako „Nahrát soubor").
    const chooser = page.waitForEvent('filechooser');
    await page.locator('#jvf-layers-list [data-upload-trigger]').click();
    expect((await chooser).isMultiple()).toBe(true);
  });

  test('vyhledávače: hlavní adresa superjvf.cz a stránka /about s textem O aplikaci', async ({ page }) => {
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://superjvf.cz/');
    await expect(page.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://superjvf.cz/og-image.png');
    expect(await page.locator('noscript').innerHTML()).toContain('href="/about"');
    const res = await page.goto('./about');
    expect(res?.status()).toBe(200);
    await expect(page.locator('link[rel=canonical]')).toHaveAttribute('href', 'https://superjvf.cz/about');
    await expect(page.locator('h1')).toContainText('JVF DTM Prohlížeč');
    // Obsah je text okna O aplikaci (INFO_CONTENT_HTML).
    await expect(page.locator('main h3', { hasText: 'Co to je' })).toBeVisible();
    await expect(page.locator('main h3', { hasText: 'Historie verzí' })).toBeVisible();
    await expect(page.locator('a.open-app').first()).toHaveAttribute('href', '/');
  });

  test('nabídka ukázkových souborů se otevře a nabízí fixtures', async ({ page }) => {
    await expect(page.locator('#upload-menu')).toBeHidden();
    await page.locator('#btn-upload-menu').click();
    await expect(page.locator('#upload-menu')).toBeVisible();
    await expect(page.locator('.upload-menu-item[data-sample="ukazka_ZPS.xml"]')).toBeVisible();
    // Výchozí režim JVF: jen 4 ukázky JVF, ukázky UDM a ŽXML jsou skryté.
    await expect(page.locator('.upload-menu-item:visible')).toHaveCount(4);
    await expect(page.locator('.upload-menu-item[data-sample="udm_minimal.xml"]')).toBeHidden();
  });
});

test.describe('Režimy aplikace (JVF / UDM)', () => {
  test('výchozí nástroj je JVF na /; /udm otevře rovnou UDM', async ({ page }) => {
    await expect(page.locator('html')).toHaveAttribute('data-app', 'jvf');
    await expect(page.locator('html')).not.toHaveAttribute('data-app', 'udm');
    expect(new URL(page.url()).pathname).toBe('/');

    await page.goto('/udm');
    await expect(page).toHaveTitle(/^UDM Prohlížeč/);
    await expect(page.locator('#app-header h1')).toHaveText('UDM Prohlížeč');
    await expect(page.locator('html')).toHaveAttribute('data-app', 'udm');
    await page.locator('#btn-upload-menu').click();
    await expect(page.locator('.upload-menu-item:visible')).toHaveCount(3);
    await expect(page.locator('.upload-menu-item[data-sample="udm_minimal.xml"]')).toBeVisible();
  });

  test('přepnutí bez dat je okamžité a zapíše nástroj do adresy (/udm, /)', async ({ page }) => {
    await switchMode(page, 'udm');
    await expect(page.locator('#confirm-modal')).toBeHidden();
    expect(new URL(page.url()).pathname).toBe('/udm');
    await switchMode(page, 'jvf');
    expect(new URL(page.url()).pathname).toBe('/');
  });

  test('starý odkaz ?mode=jzm (dřív JŽM) se převede na /zxml', async ({ page }) => {
    await page.goto('/?mode=jzm');
    await expect(page.locator('html')).toHaveAttribute('data-app', 'zxml');
    const url = new URL(page.url());
    expect(url.pathname).toBe('/zxml');
    expect(url.searchParams.get('mode')).toBeNull();
  });

  test('stará adresa /jzm (dřív JŽM) se převede na /zxml', async ({ page }) => {
    await page.goto('/jzm');
    await expect(page.locator('html')).toHaveAttribute('data-app', 'zxml');
    expect(new URL(page.url()).pathname).toBe('/zxml');
  });

  test('spouštěč nástrojů: dlaždice jsou odkazy na /, /udm, /zxml; aktivní je zvýrazněná; Esc zavře', async ({ page }) => {
    await page.locator('#btn-app-launcher').click();
    const launcher = page.locator('#app-launcher');
    await expect(launcher).toBeVisible();
    await expect(page.locator('#btn-app-launcher')).toHaveAttribute('aria-expanded', 'true');
    const tiles = launcher.locator('.app-launcher-tile');
    await expect(tiles).toHaveCount(3);
    expect(await tiles.evaluateAll((els) => els.map((e) => (e as HTMLAnchorElement).getAttribute('href')))).toEqual(['/', '/udm', '/zxml']);
    await expect(launcher.locator('.app-launcher-tile[data-mode-btn="jvf"]')).toHaveAttribute('aria-current', 'page');
    // Popis nástroje a formátu: aktivní, při najetí na dlaždici její nástroj.
    const desc = launcher.locator('.app-launcher-desc');
    await expect(desc).toContainText('JVF DTM 1.4.3');
    await launcher.locator('.app-launcher-tile[data-mode-btn="zxml"]').hover();
    await expect(desc).toContainText('ŽXML 1.5.1.6');
    await page.mouse.move(5, 700);
    await expect(desc).toContainText('JVF DTM');
    await page.keyboard.press('Escape');
    await expect(launcher).toBeHidden();
  });

  test('každý nástroj má vlastní barevné schéma (i v tmavém motivu)', async ({ page }) => {
    const primary = () =>
      page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary').trim());
    const jvf = await primary();
    await switchMode(page, 'udm');
    const udm = await primary();
    await switchMode(page, 'zxml');
    const zxml = await primary();
    expect(new Set([jvf, udm, zxml]).size).toBe(3);
    await page.locator('#btn-theme').click();
    const zxmlDark = await primary();
    expect(zxmlDark).not.toBe(zxml);
    await expect(page.locator('#app-badge')).toHaveText('ŽXML');
  });

  test('soubor UDM v režimu JVF: Zrušit = nenačte se, Přepnout = načte se v UDM', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('udm_minimal.xml'));
    await expect(page.locator('#confirm-modal-title')).toHaveText(/režimu UDM/);
    await page.locator('#confirm-modal-footer button', { hasText: 'Zrušit' }).click();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('#btn-validate')).toBeDisabled();
    await expect(page.locator('html')).toHaveAttribute('data-app', 'jvf');

    await page.setInputFiles('#file-input', fixturePath('udm_minimal.xml'));
    await page.locator('#confirm-modal-footer button', { hasText: 'Přepnout do UDM' }).click();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-app', 'udm');
    await expect(page.locator('.project-item .project-name')).toHaveAttribute('title', /UDM 2\.1\.1/);
  });

  test('soubor JVF v režimu UDM nabídne přepnutí do JVF', async ({ page }) => {
    await switchMode(page, 'udm');
    await page.setInputFiles('#file-input', fixturePath('ukazka_ZPS.xml'));
    await expect(page.locator('#confirm-modal-title')).toHaveText(/režimu JVF/);
    await page.locator('#confirm-modal-footer button', { hasText: 'Přepnout do JVF' }).click();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-app', 'jvf');
    await expect(page.locator('.project-item .project-name')).toHaveAttribute('title', 'Verze JVF 1.4.3');
  });

  test('přepnutí s načtenými daty se ptá a zavře projekty', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await openTool(page, 'udm');
    await expect(page.locator('#confirm-modal-body')).toContainText('zavře načtený soubor');
    // Zrušit → nic se nemění
    await page.locator('#confirm-modal-footer button', { hasText: 'Zrušit' }).click();
    await expect(page.locator('#projects-list .project-item')).toHaveCount(1);
    await expect(page.locator('html')).toHaveAttribute('data-app', 'jvf');
    // Přepnout → projekty pryč, prázdný stav
    await openTool(page, 'udm');
    await page.locator('#confirm-modal-footer button', { hasText: 'Přepnout do UDM' }).click();
    await expect(page.locator('html')).toHaveAttribute('data-app', 'udm');
    await expect(page.locator('#projects-section')).toBeHidden();
    await expect(page.locator('#btn-validate')).toBeDisabled();
  });
});

test.describe('Načtení JVF souboru', () => {
  test('načte ukázku ZPS a povolí akční tlačítka', async ({ page }) => {
    // Prázdný stav → sekce Projekty ještě není vidět.
    await expect(page.locator('#projects-section')).toBeHidden();

    await loadSample(page, 'ukazka_ZPS.xml');

    await expect(page.locator('#btn-validate')).toBeEnabled();
    await expect(page.locator('#btn-features')).toBeEnabled();
    await expect(page.locator('#jvf-layers-list .layer-group').first()).toBeVisible();
    // Verze souboru (1.4.3) se ukáže u projektu jako info ikona (hover title).
    await expect(page.locator('.project-item .project-name')).toHaveAttribute(
      'title',
      'Verze JVF 1.4.3',
    );
  });

  test('načtení ukázky přes nabídku (fetch z fixtures) také funguje', async ({ page }) => {
    await page.locator('#btn-upload-menu').click();
    await page.locator('.upload-menu-item[data-sample="ukazka_DI.xml"]').click();

    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('#btn-validate')).toBeEnabled();
    await expect(page.locator('#jvf-layers-list .layer-item').first()).toBeVisible();
  });

  test('soubor s nepodporovanou verzí (1.5.0) je odmítnut', async ({ page }) => {
    // Verze 1.5.0 není mezi JVF_VERSIONS (1.4.3, 1.5.0.1, 1.5.0.2) → blokující modal
    // (#confirm-modal, ne nativní alert). Soubor se nenačte a tlačítka
    // zůstanou zakázaná.
    await page.setInputFiles('#file-input', fixturePath('test_verze_1.5.0.xml'));

    await expect(page.locator('#confirm-modal')).toBeVisible();
    await expect(page.locator('#confirm-modal-title')).toHaveText(/verze/i);
    await expect(page.locator('#confirm-modal-body')).toContainText('1.5.0');

    await page.locator('#confirm-modal-footer button').click();
    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('#btn-validate')).toBeDisabled();
  });

  test('soubor verze 1.5.0.1 se načte a tooltip názvu projektu ukáže verzi 1.5.0.1', async ({ page }) => {
    // Auto-detekce bez modalu; verze souboru se ukáže u projektu (hover title).
    await page.setInputFiles('#file-input', fixturePath('test_verze_1.5.0.1.xml'));

    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('#btn-validate')).toBeEnabled();
    await expect(page.locator('#jvf-layers-list .layer-item').first()).toBeVisible();
    await expect(page.locator('.project-item .project-name')).toHaveAttribute(
      'title',
      'Verze JVF 1.5.0.1',
    );
  });

  test('soubor verze 1.5.0.2 (produkční IS DMVS od 18. 11. 2026) se načte, zkontroluje a exportuje', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('test_verze_1.5.0.2.xml'));
    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('.project-item .project-name')).toHaveAttribute('title', 'Verze JVF 1.5.0.2');
    await expect(page.locator('#jvf-layers-list .layer-item').first()).toBeVisible();
    // Kontrola topologie doběhne (panel chyb se otevře).
    await page.locator('#btn-validate').click();
    await expect(page.locator('#error-panel')).toBeVisible();
    // Export do CAD.
    await page.locator('#btn-export-cad').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#confirm-modal-footer button', { hasText: 'Exportovat' }).click();
    expect((await downloadPromise).suggestedFilename()).toMatch(/\.dxf$/);
  });

  test('soubor UDM 2.1.1 se v režimu UDM načte bez modalu, s verzí UDM a skupinami UDM', async ({ page }) => {
    // VerzeJVFDTM 1.5.0.2 + VerzeJVFUDM 2.1.1 → UDM (ne odmítnutá verze 1.5.0.2).
    // Body souboru UDM se kreslí SVG symboly UDM (public/symboly/udm/).
    await switchMode(page, 'udm');
    const udmSymbol = page.waitForRequest(/\/symboly\/udm\/[\d-]+_[0-9a-f]{6}\.svg$/);
    await page.locator('#btn-upload-menu').click();
    await page.locator('.upload-menu-item[data-sample="udm_minimal.xml"]').click();
    await udmSymbol;

    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('#btn-validate')).toBeEnabled();
    await expect(page.locator('.project-item .project-name')).toHaveAttribute(
      'title',
      'Verze UDM 2.1.1 (JVF 1.5.0.2)',
    );
    // Objekty nad rámec DTM tvoří vlastní obsahové části ve vrstvách.
    for (const cast of ['ZPSUDM', 'DIUDM', 'OST']) {
      await expect(page.locator('#jvf-layers-list')).toContainText(cast);
    }
    // UDM = data geodeta celá jako nová → zvýraznění změn barvou je vypnuté
    // (kreslí se vlastní symbologií), nové záznamy zůstávají viditelné.
    // udm_minimal má nové, editované i mazané → přepínače typů s počty.
    await expect(page.locator('#toggle-highlight-zapis')).not.toBeChecked();
    await expect(page.locator('#toggle-show-inserted')).toBeChecked();
    await expect(page.locator('#row-show-deleted .changeset-count')).toHaveText('1');
  });

  test('Export do CAD v režimu JVF stáhne DXF ve vzhledu Katalogu DTM ČR', async ({ page }) => {
    // Tlačítko je i v režimu JVF (bez dat zakázané).
    await expect(page.locator('#btn-export-cad')).toBeVisible();
    await expect(page.locator('#btn-export-cad')).toBeDisabled();
    await page.setInputFiles('#file-input', fixturePath('ukazka_ZPS.xml'));
    await expect(page.locator('#btn-export-cad')).toBeEnabled();

    await page.locator('#btn-export-cad').click();
    await expect(page.locator('#confirm-modal-title')).toHaveText(/Export do CAD/);
    await expect(page.locator('#cad-fill')).toBeChecked();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#confirm-modal-footer button', { hasText: 'Exportovat' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('ukazka_ZPS.dxf');
    const { readFile } = await import('node:fs/promises');
    const dxf = await readFile((await download.path())!, 'utf-8');
    expect(dxf).toContain('AC1027');
    expect(dxf).toContain('ZPS_HraniceBudovy');
    // Podrobný bod ZPS = blok značky Katalogu (ne UDM).
    expect(dxf).toContain('DTM_ZPS_b_218_podr_bod_zps');
    expect(dxf).not.toMatch(/\n {2}2\nUDM_/);
  });

  test('Katalog DTM ČR v mapě: varianty podle atributu, plošná značka, OP jen obrysem', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('test_katalog_vzhled.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    const styles = await page.evaluate(() => {
      type L = { objektovyTyp: { elementName: string }; olLayer: { getSource(): { getFeatures(): unknown[] }; getStyleFunction(): (f: unknown, r: number) => unknown } };
      const out: Record<string, { icon?: string; fill?: string; stroke?: string }> = {};
      for (const l of (window as unknown as { __jvfDebug: { getJvfLayers(): L[] } }).__jvfDebug.getJvfLayers()) {
        const f = l.olLayer.getSource().getFeatures()[0];
        const st = l.olLayer.getStyleFunction()(f, 0.05);
        const s = (Array.isArray(st) ? st[0] : st) as {
          getImage(): { getSrc?(): string } | null;
          getFill(): { getColor(): string } | null;
          getStroke(): { getColor(): string } | null;
        };
        out[l.objektovyTyp.elementName] = {
          icon: s.getImage()?.getSrc?.()?.split('/').pop(),
          fill: s.getFill()?.getColor(),
          stroke: s.getStroke()?.getColor(),
        };
      }
      return out;
    });
    expect(styles['ObjektStokoveSiteBod']!.icon).toBe('TI_b_337_stok_sit_obj_sach.svg');
    expect(styles['ZarizeniTeplovodniSite']!.icon).toBe('TI_b_131_teplo_zar_tepl_sach.svg');
    expect(styles['DrobnaKulturniStavbaBod']!.icon).toBe('ZPS_b_159_st_kult_socha.svg');
    expect(styles['LesDefinicniBod']!.icon).toBe('ZPS_p_211_zps_pl_les_lab.svg');
    expect(styles['LesPlocha']!.fill).toBe('#d3e0bc');
    // Ochranné pásmo: obrys barvou Katalogu, výplň jen průsvitný nádech.
    expect(styles['OPPlynovodniSite']!.stroke).toBe('#4ce600');
    expect(styles['OPPlynovodniSite']!.fill).toBe('#4ce6001a');

    // Export: výplň lesa (HATCH), volbu lze vypnout.
    const exportDxf = async (fill: boolean): Promise<string> => {
      await page.locator('#btn-export-cad').click();
      if (!fill) await page.locator('#cad-fill').uncheck();
      const downloadPromise = page.waitForEvent('download');
      await page.locator('#confirm-modal-footer button', { hasText: 'Exportovat' }).click();
      const { readFile } = await import('node:fs/promises');
      return readFile((await (await downloadPromise).path())!, 'utf-8');
    };
    // Entita HATCH (od `0 HATCH` po další `0`) na hladině plochy lesa.
    const lesHatch = /\n {2}0\nHATCH\n(?:(?!\n {2}0\n)[\s\S])*?\n {2}8\nZPS_LesPlocha\n/;
    const withFill = await exportDxf(true);
    expect(withFill).toContain('DTM_ZPS_p_211_zps_pl_les_lab');
    expect(withFill).toMatch(lesHatch);
    const noFill = await exportDxf(false);
    expect(noFill).not.toMatch(lesHatch);
  });

  test('mapa a legenda: stejný styl i u změnových vět (změna jen lemem pod prvkem)', async ({ page }) => {
    // ukazka_DI = změnové věty, všechny záznamy nové (i) → zvýraznění zapnuté.
    await page.setInputFiles('#file-input', fixturePath('ukazka_DI.xml'));
    // Data načtená (vrstvy existují) — teprve pak číst styly.
    await expect(page.locator('#btn-features')).toBeEnabled();
    await expect(page.locator('.layer-item', { hasText: 'osa pozemní komunikace' })).toBeVisible();
    await expect(page.locator('#toggle-highlight-zapis')).toBeChecked();
    const look = await page.evaluate(() => {
      type St1 = { getStroke(): { getColor(): string } | null };
      type St = St1 | St1[] | null;
      type L = {
        objektovyTyp: { elementName: string };
        olLayer: { getSource(): { getFeatures(): unknown[] }; getStyleFunction(): (f: unknown, r: number) => St };
        haloLayer: { getStyleFunction(): (f: unknown, r: number) => St };
      };
      // Linie se značkou (třída silnice) má styl [čára, značky] — tah je v prvním.
      const stroke = (s: St): string | undefined => (Array.isArray(s) ? s[0] : s)?.getStroke()?.getColor();
      const l = (window as unknown as { __jvfDebug: { getJvfLayers(): L[] } }).__jvfDebug
        .getJvfLayers()
        .find((x) => x.objektovyTyp.elementName === 'OsaPozemniKomunikace')!;
      const f = l.olLayer.getSource().getFeatures()[0];
      return {
        map: stroke(l.olLayer.getStyleFunction()(f, 1)),
        halo: stroke(l.haloLayer.getStyleFunction()(f, 1)),
      };
    });
    // Prvek ve stylu Katalogu (černá osa jako v legendě), změna = zelený lem.
    expect(look.map).toBe('#000000');
    expect(look.halo).toBe('#2da44e80');
    const swatch = page.locator('.layer-item', { hasText: 'osa pozemní komunikace' }).locator('line, .layer-symbol-line').first();
    const swatchColor = await swatch.evaluate((el) =>
      el.getAttribute('stroke') ?? getComputedStyle(el).backgroundColor,
    );
    expect(['#000000', 'rgb(0, 0, 0)']).toContain(swatchColor);
    // Bez zvýraznění lem zmizí, styl prvku zůstává.
    await page.locator('#btn-changes-menu').click();
    await page.locator('#toggle-highlight-zapis').uncheck({ force: true });
    const haloOff = await page.evaluate(() => {
      type L = { objektovyTyp: { elementName: string }; olLayer: { getSource(): { getFeatures(): unknown[] } }; haloLayer: { getStyleFunction(): (f: unknown, r: number) => unknown } };
      const l = (window as unknown as { __jvfDebug: { getJvfLayers(): L[] } }).__jvfDebug
        .getJvfLayers()
        .find((x) => x.objektovyTyp.elementName === 'OsaPozemniKomunikace')!;
      return l.haloLayer.getStyleFunction()(l.olLayer.getSource().getFeatures()[0], 1) ?? null;
    });
    expect(haloOff).toBeNull();
  });

  test('Export do CAD v režimu UDM stáhne DXF ve vzhledu UDM', async ({ page }) => {
    await switchMode(page, 'udm');
    await expect(page.locator('#btn-export-cad')).toBeVisible();
    await expect(page.locator('#btn-export-cad')).toBeDisabled();
    await page.locator('#btn-upload-menu').click();
    await page.locator('.upload-menu-item[data-sample="udm_pontonovy_most.xml"]').click();
    await expect(page.locator('#btn-export-cad')).toBeEnabled();

    await page.locator('#btn-export-cad').click();
    await expect(page.locator('#confirm-modal-title')).toHaveText(/Export do CAD/);
    // DWG se neexportuje — dialog radí uložit DXF v AutoCADu jako DWG.
    await expect(page.locator('input[name="cad-format"]')).toHaveCount(2);
    await expect(page.locator('.cad-dwg')).toContainText('uložte jako DWG');

    const downloadPromise = page.waitForEvent('download');
    await page.locator('#confirm-modal-footer button', { hasText: 'Exportovat' }).click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('udm_pontonovy_most.dxf');
    const { readFile } = await import('node:fs/promises');
    const dxf = await readFile((await download.path())!, 'utf-8');
    expect(dxf).toContain('AC1027');
    expect(dxf).toContain('DI_ObvodMostu');
    expect(dxf).toContain('Upresneni=pontonový most');
  });

  test('ukázka UDM s pontonovým mostem se načte z nabídky', async ({ page }) => {
    await switchMode(page, 'udm');
    await page.locator('#btn-upload-menu').click();
    await page.locator('.upload-menu-item[data-sample="udm_pontonovy_most.xml"]').click();

    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('#jvf-layers-list')).toContainText('obvod mostu');
    await expect(page.locator('#jvf-layers-list')).toContainText('provozní plocha pozemní komunikace');
  });
});

test.describe('Režim ŽXML (data Správy železnic)', () => {
  test('/zxml: ukázky ŽXML v nabídce, Export do CAD a jediná legenda', async ({ page }) => {
    await page.goto('/zxml');
    await expect(page.locator('html')).toHaveAttribute('data-app', 'zxml');
    await page.locator('#btn-upload-menu').click();
    await expect(page.locator('.upload-menu-item:visible')).toHaveCount(5);
    await expect(page.locator('.upload-menu-item[data-sample="zxml_nadrazi.xml"]')).toBeVisible();
    await expect(page.locator('#btn-export-cad')).toBeVisible();
    // Jedna legenda pro všechny nástroje (samostatná Legenda znaků zrušena).
    await expect(page.locator('#btn-legend')).toBeVisible();
    await expect(page.locator('#btn-symbol-legend')).toHaveCount(0);
  });

  test('vzorník znaků SŽ: souběžné čáry, značky podél linie, rozšíření číselníků SŽ (2D, legenda, 3D)', async ({ page }) => {
    const webglErrors: string[] = [];
    page.on('console', (m) => { if (/GL_INVALID/.test(m.text())) webglErrors.push(m.text()); });
    await switchMode(page, 'zxml');
    await page.locator('#btn-upload-menu').click();
    await page.locator('.upload-menu-item[data-sample="zxml_vzornik.xml"]').click();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    const info = await page.evaluate(() => {
      type S = {
        lineNoAxis?: boolean;
        lineStrokes?: { endTicks: boolean }[];
        lineRepeat?: { svg: string };
        pointSvg?: string;
      };
      type L = { objektovyTyp: { elementName: string }; olLayer: { getSource(): { getFeatures(): { get(k: string): unknown }[] } } };
      const layers = (window as unknown as { __jvfDebug: { getJvfLayers(): L[] } }).__jvfDebug.getJvfLayers();
      const styles = (el: string): S[] =>
        layers.find((l) => l.objektovyTyp.elementName === el)?.olLayer.getSource().getFeatures()
          .map((f) => f.get('jvfResolvedStyle') as S) ?? [];
      return {
        brzda: styles('Brzda').some((st) => st.lineNoAxis && (st.lineStrokes?.length ?? 0) > 0),
        izolovana: styles('IzolovanaKolejnice').some((st) => st.lineStrokes?.some((l) => l.endTicks)),
        zabradli: styles('ZabradliHorniHrana').every((st) => st.lineRepeat?.svg.startsWith('zxml/')),
        // Objekt JVF: hodnoty z rozšíření číselníku SŽ značkou SLD (zbytek Katalogem).
        elektro: styles('ZarizeniElektrickeSite').filter((st) => st.pointSvg?.startsWith('zxml/')).length,
      };
    });
    expect(info.brzda).toBe(true);
    expect(info.izolovana).toBe(true);
    expect(info.zabradli).toBe(true);
    expect(info.elektro).toBeGreaterThan(3);

    // Legenda DTM: varianty SŽ podle hodnot číselníku i rozšíření číselníků SŽ u objektů JVF.
    await page.locator('#btn-legend').click();
    await page.locator('#legend-modal-search').fill('kabelová rezerva');
    await expect(page.locator('#legend-modal-body .legend-tile', { hasText: 'zařízení elektrické sítě' }).first()).toBeVisible();
    await page.locator('#legend-modal-close').click();

    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await expect.poll(() => page.evaluate(() =>
      (window as unknown as { __jvfDebug: { lineSymbols3d: () => number } }).__jvfDebug.lineSymbols3d())).toBeGreaterThan(20);

    // SVG značky bodů: rastr textur je omezený (velké SVG SŽ by zahltily GPU
    // a WebGL by ztratil kontext — scéna po posunu zmizela).
    await page.locator('#three-canvas').evaluate((c) => {
      (window as unknown as { __lost: number }).__lost = 0;
      c.addEventListener('webglcontextlost', () => (window as unknown as { __lost: number }).__lost++);
    });
    await page.locator('#toggle-svg-symbols').check({ force: true });
    const box = (await page.locator('#three-canvas').boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down({ button: 'right' });
    await page.mouse.move(box.x + box.width / 2 + 60, box.y + box.height / 2 + 30, { steps: 10 });
    await page.mouse.up({ button: 'right' });
    await page.waitForTimeout(1000);
    expect(await page.evaluate(() => (window as unknown as { __lost: number }).__lost)).toBe(0);
    type Stats = { drawCalls: number; sprites: number; spritesLoaded: number; spritesVisible: number; dotsVisible: number } | null;
    const stats = () => page.evaluate(() =>
      (window as unknown as { __jvfDebug: { scene3dStats: () => Stats } }).__jvfDebug.scene3dStats());
    expect((await stats())?.drawCalls).toBeGreaterThan(100);
    // Všechny sprity mají texturu v plné (omezené) velikosti — ne zástupce 1×1.
    await expect.poll(async () => { const st = await stats(); return st && st.sprites > 100 && st.spritesLoaded === st.sprites; }).toBe(true);
    // Každý bod je vidět — ikona, nebo (malá na obrazovce) puntík místo ní.
    const st = (await stats())!;
    expect(st.spritesVisible + st.dotsVisible).toBe(st.sprites);
    expect(webglErrors).toEqual([]);
  });

  test('testovací data SŽ (ŽXML 1.4.2.1, 15 MB, tisíce &quot;) se načtou jako první ukázka', async ({ page }) => {
    await switchMode(page, 'zxml');
    await page.locator('#btn-upload-menu').click();
    const first = page.locator('.upload-menu-item:visible').first();
    await expect(first).toHaveAttribute('data-sample', 'zxml_ukazkova_data.xml');
    await first.click();
    await expect(page.locator('.project-item .project-name')).toHaveAttribute('title', /ŽXML 1\.4\.2\.1/, { timeout: 60_000 });
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('#jvf-layers-list .layer-item').first()).toBeVisible();
  });

  test('soubor ŽXML v režimu JVF nabídne přepnutí do ŽXML', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('zxml-prvky-sz.xml'));
    await expect(page.locator('#confirm-modal-title')).toHaveText(/režimu ŽXML/);
    await page.locator('#confirm-modal-footer button', { hasText: 'Přepnout do ŽXML' }).click();
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('html')).toHaveAttribute('data-app', 'zxml');
    await expect(page.locator('.project-item .project-name')).toHaveAttribute(
      'title',
      'Verze ŽXML 1.4.2.1 (JVF 1.4.3)',
    );
  });

  test('nádraží ŽXML 1.5.1.6: symboly SŽ, obsahové části SŽ, export DXF', async ({ page }) => {
    await switchMode(page, 'zxml');
    const szSymbol = page.waitForRequest(/\/symboly\/zxml\/sz-[0-9a-f]+_[0-9a-f]{6}\.svg$/);
    await page.locator('#btn-upload-menu').click();
    await page.locator('.upload-menu-item[data-sample="zxml_nadrazi.xml"]').click();
    await szSymbol;
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await expect(page.locator('.project-item .project-name')).toHaveAttribute(
      'title',
      'Verze ŽXML 1.5.1.6 (JVF 1.5.0.2)',
    );
    for (const cast of ['ZDT', 'ZDD', 'H3D', 'ODSZ', 'SKLEP']) {
      await expect(page.locator('#jvf-layers-list')).toContainText(cast);
    }

    await page.locator('#btn-export-cad').click();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#confirm-modal-footer button', { hasText: 'Exportovat' }).click();
    const download = await downloadPromise;
    const { readFile } = await import('node:fs/promises');
    const dxf = await readFile((await download.path())!, 'utf-8');
    expect(dxf).toContain('ZDT_Baliza');
    expect(dxf).toMatch(/SZ_[0-9a-f]{8}/);
  });

  test('Legenda DTM v ŽXML: dlaždice ve vzhledu SŽ podle hodnot číselníku, stažení SVG (ZIP)', async ({ page }) => {
    await switchMode(page, 'zxml');
    await page.locator('#btn-legend').click();
    await expect(page.locator('#legend-modal-title')).toHaveText(/ŽXML 1\.5\.1\.6/);
    // Brzda: varianty podle typu (jednostranná / oboustranná) — souběžné čáry.
    await page.locator('#legend-modal-search').fill('brzda');
    const brzda = page.locator('#legend-modal-body .legend-tile', { hasText: 'oboustranná' });
    await expect(brzda).toHaveCount(1);
    expect(await brzda.locator('svg path').count()).toBeGreaterThan(1);
    // Balíza: značka SŽ pro každý typ.
    await page.locator('#legend-modal-search').fill('balíza');
    const prepinatelna = page.locator('#legend-modal-body .legend-tile').filter({
      has: page.locator('.legend-variant', { hasText: /^přepínatelná$/ }),
    });
    await expect(prepinatelna.locator('image')).toHaveCount(1);
    // Plot (objekt JVF): Katalog jako „ostatní hodnoty" + rozšíření SŽ.
    await page.locator('#legend-modal-search').fill('plot');
    await expect(page.locator('#legend-modal-body .legend-tile', { hasText: 'ostatní hodnoty' })).toHaveCount(1);
    await page.locator('#legend-modal-search').fill('');

    const downloadPromise = page.waitForEvent('download');
    await page.locator('#legend-download-svg').click();
    const download = await downloadPromise;
    expect(download.suggestedFilename()).toBe('znaky-zxml-1.5.1.6.zip');
    const { readFile } = await import('node:fs/promises');
    const zip = await readFile((await download.path())!);
    expect(zip.subarray(0, 4).toString('hex')).toBe('504b0304');
    expect(zip.toString('utf-8')).toContain('znaky.csv');
    expect(zip.toString('utf-8')).toContain('<svg');
  });

  for (const mode of ['jvf', 'udm', 'zxml'] as const) {
    test(`Legenda DTM (${mode}): lišta obsahových částí skočí na část a zvýrazní ji`, async ({ page }) => {
      if (mode !== 'jvf') await switchMode(page, mode);
      await page.locator('#btn-legend').click();
      const chips = page.locator('#legend-modal-parts .legend-part-chip');
      await expect(chips.first()).toHaveClass(/active/);
      const all = await chips.count();
      const target = mode === 'jvf' ? 'TI' : mode === 'udm' ? 'DIUDM' : 'ZDT';
      await page.locator(`.legend-part-chip[data-part="${target}"]`).click();
      await expect(page.locator(`.legend-part-chip[data-part="${target}"]`)).toHaveClass(/active/);
      // Sekce části je nahoře v legendě.
      await expect.poll(() => page.evaluate((part) => {
        const body = document.getElementById('legend-modal-body')!;
        const sec = body.querySelector(`.legend-cast-group[data-part="${part}"]`)!;
        return Math.round(sec.getBoundingClientRect().top - body.getBoundingClientRect().top);
      }, target)).toBeLessThanOrEqual(1);
      // Hledání zúží lištu na části s výsledky.
      await page.locator('#legend-modal-search').fill('budova');
      await expect.poll(() => chips.count()).toBeLessThan(all);
    });
  }

  test('Legenda DTM v JVF: bez stažení SVG, titulek Legenda DTM', async ({ page }) => {
    await page.locator('#btn-legend').click();
    await expect(page.locator('#legend-modal-title')).toHaveText('Legenda DTM');
    await expect(page.locator('#legend-download-svg')).toBeHidden();
  });

  test('Legenda DTM v UDM: vzhledy z knihovny ČKZ', async ({ page }) => {
    await switchMode(page, 'udm');
    await page.locator('#btn-legend').click();
    await expect(page.locator('#legend-modal-title')).toHaveText(/UDM 2\.1\.1/);
    await expect(page.locator('#legend-download-svg')).toBeVisible();
    expect(await page.locator('#legend-modal-body .legend-tile').count()).toBeGreaterThan(100);
  });
});

test.describe('Vzhled (Material Design 3)', () => {
  test('motiv se přepíná pro celou aplikaci (data-theme na <html>)', async ({ page }) => {
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    await page.locator('#btn-theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const bg = await page.locator('#app-header').evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(bg).toBe('rgb(30, 31, 37)'); // surface-container (tmavý)
  });

  test('zavírací tlačítko bočního panelu zavře Přehled prvků', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    await page.locator('.sheet-close-btn[data-close-for="btn-features"]').click();
    await expect(page.locator('#features-panel')).toBeHidden();
    await expect(page.locator('#btn-features')).not.toHaveClass(/active/);
  });

  test('na mobilu je panel vrstev výsuvný (menu, scrim)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const panel = page.locator('#layer-panel');
    await expect(page.locator('#btn-drawer')).toBeVisible();
    await expect(panel).not.toBeInViewport();
    await page.locator('#btn-drawer').click();
    await expect(panel).toBeInViewport();
    // Nástroj a spouštěč jsou na mobilu v panelu vrstev (spodní panel přes mapu).
    await expect(page.locator('#btn-app-launcher')).toBeHidden();
    await expect(page.locator('#btn-app-launcher-drawer')).toContainText('JVF Prohlížeč');
    await page.locator('#btn-app-launcher-drawer').click();
    await expect(page.locator('#app-launcher')).toBeVisible();
    await expect(panel).not.toBeInViewport();
    await page.locator('.app-launcher-tile[data-mode-btn="udm"]').click();
    await expect(page.locator('html')).toHaveAttribute('data-app', 'udm');
    await page.locator('#btn-drawer').click();
    await expect(panel).toBeInViewport();
    await page.locator('#drawer-scrim').click({ position: { x: 370, y: 400 } });
    await expect(panel).not.toBeInViewport();
  });
});

test.describe('Sekce Projekty', () => {
  test('sekce se sbalí a rozbalí klikem na hlavičku', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');

    const section = page.locator('#projects-section');
    const header = page.locator('#projects-header');
    const list = page.locator('#projects-list');

    // Načtený projekt → sekce viditelná, seznam rozbalený, počet v hlavičce.
    await expect(section).toBeVisible();
    await expect(list).toBeVisible();
    await expect(page.locator('#projects-list .project-item')).toHaveCount(1);
    await expect(page.locator('#projects-header-count')).toHaveText('1');
    await expect(header).toHaveAttribute('aria-expanded', 'true');

    // Sbalení → seznam skrytý, počet v hlavičce zůstává vidět.
    await header.click();
    await expect(section).toHaveClass(/collapsed/);
    await expect(list).toBeHidden();
    await expect(header).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#projects-header-count')).toBeVisible();
    await expect(page.locator('#projects-header-count')).toHaveText('1');

    // Rozbalení zpět.
    await header.click();
    await expect(section).not.toHaveClass(/collapsed/);
    await expect(list).toBeVisible();
    await expect(header).toHaveAttribute('aria-expanded', 'true');
  });

  test('projekt: oko skryje všechny prvky projektu, zeměkoule přiblíží na projekt', async ({ page }) => {
    await loadSample(page, 'ukazka_DI.xml');
    const row = page.locator('.project-item').first();
    await expect(row.locator('.project-version-info')).toHaveCount(0);
    await expect(row.locator('.project-zoom-btn')).toHaveText('public');
    const eye = row.locator('.project-visibility-btn');
    await expect(eye).toHaveText('visibility');

    const drawnTotal = async () => Object.values(await drawnBy(page, 'jvfElementName')).reduce((a, b) => a + b, 0);
    expect(await drawnTotal()).toBeGreaterThan(0);

    // Oko → nic se nekreslí, řádek ztlumený; znovu → zpět.
    await eye.click();
    await expect(eye).toHaveText('visibility_off');
    await expect(row).toHaveClass(/project-hidden/);
    expect(await drawnTotal()).toBe(0);
    await eye.click();
    await expect(eye).toHaveText('visibility');
    expect(await drawnTotal()).toBeGreaterThan(0);

    // Zeměkoule: po posunu mapy jinam vrátí pohled na rozsah projektu.
    type Dbg = { olMap: import('ol/Map').default; getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }> };
    const centerInProject = () => page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: Dbg }).__jvfDebug;
      const ext = d.getJvfLayers()[0]!.olLayer.getSource()!.getExtent()!;
      const c = d.olMap.getView().getCenter()!;
      const pad = 200;
      return c[0]! >= ext[0]! - pad && c[0]! <= ext[2]! + pad && c[1]! >= ext[1]! - pad && c[1]! <= ext[3]! + pad;
    });
    await page.evaluate(() => {
      (window as unknown as { __jvfDebug: Dbg }).__jvfDebug.olMap.getView().setCenter([-600000, -1100000]);
    });
    expect(await centerInProject()).toBe(false);
    await row.locator('.project-zoom-btn').click();
    await expect.poll(centerInProject, { timeout: 3000 }).toBe(true);
  });

  test('přidání a odebrání projektu nepřestaví vrstvy ostatních (klíče se mění jen při 1 ↔ 2 projektech)', async ({ page }) => {
    type Layer = { olLayer: import('ol/layer/Vector').default };
    type Dbg = { getJvfLayers: () => Layer[] };
    const addProject = async (name: string, count: number): Promise<void> => {
      await page.setInputFiles('#file-input', fixturePath(name));
      await page.locator('#confirm-modal-footer button', { hasText: 'Přidat' }).click();
      await expect(page.locator('.project-item')).toHaveCount(count);
    };
    /** Kolik vrstev uložených pod `tag` je pořád v mapě (tentýž objekt) a id prvních prvků. */
    const kept = (tag: string) => page.evaluate((t) => {
      const w = window as unknown as Record<string, Layer[]> & { __jvfDebug: Dbg };
      const now = new Set(w.__jvfDebug.getJvfLayers().map((l) => l.olLayer));
      return w[t]!.filter((l) => now.has(l.olLayer)).length;
    }, tag);
    const remember = (tag: string, from: number, to?: number) => page.evaluate(([t, a, b]) => {
      const w = window as unknown as Record<string, unknown> & { __jvfDebug: Dbg };
      w[t] = w.__jvfDebug.getJvfLayers().slice(a, b ?? undefined);
      return (w[t] as Layer[]).length;
    }, [tag, from, to] as const);
    const firstIds = () => page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: Dbg }).__jvfDebug;
      return d.getJvfLayers().map((l) => String(l.olLayer.getSource()!.getFeatures()[0]!.get('jvfObjectId')));
    });

    await loadSample(page, 'ukazka_DI.xml');
    expect((await firstIds()).every((id) => !id.startsWith('P'))).toBe(true);
    await addProject('ukazka_ZPS.xml', 2);
    // Dva projekty: klíče s prefixem projektu.
    expect((await firstIds()).every((id) => /^P\d+:/.test(id))).toBe(true);
    const n2 = await remember('__twoProjects', 0);
    expect(n2).toBeGreaterThan(0);

    // Třetí projekt: vrstvy prvních dvou zůstanou (tytéž objekty v mapě).
    await addProject('ukazka_KI.xml', 3);
    expect(await kept('__twoProjects')).toBe(n2);

    // Odebrání třetího: první dva pořád tytéž vrstvy a kreslí se.
    await page.locator('.project-remove-btn').nth(2).click();
    await page.locator('#confirm-modal-footer').getByRole('button', { name: 'Odebrat' }).click();
    await expect(page.locator('.project-item')).toHaveCount(2);
    expect(await kept('__twoProjects')).toBe(n2);
    const drawn = await drawnBy(page, 'jvfElementName');
    expect(Object.values(drawn).reduce((a, b) => a + b, 0)).toBeGreaterThan(0);

    // Zpět na jeden projekt: vrstvy se přestaví s klíči bez prefixu.
    await page.locator('.project-remove-btn').nth(1).click();
    await page.locator('#confirm-modal-footer').getByRole('button', { name: 'Odebrat' }).click();
    await expect(page.locator('.project-item')).toHaveCount(1);
    expect(await kept('__twoProjects')).toBe(0);
    expect((await firstIds()).every((id) => !id.startsWith('P'))).toBe(true);
  });

  test('sekce Projekty neroztlačuje panel — vrstvy jdou hned pod ni', async ({ page }) => {
    // Okno 900 px: nad Projekty jsou i sbalené sekce překryvů (DTM, katastr).
    await page.setViewportSize({ width: 1280, height: 900 });
    await loadSample(page, 'ukazka_DI.xml');

    const projectsBox = await page.locator('#projects-section').boundingBox();
    const jvfBox = await page.locator('.panel-section-jvf').boundingBox();
    expect(projectsBox).not.toBeNull();
    expect(jvfBox).not.toBeNull();

    // Projekty se drží u obsahu (1 řádek + hlavička) — ne polovina panelu;
    // veškerý volný prostor si bere sekce Vrstvy výkresu.
    expect(projectsBox!.height).toBeLessThan(120);
    expect(jvfBox!.height).toBeGreaterThan(projectsBox!.height * 2);

    // Vrstvy začínají těsně pod sekcí Projekty (žádná velká mezera).
    const gap = jvfBox!.y - (projectsBox!.y + projectsBox!.height);
    expect(gap).toBeLessThan(4);
  });
});

test.describe('Panely a validace', () => {
  test('tlačítko Zkontrolovat otevře panel topologické validace', async ({ page }) => {
    await loadSample(page);

    await expect(page.locator('#error-panel')).toBeHidden();
    await page.locator('#btn-validate').click();

    await expect(page.locator('#error-panel')).toBeVisible();
    await expect(page.locator('#btn-validate')).toHaveClass(/active/);
    await expect(page.locator('#error-summary')).not.toBeEmpty();

    // Přepnutí filtrů nálezů nemá spadnout.
    await page.locator('.filter-btn[data-filter="error"]').click();
    await expect(page.locator('.filter-btn[data-filter="error"]')).toHaveClass(/active/);
  });

  test('tlačítko Přehled prvků otevře panel s prvky', async ({ page }) => {
    await loadSample(page);

    await expect(page.locator('#features-panel')).toBeHidden();
    await page.locator('#btn-features').click();

    await expect(page.locator('#features-panel')).toBeVisible();
    await expect(page.locator('#btn-features')).toHaveClass(/active/);
    await expect(page.locator('#features-summary')).not.toBeEmpty();
  });
});

test.describe('Přepínání 2D / 3D', () => {
  test('3D tlačítko zobrazí Three.js plátno a zpět 2D mapu', async ({ page }) => {
    await loadSample(page);

    const canvas = page.locator('#three-canvas');
    const mapContainer = page.locator('#map-container');
    await expect(canvas).toBeHidden();

    await page.locator('#btn-3d').click();
    await expect(page.locator('#btn-3d')).toHaveClass(/active/);
    await expect(canvas).toBeVisible();
    await expect(mapContainer).toBeHidden();

    await page.locator('#btn-3d').click();
    await expect(page.locator('#btn-3d')).not.toHaveClass(/active/);
    await expect(canvas).toBeHidden();
    await expect(mapContainer).toBeVisible();
  });

  test('přepínač 2D | 3D nad mapou a tlačítko Terén jen ve 3D', async ({ page }) => {
    await loadSample(page);
    await expect(page.locator('#btn-view-2d')).toHaveClass(/active/);
    await expect(page.locator('#btn-terrain')).toBeHidden();

    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await expect(page.locator('#btn-view-2d')).not.toHaveClass(/active/);
    await expect(page.locator('#btn-terrain')).toBeVisible();
    await expect(page.locator('#btn-terrain')).toHaveAttribute('aria-pressed', 'false');

    // „2D" vrací do mapy; „Terén" zmizí.
    await page.locator('#btn-view-2d').click();
    await expect(page.locator('#map-container')).toBeVisible();
    await expect(page.locator('#btn-view-2d')).toHaveClass(/active/);
    await expect(page.locator('#btn-terrain')).toBeHidden();
  });

  // Výběr přežije přepnutí 2D → 3D → 2D: zvýraznění ve 3D a po návratu do 2D
  // znovu zvýraznění i přiblížení (mapa odsunutá pryč se vrátí na výběr).
  for (const kind of ['prvek', 'chyba'] as const) {
    test(`vybraný ${kind === 'prvek' ? 'prvek' : 'nález kontroly'} se přenese do 3D a zpět do 2D`, async ({ page }) => {
      await loadSample(page);
      const viewState = () => page.evaluate(() => {
        const v = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug.olMap.getView();
        return { center: v.getCenter()!, animating: v.getAnimating() };
      });
      // Doběhne úvodní přiblížení na data (fit 600 ms po načtení) — souběžná
      // animace by jinak mohla přebít přiblížení na výběr.
      await expect.poll(async () => (await viewState()).animating).toBe(false);
      const before = (await viewState()).center;
      if (kind === 'prvek') {
        await page.locator('#btn-features').click();
        await page.locator('.feature-row').first().click();
        await expect(page.locator('.feature-row.active')).toHaveCount(1);
      } else {
        await page.locator('#btn-validate').click();
        await expect(page.locator('#error-panel')).toBeVisible();
        // Skupiny nálezů jsou sbalené — rozbalit všechny a vybrat první nález s cílem.
        for (const h of await page.locator('.error-group-header').all()) await h.click();
        await page.locator('.error-row.has-target').first().click();
        await expect(page.locator('.error-row.active')).toHaveCount(1);
      }
      await expect.poll(() => page.evaluate(() =>
        (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug.highlight2d())).toBeGreaterThan(0);
      const centerOf = async () => (await viewState()).center;
      // Počkat na konec animace přiblížení na výběr: pohled se pohnul a už se
      // neanimuje (dva stejné vzorky středu by prošly i před jejím začátkem).
      await expect.poll(async () => {
        const s = await viewState();
        return !s.animating && Math.hypot(s.center[0]! - before[0]!, s.center[1]! - before[1]!) > 0.01;
      }).toBe(true);
      const selected = await centerOf();
      await page.evaluate(() => {
        const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
        const v = d.olMap.getView();
        v.setCenter([v.getCenter()![0]! + 5000, v.getCenter()![1]!]);
      });

      await page.locator('#btn-3d').click();
      await expect(page.locator('#three-canvas')).toBeVisible();
      await expect.poll(() => page.evaluate(() =>
        (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug.highlight3d())).toBeGreaterThan(0);

      await page.locator('#btn-view-2d').click();
      await expect(page.locator('#map-container')).toBeVisible();
      await expect.poll(() => page.evaluate(() =>
        (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug.highlight2d())).toBeGreaterThan(0);
      await expect.poll(async () => {
        const c = await centerOf();
        return Math.hypot(c[0]! - selected[0]!, c[1]! - selected[1]!);
      }).toBeLessThan(1);
    });
  }

  test('vrstva skrytá ve 2D zůstane skrytá ve 3D i po přestavbě scény; nová data ji zobrazí', async ({ page }) => {
    await loadSample(page, 'ukazka_DI.xml');
    const item = page.locator('#jvf-layers-list .layer-item').first();
    const key = (await item.getAttribute('data-layer-key'))!;
    const keys3d = () => page.evaluate(() =>
      (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug.visibleRecordKeys3d());
    /** Počet záznamů vrstvy `layer` viditelných ve 3D (vrstva = elementName). */
    const shown3d = async (layer: string) =>
      ((await keys3d()) ?? []).filter((k) => k.startsWith(`${layer}::`)).length;
    const drawn2d = async () => (await drawnBy(page, 'jvfElementName'))[key] ?? 0;
    expect(await drawn2d()).toBeGreaterThan(0);

    // Skrýt vrstvu v panelu vrstev ve 2D.
    await item.click();
    await expect(item).toHaveClass(/inactive/);
    expect(await drawn2d()).toBe(0);

    // 3D: vrstva skrytá, ostatní vidět.
    await page.locator('#btn-3d').click();
    await expect.poll(async () => ((await keys3d()) ?? []).length).toBeGreaterThan(0);
    expect(await shown3d(key)).toBe(0);

    // Přestavba scény (převýšení 2×) — vrstva dál skrytá.
    await page.locator('.btn-z-exag[data-exag="2"]').click();
    await expect(page.locator('.btn-z-exag[data-exag="2"]')).toHaveClass(/active/);
    await expect.poll(async () => ((await keys3d()) ?? []).length).toBeGreaterThan(0);
    expect(await shown3d(key)).toBe(0);

    // Zobrazit ve 3D a znovu skrýt — scéna sleduje panel vrstev.
    await item.click();
    await expect.poll(() => shown3d(key)).toBeGreaterThan(0);
    await item.click();
    await expect.poll(() => shown3d(key)).toBe(0);

    // Zpět do 2D: pořád skrytá.
    await page.locator('#btn-view-2d').click();
    await expect(page.locator('#map-container')).toBeVisible();
    expect(await drawn2d()).toBe(0);

    // Nová data (přidaný projekt) → všechny vrstvy zase vidět, i ve 3D.
    await page.setInputFiles('#file-input', fixturePath('ukazka_ZPS.xml'));
    await page.locator('#confirm-modal-footer button', { hasText: 'Přidat' }).click();
    await expect(page.locator('.project-item')).toHaveCount(2);
    await expect(page.locator('#jvf-layers-list .layer-item.inactive')).toHaveCount(0);
    expect(await drawn2d()).toBeGreaterThan(0);
    await page.locator('#btn-3d').click();
    await expect.poll(() => shown3d(key)).toBeGreaterThan(0);
  });

  test('ve 3D otevření a zavření postranního panelu přepočítá plátno', async ({ page }) => {
    await loadSample(page);
    await page.locator('#btn-3d').click();
    const canvas = page.locator('#three-canvas');
    await expect(canvas).toBeVisible();
    const sizes = () => page.evaluate(() => {
      const c = document.getElementById('three-canvas') as HTMLCanvasElement;
      const a = document.getElementById('map-area')!;
      return { canvas: c.width, area: a.clientWidth };
    });
    const full = (await sizes()).area;

    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    await expect.poll(async () => {
      const s = await sizes();
      return s.area < full && s.canvas === s.area;
    }).toBe(true);

    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeHidden();
    await expect.poll(async () => {
      const s = await sizes();
      return s.area === full && s.canvas === full;
    }).toBe(true);
  });

  test('3D se kreslí jen po změně: v klidu stojí, pohyb kamery i skrytí vrstvy překreslí', async ({ page }) => {
    await loadSample(page);
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    const frames = () => page.evaluate(() =>
      (window as unknown as { __jvfDebug: { scene3dStats: () => { frames: number } | null } }).__jvfDebug.scene3dStats()?.frames ?? -1);
    await expect.poll(frames).toBeGreaterThan(0);
    await page.waitForTimeout(800); // dojedou načítané textury a značky

    // V klidu (bez vstupu) se nekreslí — dřív každý snímek (~60 / s).
    const idle = await frames();
    await page.waitForTimeout(1000);
    expect(await frames()).toBe(idle);

    // Pohyb kamery (zoom tlačítkem) → aspoň jeden nový snímek.
    await page.locator('[data-nav="zoom-in"]').click();
    await expect.poll(frames).toBeGreaterThan(idle);

    // Skrytí vrstvy v panelu vrstev → překreslení.
    const afterZoom = await frames();
    const item = page.locator('#jvf-layers-list .layer-item').first();
    await item.click();
    await expect(item).toHaveClass(/inactive/);
    await expect.poll(frames).toBeGreaterThan(afterZoom);
  });
});

test.describe('Modály a ovládání', () => {
  test('modal O aplikaci se otevře a zavře', async ({ page }) => {
    await expect(page.locator('#info-modal')).toBeHidden();
    // Jediný vstup je odkaz ve spouštěči nástrojů (ikona „i" v patičce odpadla).
    await expect(page.locator('#btn-info')).toHaveCount(0);
    await page.locator('#btn-app-launcher').click();
    await page.locator('.app-launcher-link', { hasText: 'O aplikaci a historie verzí' }).click();
    await expect(page.locator('#app-launcher')).toBeHidden();
    await expect(page.locator('#info-modal')).toBeVisible();
    await expect(page.locator('#info-modal-body')).not.toBeEmpty();

    await page.locator('#info-modal-close').click();
    await expect(page.locator('#info-modal')).toBeHidden();
  });

  test('odebrání projektu popelnicí je potřeba potvrdit v dialogu', async ({ page }) => {
    await loadSample(page);
    const removeBtn = page.locator('.project-remove-btn').first();
    const footer = page.locator('#confirm-modal-footer');

    // Zrušit → projekt zůstává.
    await removeBtn.click();
    await expect(page.locator('#confirm-modal')).toBeVisible();
    await footer.getByRole('button', { name: 'Zrušit' }).click();
    await expect(page.locator('#confirm-modal')).toBeHidden();
    await expect(page.locator('.project-item')).toHaveCount(1);

    // Odebrat → projekt zmizí, panel vrstev ukáže vodotisk.
    await removeBtn.click();
    await footer.getByRole('button', { name: 'Odebrat' }).click();
    await expect(page.locator('.project-item')).toHaveCount(0);
    await expect(page.locator('#jvf-layers-list .panel-empty-hint')).toBeVisible();
  });

  test('legenda DTM se otevře a filtruje se hledáním', async ({ page }) => {
    await page.locator('#btn-legend').click();
    await expect(page.locator('#legend-modal')).toBeVisible();
    await expect(page.locator('#legend-modal-body')).not.toBeEmpty();

    await page.locator('#legend-modal-search').fill('budova');
    // Hledání jen nesmí modal shodit a tělo zůstává vyplněné.
    await expect(page.locator('#legend-modal-body')).not.toBeEmpty();

    await page.locator('#legend-modal-close').click();
    await expect(page.locator('#legend-modal')).toBeHidden();
  });

  test('legenda ukazuje reprezentativní barvu sítě z variant (elektro červená)', async ({ page }) => {
    // Trasa elektrické sítě nese barvu jen ve variantách (#e60000). Legenda
    // musí ukázat reprezentativní barvu z variant, ne jednotný TI fallback
    // (#ff9800).
    await page.locator('#btn-legend').click();
    await expect(page.locator('#legend-modal')).toBeVisible();
    await page.locator('#legend-modal-search').fill('trasa elektrické sítě');
    // Varianty podle napěťové hladiny = dlaždice pro každou (NN, VN, VVN, …);
    // hledání překreslí legendu se zpožděním — počkat na výsledek.
    await expect(page.locator('#legend-modal-body .legend-name').first()).toContainText(/trasa elektrické sítě/i);

    // Swatch trasy elektrické sítě nese červenou (#e60000) z variant — ne
    // oranžový TI fallback. (#ff9800 zůstává jen barvou hlavičky obsahové části.)
    const swatchHtml = await page.locator('.legend-swatch').first().innerHTML();
    expect(swatchHtml.toLowerCase()).toContain('e60000');
    expect(swatchHtml.toLowerCase()).not.toContain('ff9800');

    await page.locator('#legend-modal-close').click();
  });

  test('klik na prvek v mapě otevře zavřený panel Přehled prvků', async ({ page }) => {
    // Fixture s jedním velkým polygonem → klik do středu mapy ho trefí.
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    // Počkat, až se vrstva vykreslí (fitView + render dat).
    await expect(page.locator('#jvf-layers-list .layer-item').first()).toBeVisible();
    await page.waitForTimeout(700);

    // Panel je ve výchozím stavu zavřený.
    await expect(page.locator('#features-panel')).toBeHidden();

    // Klik do středu 2D mapy na prvek → panel se automaticky otevře a vybere prvek.
    // OL emituje `singleclick` ~250 ms po pointerup; toBeVisible retry to pokryje.
    const map = page.locator('#map-container');
    const box = (await map.boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);

    await expect(page.locator('#features-panel')).toBeVisible();
    await expect(page.locator('#btn-features')).toHaveClass(/active/);
    await expect(page.locator('.feature-row.active')).toBeVisible();
  });

  test('filtr obsahových částí nabízí části z dat (UDM: ZPSUDM, DIUDM, OST), lze vybrat více', async ({ page }) => {
    await page.goto('/udm');
    await page.setInputFiles('#file-input', fixturePath('UDM_ukazka-1.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled({ timeout: 30_000 });
    await page.locator('#btn-features').click();

    const chips = page.locator('.features-filter-btn');
    await expect(chips).toHaveText(['Vše', 'ZPS', 'TI', 'ZPSUDM', 'DIUDM', 'OST']);
    await expect(page.locator('#features-summary')).toHaveText('30 typů, 821 záznamů');

    await page.locator('.features-filter-btn[data-filter="DIUDM"]').click();
    await expect(page.locator('.features-filter-btn.active')).toHaveText('DIUDM');
    await expect(page.locator('#features-summary')).toContainText('13 z 821 záznamů');
    // Zůstanou jen skupiny části DIUDM.
    const groups = page.locator('.feature-group-header');
    await expect(groups.first()).toBeVisible();
    expect(await groups.count()).toBe(await page.locator('.feature-group-header.part-DIUDM').count());

    // Další část se k výběru přidá (výběr více částí), ne že by DIUDM nahradila.
    await page.locator('.features-filter-btn[data-filter="ZPS"]').click();
    await expect(page.locator('.features-filter-btn.active')).toHaveText(['ZPS', 'DIUDM']);
    await expect(page.locator('#features-summary')).toContainText('ZPS + DIUDM');
    await expect(page.locator('#features-summary')).toContainText('655 z 821 záznamů');
    await expect(page.locator('.feature-group-header.part-ZPSUDM')).toHaveCount(0);
    // Opětovný klik část z výběru odebere.
    await page.locator('.features-filter-btn[data-filter="DIUDM"]').click();
    await expect(page.locator('#features-summary')).toContainText('642 z 821 záznamů');

    await page.locator('.features-filter-btn[data-filter="all"]').click();
    await expect(page.locator('#features-summary')).toHaveText('30 typů, 821 záznamů');
  });

  test('filtr obsahových částí je i v režimu JVF (i s jedinou částí)', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    await expect(page.locator('.features-filter-btn')).toHaveText(['Vše', 'ZPS']);
  });

  test('znaky bodů se při přiblížení nezvětšují nad 20 px (2D i 3D)', async ({ page }) => {
    test.setTimeout(120_000);
    await loadSample(page, 'ukazka_ZPS.xml');
    // Velikosti SVG ikon bodů na obrazovce při dané resolution: [px, scale, nativní max].
    const iconSizes = (res: number): Promise<{ px: number; scale: number; native: number }[]> =>
      page.evaluate((res) => {
        const d = (window as unknown as { __jvfDebug: {
          olMap: import('ol/Map').default;
          getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }>;
        } }).__jvfDebug;
        d.olMap.getView().setResolution(res);
        const out: { px: number; scale: number; native: number }[] = [];
        for (const { olLayer } of d.getJvfLayers()) {
          const fn = olLayer.getStyleFunction()!;
          for (const f of olLayer.getSource()!.getFeatures()) {
            const st = fn(f, res);
            for (const one of Array.isArray(st) ? st : st ? [st] : []) {
              const img = one.getImage();
              if (!img || !('getSrc' in img)) continue; // jen SVG ikony (ne tečky)
              const size = img.getSize();
              if (!size) { img.load(); continue; } // mimo výřez se obrázek načte až teď
              const scale = img.getScale() as number;
              const native = Math.max(size[0]!, size[1]!);
              out.push({ px: scale * native, scale, native });
            }
          }
        }
        return out;
      }, res);

    // Velké přiblížení: žádná ikona nad 20 px.
    await expect.poll(async () => (await iconSizes(0.01)).length, { timeout: 20_000 }).toBeGreaterThan(0);
    const near = await iconSizes(0.01);
    expect(Math.max(...near.map((i) => i.px))).toBeLessThanOrEqual(20.001);
    // Oddálení: ikony pod stropem mají skutečnou velikost 1:500 (scale = 0,005 / res).
    const far = await iconSizes(1);
    expect(far.length).toBeGreaterThan(0);
    for (const i of far.filter((x) => 0.005 * x.native < 20)) expect(i.scale).toBeCloseTo(0.005, 6);

    // 3D se SVG značkami: přiblížit kameru, největší viditelná značka ≤ 20 px.
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await page.locator('#toggle-svg-symbols').check({ force: true });
    type Stats = { sprites: number; spritesLoaded: number; spritesVisible: number; maxSpritePx: number } | null;
    const stats = () => page.evaluate(() =>
      (window as unknown as { __jvfDebug: { scene3dStats: () => Stats } }).__jvfDebug.scene3dStats());
    await expect.poll(async () => { const st = await stats(); return !!st && st.sprites > 0 && st.spritesLoaded === st.sprites; }).toBe(true);
    for (let i = 0; i < 12 && ((await stats())?.spritesVisible ?? 0) === 0; i++) {
      await page.locator('[data-nav="zoom-in"]').click();
    }
    for (let i = 0; i < 6; i++) await page.locator('[data-nav="zoom-in"]').click();
    await page.waitForTimeout(500);
    const st = (await stats())!;
    expect(st.spritesVisible).toBeGreaterThan(0);
    expect(st.maxSpritePx).toBeLessThanOrEqual(20.5);
  });

  test('filtr podle atributu: stavba PS/SO u ŽXML filtruje tabulku, 2D, 3D i export', async ({ page }) => {
    test.setTimeout(180_000);
    // Hodnoty atributu u prvků, které 2D mapa kreslí.
    const drawnValues = (attr: string): Promise<string[]> => page.evaluate((attr) => {
      const d = (window as unknown as { __jvfDebug: {
        olMap: import('ol/Map').default;
        getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }>;
      } }).__jvfDebug;
      const res = d.olMap.getView().getResolution() ?? 1;
      const out: string[] = [];
      for (const { olLayer } of d.getJvfLayers()) {
        if (!olLayer.getVisible()) continue;
        const fn = olLayer.getStyleFunction()!;
        for (const f of olLayer.getSource()!.getFeatures()) {
          const style = fn(f, res);
          if (Array.isArray(style) ? style.length > 0 : !!style) {
            const attrs = (f.get('jvfTags') as { attrs?: Record<string, unknown> } | undefined)?.attrs;
            out.push(String(attrs?.[attr] ?? ''));
          }
        }
      }
      return out;
    }, attr);

    await switchMode(page, 'zxml');
    await page.locator('#btn-upload-menu').click();
    await page.locator('.upload-menu-item[data-sample="zxml_ukazkova_data.xml"]').click();
    await expect(page.locator('.project-item .project-name')).toHaveAttribute('title', /ŽXML 1\.4\.2\.1/, { timeout: 60_000 });
    await expect(page.locator('#loading-overlay')).toBeHidden();
    await page.locator('#btn-features').click();
    const summary = page.locator('#features-summary');
    await expect(summary).toHaveText('98 typů, 9915 záznamů');

    // Předvolba stavby je první atribut ve výběru.
    const select = page.locator('#features-attr-filter .attr-filter-select');
    await select.focus();
    await expect(select.locator('option').nth(1)).toHaveText(/^Stavba \(PS\/SO\) · CisStaOb/);
    await select.selectOption('CisStaOb');
    const row = page.locator('.attr-filter-row', { hasText: 'PS 02-01-71 — ŽST HÝSKOV, ETCS' });
    await expect(row.locator('.attr-filter-value-count')).toHaveText('85');

    // „jen tato“ → jen PS 02-01-71 v tabulce i v mapě.
    await row.hover();
    await row.locator('.attr-filter-only').click();
    await expect(page.locator('.attr-filter-chip')).toContainText('CisStaOb: PS 02-01-71 — ŽST HÝSKOV, ETCS');
    // Odznak aktivního filtru na tlačítku „Přehled prvků“.
    await expect(page.locator('#features-filter-badge')).toBeVisible();
    await expect(summary).toContainText('85 z 9915 záznamů');
    const drawn = await drawnValues('CisStaOb');
    expect(drawn.length).toBeGreaterThan(0);
    expect(new Set(drawn)).toEqual(new Set(['PS 02-01-71']));

    // Přidat SO01 → dvě hodnoty.
    await page.locator('.attr-filter-row', { hasText: /^SO01 — / }).locator('input[type=checkbox]').check();
    await expect(summary).toContainText('161 z 9915 záznamů');
    expect(new Set(await drawnValues('CisStaOb'))).toEqual(new Set(['PS 02-01-71', 'SO01']));

    // 3D: viditelné jen vybrané záznamy.
    await page.locator('#btn-3d').click();
    await expect.poll(() => page.evaluate(() =>
      (window as unknown as { __jvfDebug: { visibleRecords3d: (a: string) => string[] | null } }).__jvfDebug
        .visibleRecords3d('CisStaOb')?.length ?? 0), { timeout: 60_000 }).toBeGreaterThan(0);
    const vis3d = await page.evaluate(() =>
      (window as unknown as { __jvfDebug: { visibleRecords3d: (a: string) => string[] | null } }).__jvfDebug
        .visibleRecords3d('CisStaOb'));
    expect(new Set(vis3d)).toEqual(new Set(['PS 02-01-71', 'SO01']));

    // Export do CAD: volba „jen podle filtru“ s počtem záznamů → soubor *_filtr.dxf.
    await page.locator('#btn-export-cad').click();
    await expect(page.locator('label', { has: page.locator('#cad-filtered') })).toContainText('(161 záznamů)');
    await page.locator('#cad-filtered').check();
    const downloadPromise = page.waitForEvent('download');
    await page.locator('#confirm-modal-footer button', { hasText: 'Exportovat' }).click();
    expect((await downloadPromise).suggestedFilename()).toMatch(/_filtr\.dxf$/);

    // Čip filtr zruší.
    await page.locator('.attr-filter-chip').click();
    await expect(summary).toHaveText('98 typů, 9915 záznamů');
    await expect(page.locator('.attr-filter-chip')).toHaveCount(0);
    await expect(page.locator('#features-filter-badge')).toBeHidden();
  });

  test('filtr podle atributu funguje i u JVF (bez předvolby stavby)', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.locator('#btn-features').click();
    const select = page.locator('#features-attr-filter .attr-filter-select');
    await select.focus();
    await expect.poll(() => select.locator('option').count()).toBeGreaterThan(1);
    await expect(select.locator('option', { hasText: 'Stavba (PS/SO)' })).toHaveCount(0);
    await select.selectOption({ index: 1 });
    const first = page.locator('.attr-filter-row').first();
    await first.hover();
    await first.locator('.attr-filter-only').click();
    await expect(page.locator('.attr-filter-chip')).toBeVisible();
    await expect(page.locator('#features-summary')).toContainText(' z ');
  });

  test('filtr úrovní umístění je vidět i s jedinou úrovní a filtruje tabulku i mapu', async ({ page }) => {
    // Ukázka ZPS: vše na úrovni 0 → řádek úrovní je vidět s jediným čipem.
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-level-filter .level-chip')).toHaveText(['0']);

    // Ukázka KI: úrovně 0 a -1 (podzemí).
    await page.goto('./');
    await loadSample(page, 'ukazka_KI.xml');
    await page.locator('#btn-features').click();
    const chips = page.locator('#features-level-filter .level-chip');
    // Popisek čipu s typografickým minus (U+2212), klíč úrovně zůstává `-1`.
    await expect(chips).toHaveText(['−1', '0']);
    const all = await drawnBy(page, 'tags.level');
    expect(all['-1']).toBeGreaterThan(0);
    expect(all['0']).toBeGreaterThan(0);
    const rowsAll = await page.locator('.feature-row').count();

    // Skrýt úroveň -1 → zmizí z mapy i z tabulky.
    await chips.filter({ hasText: '−1' }).click();
    await expect(chips.filter({ hasText: '−1' })).not.toHaveClass(/active/);
    const filtered = await drawnBy(page, 'tags.level');
    expect(filtered['-1']).toBeUndefined();
    expect(filtered['0']).toBe(all['0']);
    expect(await page.locator('.feature-row').count()).toBeLessThan(rowsAll);

    await chips.filter({ hasText: '−1' }).click();
    expect(await drawnBy(page, 'tags.level')).toEqual(all);
  });

  test('filtr se propíše do 2D i 3D i bez otevření Přehledu prvků', async ({ page }) => {
    // Ukázka KI: úrovně 0 a -1 (podzemí). Panel Přehled prvků zůstane zavřený.
    await loadSample(page, 'ukazka_KI.xml');
    await expect(page.locator('#features-panel')).toBeHidden();
    const setLevel = (key: string, visible: boolean) => page.evaluate(([k, v]) =>
      (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug.setLevelVisible(k as string, v as boolean), [key, visible]);
    const levels3d = () => page.evaluate(() =>
      (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug.visibleRecordTags3d('level'));
    const all = await drawnBy(page, 'tags.level');
    expect(all['-1']).toBeGreaterThan(0);
    expect(all['0']).toBeGreaterThan(0);

    // 2D: skrýt úroveň -1 → zmizí z mapy; odznak filtru na tlačítku panelu.
    await setLevel('-1', false);
    const filtered = await drawnBy(page, 'tags.level');
    expect(filtered['-1']).toBeUndefined();
    expect(filtered['0']).toBe(all['0']);
    await expect(page.locator('#features-filter-badge')).toBeVisible();
    await expect(page.locator('#features-panel')).toBeHidden();

    // 3D: scéna postavená s filtrem; změna filtru ve 3D se promítne hned.
    await page.locator('#btn-3d').click();
    await expect.poll(async () => ((await levels3d()) ?? []).length).toBeGreaterThan(0);
    expect(new Set(await levels3d())).toEqual(new Set(['0']));
    await setLevel('-1', true);
    await expect.poll(async () => new Set(await levels3d())).toEqual(new Set(['-1', '0']));
    await setLevel('0', false);
    await expect.poll(async () => new Set(await levels3d())).toEqual(new Set(['-1']));

    // Zpět do 2D: mapa odpovídá filtru.
    await page.locator('#btn-view-2d').click();
    await expect(page.locator('#map-container')).toBeVisible();
    const back = await drawnBy(page, 'tags.level');
    expect(back['0']).toBeUndefined();
    expect(back['-1']).toBe(all['-1']);
  });

  test('oko u kategorie a panel vrstev sdílejí viditelnost (tabulka ↔ panel ↔ mapa)', async ({ page }) => {
    await loadSample(page, 'ukazka_DI.xml');
    await page.locator('#btn-features').click();
    const header = page.locator('.feature-group-header').first();
    await expect(header).toBeVisible();
    // Hlavička kategorie ve stylu položky legendy (náhled symbolu + název + meta).
    await expect(header.locator('.legend-swatch')).toHaveCount(1);
    await expect(header.locator('.legend-name')).not.toBeEmpty();
    const key = (await header.getAttribute('data-layer-key'))!;
    const element = (await header.getAttribute('data-element'))!;
    const panelItem = page.locator(`.layer-item[data-layer-key="${key}"]`);
    const drawn = async () => (await drawnBy(page, 'jvfElementName'))[element] ?? 0;
    expect(await drawn()).toBeGreaterThan(0);

    // Oko v tabulce → skryje kategorii v tabulce, v panelu vrstev i v mapě.
    await header.locator('.group-visibility-btn').click();
    await expect(page.locator(`.feature-group-header[data-layer-key="${key}"]`)).toHaveClass(/layer-hidden/);
    await expect(page.locator(`.feature-group-header[data-layer-key="${key}"] .group-visibility-btn`)).toHaveText('visibility_off');
    await expect(panelItem).toHaveClass(/inactive/);
    expect(await drawn()).toBe(0);

    // Panel vrstev → zpět viditelná i v tabulce.
    await panelItem.click();
    await expect(panelItem).toHaveClass(/active/);
    await expect(page.locator(`.feature-group-header[data-layer-key="${key}"]`)).not.toHaveClass(/layer-hidden/);
    expect(await drawn()).toBeGreaterThan(0);

    // Panel vrstev → skrytí se promítne do tabulky.
    await panelItem.click();
    await expect(page.locator(`.feature-group-header[data-layer-key="${key}"] .group-visibility-btn`)).toHaveText('visibility_off');
  });

  test('filtr obsahové části v tabulce ztlumí odfiltrované části v panelu vrstev', async ({ page }) => {
    await page.goto('/udm');
    await page.setInputFiles('#file-input', fixturePath('UDM_ukazka-1.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled({ timeout: 30_000 });
    await page.locator('#btn-features').click();
    await page.locator('.features-filter-btn[data-filter="TI"]').click();
    await expect(page.locator('.layer-group[data-part="ZPS"]')).toHaveClass(/filtered-out/);
    await expect(page.locator('.layer-group[data-part="TI"]')).not.toHaveClass(/filtered-out/);
    await page.locator('.features-filter-btn[data-filter="all"]').click();
    await expect(page.locator('.layer-group.filtered-out')).toHaveCount(0);
  });

  test('filtr obsahové části filtruje i mapu', async ({ page }) => {
    await page.goto('/udm');
    await page.setInputFiles('#file-input', fixturePath('UDM_ukazka-1.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled({ timeout: 30_000 });
    await page.locator('#btn-features').click();

    const drawnByPart = () => drawnBy(page, 'tags.part');
    const all = await drawnByPart();
    expect(all['ZPS']).toBeGreaterThan(0);
    expect(all['DIUDM']).toBeGreaterThan(0);

    await page.locator('.features-filter-btn[data-filter="DIUDM"]').click();
    await expect(page.locator('.features-filter-btn.active')).toHaveText('DIUDM');
    const filtered = await drawnByPart();
    expect(Object.keys(filtered)).toEqual(['DIUDM']);
    expect(filtered['DIUDM']).toBe(all['DIUDM']);

    await page.locator('.features-filter-btn[data-filter="all"]').click();
    expect(await drawnByPart()).toEqual(all);
  });

  test('klik v mapě vybere správný řádek i u prvků bez ID a s duplicitním ID', async ({ page }) => {
    // 4 budovy vedle sebe: <ID/>, <ID></ID>, 2× stejné ID „DUP-0001".
    await page.setInputFiles('#file-input', fixturePath('test_klik_bez_id.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-features').click();
    const rows = page.locator('.feature-row');
    await expect(rows).toHaveCount(4);

    // Každý řádek má neprázdný a jedinečný klíč; interní UUID se nezobrazuje.
    const ids = await rows.evaluateAll((els) => els.map((e) => (e as HTMLElement).dataset['id'] ?? ''));
    expect(ids.every((id) => id.length > 0)).toBe(true);
    expect(new Set(ids).size).toBe(4);
    await expect(rows.nth(0)).toContainText('bez ID');
    await expect(rows.nth(0)).not.toContainText('uuid');
    await expect(rows.nth(2)).toContainText('DUP-0001');

    const box = (await page.locator('#map-container').boundingBox())!;
    for (let n = 0; n < 4; n++) {
      // Vystředit mapu na n-tou budovu a kliknout doprostřed. Pevné měřítko
      // (0,5 m/px) a zastavená animace úvodního přiblížení: budovy mají 20 m
      // s 20m mezerami — při hrubém měřítku (> 7,5 m/px) by tolerance zásahu
      // 4 px sáhla i na sousední budovu a klik by otevřel kartu „Prvky v tomto
      // místě" místo přímého výběru.
      await page.evaluate((n) => {
        const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
        const view = d.olMap.getView();
        view.cancelAnimations();
        view.setResolution(0.5);
        view.setCenter([-520790 + n * 40, -1164190]);
        d.olMap.renderSync();
      }, n);
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await expect(page.locator(`.feature-row.active[data-id="${ids[n]}"]`)).toHaveCount(1);
      await page.waitForTimeout(350); // oddělit kliky (OL by je spojil v dvojklik)
    }
  });

  test('Přehled prvků: řádky mimo pohled mají zástupnou výšku jako vykreslený řádek', async ({ page }) => {
    // Řádky mimo viditelnou část se nerozvrhují (`content-visibility: auto`);
    // jiná zástupná výška by posunula posuvník i odrolování na vybraný řádek.
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-list .feature-row').first()).toBeVisible();
    const heights = await page.evaluate(() => {
      const list = document.getElementById('features-list')!;
      const rows = list.querySelectorAll('.feature-row').length;
      const lazy = list.scrollHeight;
      const style = document.createElement('style');
      style.textContent = '.feature-row { content-visibility: visible !important; }';
      document.head.append(style);
      const full = list.scrollHeight;
      style.remove();
      return { rows, lazy, full };
    });
    expect(heights.rows).toBeGreaterThan(100);
    expect(heights.lazy).toBe(heights.full);
  });

  test('klik v mapě nascrolluje řádek v Přehledu prvků do 0,3 s', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    // Poslední prvek souboru → jeho řádek je daleko dole v seznamu.
    const target = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: {
        olMap: import('ol/Map').default;
        getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }>;
      } }).__jvfDebug;
      const feats = d.getJvfLayers().flatMap((l) => l.olLayer.getSource()!.getFeatures());
      // Linie (ne bod — SVG symbol nemusí být ještě načtený pro hit detection).
      const lines = feats.filter((x) => x.getGeometry()?.getType() === 'LineString');
      const f = lines[lines.length - 1]!;
      const g = f.getGeometry() as import('ol/geom/LineString').default;
      d.olMap.getView().setCenter(g.getCoordinateAt(0.5));
      d.olMap.getView().setZoom(22);
      d.olMap.renderSync();
      // Co OL vybere uprostřed mapy (stejná logika jako handler kliku).
      const size = d.olMap.getSize()!;
      let picked = { el: '', id: '' };
      d.olMap.forEachFeatureAtPixel([size[0]! / 2, size[1]! / 2], (x) => {
        const el = x.get('jvfElementName');
        const id = x.get('jvfObjectId');
        if (typeof el === 'string' && typeof id === 'string' && id) {
          picked = { el, id };
          return true;
        }
        return false;
      }, { hitTolerance: 4 });
      return picked;
    });
    expect(target.id).not.toBe('');
    // Měření ve stránce po snímcích: od označení řádku do konce scrollu.
    const measured = page.evaluate(({ el, id }) => new Promise<{ ms: number; visible: boolean }>((done) => {
      const list = document.getElementById('features-list')!;
      const sel = `.feature-row.active[data-element="${CSS.escape(el)}"][data-id="${CSS.escape(id)}"]`;
      let t0 = 0;
      let tLastMove = 0;
      let last = -1;
      let still = 0;
      const tick = (now: number): void => {
        const row = list.querySelector<HTMLElement>(sel);
        if (row && t0 === 0) {
          t0 = now;
          tLastMove = now;
          last = list.scrollTop;
        } else if (t0 > 0) {
          if (list.scrollTop !== last) {
            tLastMove = now;
            still = 0;
          } else {
            still += 1;
          }
          last = list.scrollTop;
          if (still >= 5) {
            const r = row!.getBoundingClientRect();
            const c = list.getBoundingClientRect();
            done({ ms: tLastMove - t0, visible: r.top >= c.top && r.bottom <= c.bottom });
            return;
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    }), target);
    const box = (await page.locator('#map-container').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    const { ms, visible } = await measured;
    expect(visible).toBe(true);
    // Animace je omezená na 300 ms (util/scroll.ts); rezerva na zpožděné
    // snímky headless prohlížeče při souběžném běhu testů.
    expect(ms).toBeLessThan(420);
  });

  test('panel prvku překládá číselníkové atributy (kód — text)', async ({ page }) => {
    // Minimální fixture s osou PK (KategoriePozemniKomunikace=2). Detail prvku
    // v sekci „Atributy objektu" doplní za kód český popisek z číselníku.
    await page.setInputFiles('#file-input', fixturePath('test_ciselnik.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();

    // Malý soubor → skupina auto-rozbalená; klik na prvek rozbalí detail.
    await page.locator('.feature-row').first().click();
    const detail = page.locator('.feature-detail').first();
    await expect(detail).toContainText('2 — dálnice II. třídy');
    // Detail uvádí projekt (soubor), do kterého záznam patří.
    await expect(detail.locator('.feature-detail-project')).toHaveText('Projekt: test_ciselnik.xml');
  });

  test('protokol chyb (ServisJVFDTM) se zobrazí jako report modal', async ({ page }) => {
    // Soubor s protokolem chyb není mapová data → otevře se modal s reportem
    // (sekce DTI/ZPS, seznam kontrol a chyb), ne mapová vrstva.
    await page.setInputFiles('#file-input', fixturePath('test_protokol_chyb.xml'));

    const modal = page.locator('#error-protocol-modal');
    await expect(modal).toBeVisible();
    await expect(modal).toContainText('Protokol chyb');
    await expect(modal.locator('#error-protocol-modal-body')).toContainText('DTI');
    await expect(modal.locator('#error-protocol-modal-body')).toContainText('ZPS');
    // Konkrétní chyba z ukázky
    await expect(modal.locator('#error-protocol-modal-body')).toContainText('Volné konce linie');

    // Data se nenačetla jako mapová vrstva (žádný projekt).
    await expect(page.locator('#btn-validate')).toBeDisabled();
  });

  test('legenda po načtení 1.5.0.1 obsahuje sekci PSPI', async ({ page }) => {
    // Načtení 1.5.0.1 přepne aktivní verzi → legenda ukáže katalog 1.5.0.1
    // včetně sekce PSPI (plánované stavby infrastruktury).
    await page.setInputFiles('#file-input', fixturePath('test_verze_1.5.0.1.xml'));
    await expect(page.locator('#btn-validate')).toBeEnabled();

    await page.locator('#btn-legend').click();
    await expect(page.locator('#legend-modal')).toBeVisible();
    await expect(page.locator('.legend-cast-name', { hasText: 'PSPI' })).toBeVisible();
    await expect(page.locator('.legend-cast-name', { hasText: 'PSPI' }).locator('.part-title'))
      .toHaveText('Plánované stavební práce infrastruktury');

    await page.locator('#legend-modal-close').click();
  });

  test('přepínač světlého/tmavého režimu mění data-theme', async ({ page }) => {
    const btn = page.locator('#btn-theme');
    const before = await btn.getAttribute('data-theme');
    await btn.click();
    await expect.poll(async () => btn.getAttribute('data-theme')).not.toBe(before);
  });

  test('měření: klikáním vzdálenost, od 3 bodů plocha, Backspace vrátí bod, Esc zavře', async ({ page }) => {
    const btn = page.locator('#btn-measure');
    const card = page.locator('#measure-card');
    await expect(btn).toBeVisible();
    await expect(card).toBeHidden();
    await btn.click();
    await expect(btn).toHaveAttribute('aria-pressed', 'true');
    await expect(card).toBeVisible();
    await expect(card.locator('[data-measure="area"]')).toHaveText('od 3 bodů');
    // Bez bodů nejsou Zpět ani Nové měření aktivní.
    await expect(card.locator('[data-measure-action="undo"]')).toBeDisabled();
    await expect(card.locator('[data-measure-action="restart"]')).toBeDisabled();

    const box = (await page.locator('#map-container').boundingBox())!;
    const px = [
      [box.width * 0.4, box.height * 0.4],
      [box.width * 0.6, box.height * 0.4],
      [box.width * 0.6, box.height * 0.65],
      [box.width * 0.42, box.height * 0.6],
    ] as const;
    // Očekávané hodnoty ze stejných funkcí (modul načtený z dev serveru).
    const expected = (n: number) => page.evaluate(async ({ px, n }) => {
      const m: MeasureMath = await import('/src/map/measureMath.ts' as string);
      const d =(window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      const coords = px.slice(0, n).map((p) => d.olMap.getCoordinateFromPixel([p[0], p[1]])!);
      return {
        length: m.formatLength(m.polylineLength(coords)),
        area: n >= 3 ? m.formatArea(m.polygonArea(coords)) : 'od 3 bodů',
      };
    }, { px: px.map((p) => [p[0], p[1]]), n });
    const click = async (i: number) => {
      await page.mouse.click(box.x + px[i]![0], box.y + px[i]![1]);
      await page.waitForTimeout(350);
    };

    await click(0);
    await expect(card.locator('[data-measure-action="undo"]')).toBeEnabled();
    await expect(card.locator('[data-measure-action="restart"]')).toBeEnabled();
    await click(1);
    let e = await expected(2);
    await expect(card.locator('[data-measure="length"]')).toHaveText(e.length);
    await expect(card.locator('[data-measure="area"]')).toHaveText('od 3 bodů');
    await expect(card.locator('[data-measure="points"]')).toHaveText('2');

    await click(2);
    e = await expected(3);
    await expect(card.locator('[data-measure="length"]')).toHaveText(e.length);
    await expect(card.locator('[data-measure="area"]')).toHaveText(e.area);

    // Dvojklik přidá 4. bod a měření ukončí.
    await page.mouse.dblclick(box.x + px[3]![0], box.y + px[3]![1]);
    e = await expected(4);
    await expect(card.locator('[data-measure="points"]')).toHaveText('4');
    await expect(card.locator('[data-measure="length"]')).toHaveText(e.length);
    await expect(card.locator('[data-measure="area"]')).toHaveText(e.area);

    await page.keyboard.press('Backspace');
    await expect(card.locator('[data-measure="points"]')).toHaveText('3');
    e = await expected(3);
    await expect(card.locator('[data-measure="area"]')).toHaveText(e.area);

    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
  });

  test('měření: klik na první bod uzavře polygon (přichycení k bodům měření)', async ({ page }) => {
    await page.locator('#btn-measure').click();
    const card = page.locator('#measure-card');
    const box = (await page.locator('#map-container').boundingBox())!;
    const px = [[0.4, 0.4], [0.6, 0.4], [0.55, 0.65]] as const;
    for (const [x, y] of px) {
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      await page.waitForTimeout(350);
    }
    // Kurzor 4 px vedle prvního bodu → přichycení k bodu měření.
    const fx = box.x + box.width * px[0][0] + 4;
    const fy = box.y + box.height * px[0][1] - 3;
    await page.mouse.move(fx, fy, { steps: 4 });
    await expect(card.locator('[data-measure="snap"]')).toHaveText('vrchol');
    await expect(card.locator('[data-measure="snap-target"]')).toHaveText('první bod (uzavřít)');
    await page.mouse.click(fx, fy);
    await expect(card.locator('[data-measure="points"]')).toHaveText('3 (uzavřeno)');

    const r = await page.evaluate(async () => {
      const m: MeasureMath = await import('/src/map/measureMath.ts' as string);
      const pts = (window as unknown as { __jvfDebug: { measurePoints: () => number[][] } }).__jvfDebug.measurePoints();
      return {
        n: pts.length,
        closed: m.isClosedRing(pts),
        length: m.formatLength(m.polylineLength(pts)),
        area: m.formatArea(m.polygonArea(m.openRing(pts))),
      };
    });
    expect(r.n).toBe(4);
    expect(r.closed).toBe(true);
    // Délka je obvod včetně uzavírací hrany, plocha z uzavřeného polygonu.
    await expect(card.locator('[data-measure="length"]')).toHaveText(r.length);
    await expect(card.locator('[data-measure="area"]')).toHaveText(r.area);

    await card.locator('[data-measure-action="restart"]').click();
    await expect(card.locator('[data-measure="points"]')).toHaveText('0');
    await expect(card.locator('[data-measure-action="undo"]')).toBeDisabled();
  });

  test('měření: body se přichytí k vrcholu i hraně prvku JVF, ne ke skryté vrstvě', async ({ page }) => {
    // Budova 200×200 m, roh [-520800, -1164200], spodní hrana y = -1164200.
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.waitForTimeout(700);
    type Dbg = { olMap: import('ol/Map').default; measurePoints: () => number[][] };
    const centerOn = (c: [number, number]) => page.evaluate((c) => {
      const d = (window as unknown as { __jvfDebug: Dbg }).__jvfDebug;
      d.olMap.getView().setCenter(c);
      d.olMap.getView().setResolution(0.5); // 0,5 m/px
      d.olMap.renderSync();
    }, c);
    const points = () => page.evaluate(() =>
      (window as unknown as { __jvfDebug: Dbg }).__jvfDebug.measurePoints());
    const box = (await page.locator('#map-container').boundingBox())!;
    const cx = box.x + box.width / 2;
    const cy = box.y + box.height / 2;
    const snapEl = page.locator('#measure-card [data-measure="snap"]');

    await page.locator('#btn-measure').click();

    // Vrchol: kurzor 4 px vedle rohu → bod přesně v rohu.
    await centerOn([-520800, -1164200]);
    await page.mouse.move(cx + 4, cy - 3, { steps: 3 });
    await expect(snapEl).toHaveText('vrchol');
    await expect(page.locator('#measure-card [data-measure="snap-target"]')).toHaveText('budova');
    await expect(page.locator('#measure-card [data-measure="snap-target"]')).toHaveAttribute('title', 'budova (BudovaPlocha)');
    await page.mouse.click(cx + 4, cy - 3);
    await page.waitForTimeout(350);
    expect((await points())[0]).toEqual([-520800, -1164200]);

    // Hrana: kurzor 3 px nad středem spodní hrany → y přesně na hraně.
    await centerOn([-520700, -1164200]);
    await page.mouse.move(cx + 2, cy - 3, { steps: 3 });
    await expect(snapEl).toHaveText('hrana');
    await expect(page.locator('#measure-card [data-measure="snap-target"]')).toHaveText('budova');
    await page.mouse.click(cx + 2, cy - 3);
    await page.waitForTimeout(350);
    const p2 = (await points())[1]!;
    expect(p2[1]).toBeCloseTo(-1164200, 6);
    expect(Math.abs(p2[0]! - -520699)).toBeLessThan(0.5);

    // Skrytá vrstva (panel vrstev) → žádné přichycení.
    await page.keyboard.press('Escape');
    await page.locator('.layer-item').first().click();
    await page.locator('#btn-measure').click();
    await centerOn([-520800, -1164200]);
    await page.mouse.move(cx + 4, cy - 3, { steps: 3 });
    await page.mouse.click(cx + 4, cy - 3);
    await page.waitForTimeout(350);
    await expect(snapEl).toHaveText('—');
    expect((await points())[0]).not.toEqual([-520800, -1164200]);
  });

  test('měření ve 3D: body z paprsku, přichycení k vrcholu, šikmá a vodorovná vzdálenost, převýšení, plocha', async ({ page }) => {
    // Budova 200×200 m (2D souřadnice → ve 3D ve výšce 0).
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await page.waitForTimeout(1500);

    type Dbg = {
      measurePoints: () => number[][];
      project3d: (x: number, y: number, z: number) => { x: number; y: number } | null;
    };
    const dbg = <T,>(fn: (d: Dbg, arg: number[]) => T, arg: number[] = []) =>
      page.evaluate(([src, a]) => {
        const d = (window as unknown as { __jvfDebug: Dbg }).__jvfDebug;
        return (new Function('d', 'a', `return (${src})(d, a);`))(d, a) as T;
      }, [fn.toString(), arg] as const);
    const card = page.locator('#measure-card');

    await page.locator('#btn-measure').click();
    await expect(card).toBeVisible();
    await expect(card).toHaveClass(/measure-card--3d/);
    await expect(card.locator('[data-measure-label="length"]')).toHaveText('Vzdálenost 3D');
    await expect(card.locator('[data-measure="dz"]')).toBeVisible();

    // Přichycení k rohu budovy: kurzor 4 px vedle promítnutého rohu.
    const corner = (await dbg((d) => d.project3d(-520800, -1164200, 0)))!;
    await page.mouse.move(corner.x + 4, corner.y - 3, { steps: 4 });
    await expect(card.locator('[data-measure="snap"]')).toHaveText('vrchol');
    await expect(card.locator('[data-measure="snap-target"]')).toHaveText('budova');
    await page.mouse.click(corner.x + 4, corner.y - 3);
    await page.waitForTimeout(300);
    const p1 = (await dbg((d) => d.measurePoints()))[0]!;
    expect(p1[0]).toBeCloseTo(-520800, 2);
    expect(p1[1]).toBeCloseTo(-1164200, 2);
    expect(p1[2]).toBeCloseTo(0, 2);

    // Další dva body uvnitř budovy (povrch plochy).
    const mid = (await dbg((d) => d.project3d(-520700, -1164100, 0)))!;
    await page.mouse.click(mid.x, mid.y);
    await page.waitForTimeout(300);
    const q = (await dbg((d) => d.project3d(-520650, -1164150, 0)))!;
    await page.mouse.click(q.x, q.y);
    await page.waitForTimeout(300);
    await expect(card.locator('[data-measure="points"]')).toHaveText('3');

    // Klik na první bod (roh) uzavře polygon a měření ukončí.
    await page.mouse.move(corner.x + 3, corner.y + 2, { steps: 4 });
    await expect(card.locator('[data-measure="snap"]')).toHaveText('vrchol');
    await expect(card.locator('[data-measure="snap-target"]')).toHaveText('první bod (uzavřít)');
    await page.mouse.click(corner.x + 3, corner.y + 2);
    await expect(card.locator('[data-measure="points"]')).toHaveText('3 (uzavřeno)');
    const closedPts = await dbg((d) => d.measurePoints());
    expect(closedPts).toHaveLength(4);
    expect(closedPts[3]).toEqual(closedPts[0]);

    // Hodnoty v kartě odpovídají bodům (stejné funkce z dev serveru).
    const exp = await page.evaluate(async () => {
      const m: MeasureMath = await import('/src/map/measureMath.ts' as string);
      const pts = (window as unknown as { __jvfDebug: Dbg }).__jvfDebug.measurePoints();
      return {
        len3d: m.formatLength(m.polylineLength3d(pts)),
        horiz: m.formatLength(m.polylineLength(pts)),
        dz: m.formatHeightDelta(m.heightDelta(pts)),
        area: m.formatArea(m.polygonArea(pts)),
      };
    });
    await page.locator('#btn-measure').hover(); // kurzor mimo scénu → bez živého bodu
    await expect(card.locator('[data-measure="length"]')).toHaveText(exp.len3d);
    await expect(card.locator('[data-measure="horizontal"]')).toHaveText(exp.horiz);
    await expect(card.locator('[data-measure="dz"]')).toHaveText(exp.dz);
    await expect(card.locator('[data-measure="area"]')).toHaveText(exp.area);
    await expect(page.locator('.measure-labels .measure-label--total')).toHaveText(exp.len3d);

    // Backspace polygon znovu otevře; přepnutí do 2D měření ukončí.
    await page.keyboard.press('Backspace');
    await expect(card.locator('[data-measure="points"]')).toHaveText('3');
    await page.locator('#btn-3d').click();
    await expect(card).toBeHidden();
    await expect(page.locator('#btn-measure')).toHaveAttribute('aria-pressed', 'false');
  });

  test('3D: klik je jen krátké stisknutí — tažení, posun ani dlouhé stisknutí nepřidají bod', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-3d').click();
    await page.waitForTimeout(1500);
    await page.locator('#btn-measure').click();
    const points = page.locator('#measure-card [data-measure="points"]');
    const c = (await page.locator('#three-canvas').boundingBox())!;
    const x = c.x + c.width * 0.5;
    const y = c.y + c.height * 0.5;

    // Dlouhé stisknutí (300 ms) na místě → není klik.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.waitForTimeout(300);
    await page.mouse.up();
    await page.waitForTimeout(200);
    await expect(points).toHaveText('0');

    // Otáčení (tažení levým) → není klik.
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 20, { steps: 5 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    await expect(points).toHaveText('0');

    // Posun (Shift + tažení) tam a zpět na původní místo → není klik.
    await page.mouse.move(x, y);
    await page.keyboard.down('Shift');
    await page.mouse.down();
    await page.mouse.move(x + 50, y, { steps: 4 });
    await page.mouse.move(x, y, { steps: 4 });
    await page.mouse.up();
    await page.keyboard.up('Shift');
    await page.waitForTimeout(200);
    await expect(points).toHaveText('0');

    // Krátký klik → bod.
    await page.mouse.click(x, y);
    await expect(points).toHaveText('1');
  });

  test('měření: klik do mapy nevybírá prvek', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.waitForTimeout(700);
    await page.locator('#btn-measure').click();
    const box = (await page.locator('#map-container').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await page.waitForTimeout(600);
    await expect(page.locator('#features-panel')).toBeHidden();
    await expect(page.locator('#measure-card [data-measure="points"]')).toHaveText('1');
  });

  test('DTM ČR: překryv se zapíná, výběr přepíná WMTS ↔ WMS a vrstvy jsou pod daty JVF', async ({ page }) => {
    // Služby ČÚZK stubované průhledným PNG — test nezávisí na síti.
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const reqs: string[] = [];
    await page.route('**/dmvs.cuzk.gov.cz/**', (route) => {
      reqs.push(decodeURIComponent(route.request().url()));
      void route.fulfill({ status: 200, contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': '*' } });
    });
    await loadSample(page, 'ukazka_ZPS.xml');
    type Dbg = { olMap: import('ol/Map').default; getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }> };
    const visibleDtm = () => page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: Dbg }).__jvfDebug;
      return d.olMap.getLayers().getArray()
        .filter((l) => String(l.get('name')).startsWith('dtm:') && l.getVisible())
        .map((l) => `${String(l.get('name')).slice(4)}|${l.get('overlayMode')}`);
    });

    await expect(page.locator('#dtm-body')).toBeHidden();
    expect(await visibleDtm()).toEqual([]);

    // Zapnout → všech 5 služeb; celé služby přes WMTS, přípojky (bez WMTS) přes WMS.
    await openDtmCard(page);
    await page.locator('#toggle-dtm').check();
    await expect(page.locator('#dtm-body')).toBeVisible();
    expect((await visibleDtm()).sort()).toEqual([
      'dtm_di_ver|wmts', 'dtm_pripojky|wms', 'dtm_ti_ver|wmts', 'dtm_zps_linie_body|wmts', 'dtm_zps_plochy_bar|wmts',
    ]);
    await expect.poll(() => reqs.some((u) => u.includes('/api/wmts/dtm_zps_linie_body/rest/dtm_zps_linie_body/default/grid_5514/'))).toBe(true);

    // Data JVF jsou nad DTM.
    const z = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: Dbg }).__jvfDebug;
      const dtm = d.olMap.getLayers().getArray().filter((l) => String(l.get('name')).startsWith('dtm:')).map((l) => l.getZIndex() ?? 0);
      return { jvf: d.getJvfLayers()[0]!.olLayer.getZIndex() ?? 0, dtmMax: Math.max(...dtm) };
    });
    expect(z.jvf).toBeGreaterThan(z.dtmMax);

    // Odškrtnutí podvrstvy → služba přes WMS s LAYERS bez ní, skupina „částečně".
    const group = page.locator('[data-overlay-service="dtm_zps_linie_body"]');
    await group.locator('.overlay-expand').click();
    await page.locator('[data-overlay-sub="dtm_zps_linie_body:teren_hrana"]').uncheck();
    await expect(page.locator('[data-overlay-count="dtm_zps_linie_body"]')).toHaveText('11/12');
    expect(await page.locator('[data-overlay-service-check="dtm_zps_linie_body"]').evaluate((el) => (el as HTMLInputElement).indeterminate)).toBe(true);
    expect(await visibleDtm()).toContain('dtm_zps_linie_body|wms');
    await expect.poll(() => reqs.some((u) => u.includes('/api/wms/dtm_zps_linie_body')
      && u.includes('LAYERS=bud,prisl_st') && !u.includes('teren_hrana') && u.includes('CRS=EPSG:5514'))).toBe(true);

    // Zrušit vše → nic; Vybrat vše → zpět; vypnutí → nic.
    await openDtmCard(page);
    await page.locator('#overlay-dtm [data-overlay-all="0"]').click();
    expect(await visibleDtm()).toEqual([]);
    await openDtmCard(page);
    await page.locator('#overlay-dtm [data-overlay-all="1"]').click();
    expect(await visibleDtm()).toHaveLength(5);
    await openDtmCard(page);
    await page.locator('#toggle-dtm').uncheck();
    expect(await visibleDtm()).toEqual([]);
    await expect(page.locator('#dtm-body')).toBeHidden();
  });

  test('katastr: překryv přes WMS, ve světlém motivu černé vrstvy, v tmavém bílé (inverzní)', async ({ page }) => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const reqs: string[] = [];
    await page.route('**/services.cuzk.gov.cz/wms/**', (route) => {
      reqs.push(decodeURIComponent(route.request().url()));
      void route.fulfill({ status: 200, contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': '*' } });
    });
    // Katastr se kreslí do 1 : 5 000 → přiblížit (ukázka ZPS je v Praze).
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      d.olMap.getView().setResolution(0.5);
    });
    const knVisible = () => page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      return d.olMap.getLayers().getArray()
        .filter((l) => l.get('name') === 'kn:kn' && l.getVisible())
        .map((l) => String(l.get('overlayMode')));
    });
    const lastLayers = () => {
      const u = [...reqs].reverse().find((x) => x.includes('REQUEST=GetMap'));
      return /LAYERS=([^&]*)/.exec(u ?? '')?.[1] ?? '';
    };

    await openKnCard(page);

    await page.locator('#toggle-kn').check();
    await expect(page.locator('#kn-body')).toBeVisible();
    await expect(page.locator('#btn-kn-menu')).toHaveClass(/is-on/);
    expect(await knVisible()).toEqual(['wms']);
    await expect.poll(lastLayers).toBe('hranice_parcel,parcelni_cisla,obrazy_parcel,dalsi_p_mapy,RST_KMD,RST_KN,omp');

    // Tmavý motiv → inverzní (bílé) varianty.
    await page.locator('#btn-theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(lastLayers).toBe('hranice_parcel_i,parcelni_cisla_i,obrazy_parcel_i,dalsi_p_mapy_i,RST_KMD_I,RST_KN_I,omp_i');

    // Odškrtnout parcelní čísla → vrstva zmizí z LAYERS (karta se klikem
    // na přepínač motivu zavřela).
    await openKnCard(page);
    await page.locator('[data-overlay-sub="kn:parcelni_cisla"]').uncheck();
    await expect.poll(lastLayers).toBe('hranice_parcel_i,obrazy_parcel_i,dalsi_p_mapy_i,RST_KMD_I,RST_KN_I,omp_i');

    // Katastr je nad DTM a pod daty JVF.
    const z = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      const by = (n: string) => d.olMap.getLayers().getArray().find((l) => String(l.get('name')).startsWith(n))!.getZIndex() ?? 0;
      return { kn: by('kn:'), dtm: by('dtm:') };
    });
    expect(z.kn).toBeGreaterThan(z.dtm);
    expect(z.kn).toBeLessThan(10);

    await openKnCard(page);

    await page.locator('#toggle-kn').uncheck();
    expect(await knVisible()).toEqual([]);
    await expect(page.locator('#btn-kn-menu')).not.toHaveClass(/is-on/);
  });

  test('katastr: tlačítko vlastníka parcely — dotaz GetFeatureInfo a odkaz do Nahlížení do KN', async ({ page }) => {
    // Odpověď GetFeatureInfo ČÚZK (zkrácená skutečná odpověď).
    const gfi = `<html><body><table class="infoTablegrid1"><tr><td><table class="infoTablegrid1">
      <tr><td colspan=2 class="tdnadpis">Result of query</td></tr>
      <tr><td>Katastrální území</td><td><a href="https://vdp.cuzk.cz/vdp/ruian/katastralniuzemi/727024">Staré Město [727024]</a></td></tr>
      <tr><td>Parcelní číslo</td><td>1152/7</td></tr>
      <tr><td>Výměra [m<sup>2</sup>]</td><td>114485</td></tr>
      <tr><td>Odkaz do VDP</td><td><a href="https://vdp.cuzk.cz/vdp/ruian/parcely/3498082101">Informace o parcele</a></td></tr>
      </table></td></tr></table></body></html>`;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const gfiReqs: string[] = [];
    await page.route('**/services.cuzk.gov.cz/wms/**', (route) => {
      const u = decodeURIComponent(route.request().url());
      if (u.includes('REQUEST=GetFeatureInfo')) {
        gfiReqs.push(u);
        void route.fulfill({ status: 200, contentType: 'text/html', body: gfi, headers: { 'access-control-allow-origin': '*' } });
      } else {
        void route.fulfill({ status: 200, contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': '*' } });
      }
    });
    // WFS INSPIRE: hranice parcely (polygon s jedním otvorem).
    const wfsReqs: string[] = [];
    const gml = `<?xml version="1.0" encoding="utf-8"?>
      <FeatureCollection xmlns="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:cp="http://inspire.ec.europa.eu/schemas/cp/4.0">
        <member><cp:CadastralParcel><cp:geometry>
          <gml:Polygon srsName="urn:ogc:def:crs:EPSG::5514" srsDimension="2">
            <gml:exterior><gml:LinearRing><gml:posList>-743427.15 -1043166.05 -743770.62 -1043200 -743700 -1043880.26 -743385.19 -1043800 -743427.15 -1043166.05</gml:posList></gml:LinearRing></gml:exterior>
            <gml:interior><gml:LinearRing><gml:posList>-743550 -1043500 -743560 -1043500 -743560 -1043510 -743550 -1043500</gml:posList></gml:LinearRing></gml:interior>
          </gml:Polygon>
        </cp:geometry></cp:CadastralParcel></member>
      </FeatureCollection>`;
    await page.route('**/services.cuzk.gov.cz/wfs/**', (route) => {
      wfsReqs.push(decodeURIComponent(route.request().url()));
      void route.fulfill({ status: 200, contentType: 'application/gml+xml', body: gml, headers: { 'access-control-allow-origin': '*' } });
    });
    await loadSample(page, 'ukazka_ZPS.xml');
    const btn = page.locator('#btn-parcel');
    await expect(btn).toBeHidden(); // bez katastru není
    await openKnCard(page);
    await page.locator('#toggle-kn').check();
    await expect(btn).toBeVisible();

    await btn.click();
    const card = page.locator('#parcel-card');
    await expect(card).toBeVisible();
    await expect(card).toContainText('Klikněte do mapy na parcelu');

    const box = (await page.locator('#map-container').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(card.locator('[data-parcel="ku"]')).toHaveText('Staré Město [727024]');
    await expect(card.locator('[data-parcel="number"]')).toHaveText('1152/7');
    await expect(card.locator('[data-parcel="area"]')).toHaveText('114 485 m²');

    // Dotaz v kliknutém bodě; odkaz do Nahlížení se stejnými souřadnicemi (m).
    const center = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      const size = d.olMap.getSize()!;
      return d.olMap.getCoordinateFromPixel([size[0]! / 2, size[1]! / 2])!;
    });
    const q = gfiReqs[gfiReqs.length - 1]!;
    expect(q).toContain('QUERY_LAYERS=polygony_parcel');
    expect(q).toContain('CRS=EPSG:5514');
    const bbox = /BBOX=([^&]+)/.exec(q)![1]!.split(',').map(Number);
    expect(Math.abs((bbox[0]! + bbox[2]!) / 2 - center[0]!)).toBeLessThan(1);
    expect(Math.abs((bbox[1]! + bbox[3]!) / 2 - center[1]!)).toBeLessThan(1);
    const owner = card.locator('[data-parcel="owner"]');
    await expect(owner).toHaveAttribute('target', '_blank');
    await expect(owner).toHaveAttribute('href',
      `https://nahlizenidokn.cuzk.gov.cz/MapaIdentifikace.aspx?l=KN&x=${Math.round(center[0]!)}&y=${Math.round(center[1]!)}`);

    // Hranice parcely z WFS (featureID CZ.{id} z odkazu do VDP) je v mapě.
    expect(wfsReqs.some((u) => u.includes('featureID=CZ.3498082101') && u.includes('EPSG::5514'))).toBe(true);
    const parcel = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      const layer = d.olMap.getLayers().getArray().find((l) => l.get('name') === 'parcel') as import('ol/layer/Vector').default;
      const poly = layer.getSource()!.getFeatures().map((f) => f.getGeometry()!).find((g) => g.getType() === 'Polygon') as import('ol/geom/Polygon').default | undefined;
      return poly ? { rings: poly.getLinearRingCount(), first: poly.getCoordinates()[0]![0] } : null;
    });
    expect(parcel).toEqual({ rings: 2, first: [-743427.15, -1043166.05] });
    const zoomBtn = card.locator('[data-parcel-action="zoom"]');
    await expect(zoomBtn).toBeVisible();
    await zoomBtn.click();
    await expect.poll(() => page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      const c = d.olMap.getView().getCenter()!;
      return c[0]! > -743800 && c[0]! < -743300 && c[1]! > -1043900 && c[1]! < -1043100;
    })).toBe(true);

    // Měření dotaz vypne; vypnutí katastru tlačítko skryje.
    await page.locator('#btn-measure').click();
    await expect(card).toBeHidden();
    await expect(btn).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#btn-measure').click();
    await openKnCard(page);
    await page.locator('#toggle-kn').uncheck();
    await expect(btn).toBeHidden();
  });

  test('3D: při přiblížení se stáhne podrobný výřez jen kolem pohledu', async ({ page }) => {
    test.setTimeout(90_000);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const getMaps: Array<{ span: number; width: number }> = [];
    await page.route('**/services.cuzk.gov.cz/wms/**', (route) => {
      const u = decodeURIComponent(route.request().url());
      if (u.includes('REQUEST=GetMap') && u.includes('BBOX=')) {
        const b = /BBOX=([^&]+)/.exec(u)![1]!.split(',').map(Number);
        getMaps.push({ span: Math.max(b[2]! - b[0]!, b[3]! - b[1]!), width: Number(/WIDTH=(\d+)/.exec(u)![1]) });
      }
      void route.fulfill({ status: 200, contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': '*' } });
    });
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await openKnCard(page);
    await page.locator('#toggle-kn').check();
    await page.locator('#btn-3d').click();
    // Celková textura terénu (celý výřez dat + okolí).
    await expect.poll(() => getMaps.length, { timeout: 60_000 }).toBeGreaterThan(0);
    const overall = Math.max(...getMaps.map((g) => g.span));
    await page.waitForTimeout(1500);
    const before = getMaps.length;
    expect(getMaps.every((g) => g.span >= overall * 0.9)).toBe(true); // zatím bez výřezu

    for (let i = 0; i < 8; i++) await page.locator('[data-nav="zoom-in"]').click();
    // Po zastavení kamery: menší výřez (okolí pohledu) ve vysokém rozlišení.
    await expect.poll(() => getMaps.slice(before).some((g) => g.span <= overall / 2 && g.width === 2048),
      { timeout: 15_000 }).toBe(true);
  });

  test('katastr ve 3D: klik na parcelu ukáže údaje a obrys parcely na terénu', async ({ page }) => {
    test.setTimeout(90_000);
    const gfi = `<html><body><table><tr><td><table>
      <tr><td>Katastrální území</td><td><a href="https://vdp.cuzk.cz/vdp/ruian/katastralniuzemi/635561">Zlín [635561]</a></td></tr>
      <tr><td>Parcelní číslo</td><td>2801/59</td></tr>
      <tr><td>Výměra [m<sup>2</sup>]</td><td>3923</td></tr>
      <tr><td>Odkaz do VDP</td><td><a href="https://vdp.cuzk.cz/vdp/ruian/parcely/1234567">Informace o parcele</a></td></tr>
      </table></td></tr></table></body></html>`;
    // Budova z fixture (200 × 200 m) s jedním otvorem.
    const gml = `<FeatureCollection xmlns="http://www.opengis.net/wfs/2.0" xmlns:gml="http://www.opengis.net/gml/3.2" xmlns:cp="http://inspire.ec.europa.eu/schemas/cp/4.0">
      <member><cp:CadastralParcel><cp:geometry><gml:Polygon>
        <gml:exterior><gml:LinearRing><gml:posList>-520800 -1164200 -520600 -1164200 -520600 -1164000 -520800 -1164000 -520800 -1164200</gml:posList></gml:LinearRing></gml:exterior>
        <gml:interior><gml:LinearRing><gml:posList>-520750 -1164150 -520700 -1164150 -520700 -1164100 -520750 -1164150</gml:posList></gml:LinearRing></gml:interior>
      </gml:Polygon></cp:geometry></cp:CadastralParcel></member></FeatureCollection>`;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    await page.route('**/services.cuzk.gov.cz/**', (route) => {
      const u = decodeURIComponent(route.request().url());
      const headers = { 'access-control-allow-origin': '*' };
      if (u.includes('GetFeatureInfo')) void route.fulfill({ status: 200, contentType: 'text/html', body: gfi, headers });
      else if (u.includes('/wfs/')) void route.fulfill({ status: 200, contentType: 'application/gml+xml', body: gml, headers });
      else void route.fulfill({ status: 200, contentType: 'image/png', body: png, headers });
    });
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-3d').click();
    await page.waitForTimeout(1500);
    await openKnCard(page);
    await page.locator('#toggle-kn').check();
    await page.locator('#btn-parcel').click();
    const c = (await page.locator('#three-canvas').boundingBox())!;
    await page.mouse.click(c.x + c.width / 2, c.y + c.height / 2);
    const card = page.locator('#parcel-card');
    await expect(card.locator('[data-parcel="number"]')).toHaveText('2801/59', { timeout: 20_000 });
    // Obrys parcely ve 3D: vnější hranice + otvor = 2 obrysy.
    await expect.poll(() => page.evaluate(() =>
      (window as unknown as { __jvfDebug: { parcel3dRings: () => number } }).__jvfDebug.parcel3dRings()),
    { timeout: 20_000 }).toBe(2);
    // Zavření dotazu obrys odebere.
    await page.keyboard.press('Escape');
    expect(await page.evaluate(() =>
      (window as unknown as { __jvfDebug: { parcel3dRings: () => number } }).__jvfDebug.parcel3dRings())).toBe(0);
  });

  test('DTM ČR ve 3D: přehoz přes terén (WMS GetMap na bbox terénu)', async ({ page }) => {
    // DTM stubované; terén (DMR5G) se stahuje skutečně přes dev proxy.
    test.setTimeout(90_000);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const wms: string[] = [];
    await page.route('**/dmvs.cuzk.gov.cz/**', (route) => {
      const u = decodeURIComponent(route.request().url());
      if (u.includes('/api/wms/')) wms.push(u);
      void route.fulfill({ status: 200, contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': '*' } });
    });
    await loadSample(page, 'ukazka_ZPS.xml');
    await openDtmCard(page);
    await page.locator('#toggle-dtm').check();
    await page.locator('#btn-3d').click();
    // DTM ve 3D potřebuje terén → zapne se sám.
    await expect(page.locator('#btn-terrain')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
    await expect.poll(() => wms.filter((u) => u.includes('REQUEST=GetMap') && u.includes('BBOX=') && u.includes('CRS=EPSG:5514')).length,
      { timeout: 60_000 }).toBeGreaterThanOrEqual(5);
    // Jedno GetMap na službu, všechny na stejný bbox terénu.
    const bboxes = new Set(wms.map((u) => /BBOX=([^&]+)/.exec(u)?.[1]));
    expect(bboxes.size).toBeGreaterThanOrEqual(1);
  });

  test('katastr ve 3D: tmavý motiv přeskládá přehoz s inverzními (bílými) vrstvami', async ({ page }) => {
    // Katastr stubovaný; terén (DMR5G) se stahuje skutečně přes dev proxy.
    test.setTimeout(90_000);
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
    const getMaps: string[] = [];
    await page.route('**/services.cuzk.gov.cz/wms/**', (route) => {
      const u = decodeURIComponent(route.request().url());
      if (u.includes('REQUEST=GetMap')) getMaps.push(u);
      void route.fulfill({ status: 200, contentType: 'image/png', body: png, headers: { 'access-control-allow-origin': '*' } });
    });
    await loadSample(page, 'ukazka_ZPS.xml');
    await openKnCard(page);
    await page.locator('#toggle-kn').check();
    await page.locator('#btn-3d').click();
    await expect(page.locator('#btn-terrain')).toHaveAttribute('aria-pressed', 'true', { timeout: 60_000 });
    const bboxReqs = () => getMaps.filter((u) => u.includes('BBOX=') && u.includes('CRS=EPSG:5514'));
    await expect.poll(() => bboxReqs().some((u) => u.includes('LAYERS=hranice_parcel,')), { timeout: 60_000 }).toBe(true);

    await page.locator('#btn-theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    await expect.poll(() => bboxReqs().some((u) => u.includes('LAYERS=hranice_parcel_i,')), { timeout: 60_000 }).toBe(true);
  });

  test('posuvník sytosti podkladu jde až na 0 (podklad úplně průhledný)', async ({ page }) => {
    await page.locator('#btn-basemap-menu').click();
    const slider = page.locator('#basemap-opacity');
    await expect(slider).toHaveAttribute('min', '0');
    await slider.fill('0');
    const opacity = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      return d.olMap.getLayers().getArray().find((l) => l.get('name') === 'zm')!.getOpacity();
    });
    expect(opacity).toBe(0);
  });

  test('posuvník sytosti podkladu jde chytit a táhnout (ne jen kliknout)', async ({ page }) => {
    await page.locator('#btn-basemap-menu').click();
    const slider = page.locator('#basemap-opacity');
    const box = (await slider.boundingBox())!;
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width - 4, y);
    await page.mouse.down();
    for (let i = 1; i <= 10; i++) {
      await page.mouse.move(box.x + box.width - 4 - (box.width * 0.6 * i) / 10, y);
    }
    await page.mouse.up();
    // Tažení o 60 % šířky — ne jen první krok (dřív se zastavilo na ~95).
    expect(Number(await slider.inputValue())).toBeLessThan(60);
  });

  test('přepínání podkladových map přepíná aktivní tlačítko', async ({ page }) => {
    // Karta „Podkladová mapa" nad mapou; Esc ji zavře.
    const card = page.locator('#basemap-card');
    await expect(card).toBeHidden();
    await page.locator('#btn-basemap-menu').click();
    await expect(card).toBeVisible();
    await expect(page.locator('#btn-basemap-menu')).toHaveAttribute('aria-expanded', 'true');
    const zm = page.locator('.base-btn[data-layer="zm"]');
    const ortofoto = page.locator('.base-btn[data-layer="ortofoto"]');
    await expect(zm).toHaveClass(/active/);

    await ortofoto.click();
    await expect(ortofoto).toHaveClass(/active/);
    await expect(ortofoto).toHaveText('Letecká');
    await expect(ortofoto).toHaveAttribute('aria-checked', 'true');
    await expect(zm).not.toHaveClass(/active/);
    // Posuvník sytosti je pod vybranou mapou.
    await expect(page.locator('.basemap-item[data-layer="ortofoto"] #basemap-opacity')).toBeVisible();
    await expect(page.locator('.basemap-item[data-layer="zm"] #basemap-opacity')).toHaveCount(0);
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
  });

  test('rychlé tlačítko Letecká přepne na ortofoto a zpět', async ({ page }) => {
    const quick = page.locator('#btn-basemap-quick');
    await expect(quick).toHaveText(/Letecká/);
    await quick.click();
    await expect(page.locator('.base-btn[data-layer="ortofoto"]')).toHaveClass(/active/);
    await expect(quick).toHaveText(/Základní/);
    await quick.click();
    await expect(page.locator('.base-btn[data-layer="zm"]')).toHaveClass(/active/);
    await expect(quick).toHaveText(/Letecká/);
  });

  test('podklad „Prázdná" vypne podklad; pozadí je bílé, v tmavém motivu černé', async ({ page }) => {
    await page.locator('#btn-basemap-menu').click();
    const prazdna = page.locator('.base-btn[data-layer="none"]');
    await expect(prazdna).toHaveText('Prázdná');
    await prazdna.click();
    await expect(prazdna).toHaveClass(/active/);
    await expect(page.locator('.base-btn[data-layer="zm"]')).not.toHaveClass(/active/);
    await expect(page.locator('#basemap-opacity')).toBeDisabled();
    await expect(page.locator('#basemap-opacity')).toBeHidden();

    // Žádná dlaždicová vrstva podkladu není viditelná.
    const visibleBase = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      return d.olMap.getLayers().getArray()
        .filter((l) => ['zm', 'ortofoto'].includes(l.get('name')) && l.getVisible()).length;
    });
    expect(visibleBase).toBe(0);

    const bg = () => page.locator('#map-area').evaluate((el) => getComputedStyle(el).backgroundColor);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
    expect(await bg()).toBe('rgb(255, 255, 255)');
    await page.locator('#btn-theme').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    expect(await bg()).toBe('rgb(0, 0, 0)');

    // Opakovaný klik na aktivní volbu nic nevypíná.
    if (await page.locator('#basemap-card').isHidden()) await page.locator('#btn-basemap-menu').click();
    const zm = page.locator('.base-btn[data-layer="zm"]');
    await zm.click();
    await zm.click();
    await expect(zm).toHaveClass(/active/);
    await expect(page.locator('#basemap-opacity')).toBeEnabled();
  });
});

test.describe('Připomínky 2026-11-06', () => {
  test('stejný soubor podruhé: upozornění, projekt se nepřidá', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.setInputFiles('#file-input', fixturePath('ukazka_ZPS.xml'));
    await expect(page.locator('#confirm-modal-title')).toHaveText('Soubor už je načtený');
    await page.locator('#confirm-modal-footer button', { hasText: 'Rozumím' }).click();
    await expect(page.locator('.project-item')).toHaveCount(1);
  });

  test('další soubor: dotaz Přidat / Nahradit', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.setInputFiles('#file-input', fixturePath('ukazka_DI.xml'));
    await expect(page.locator('#confirm-modal-title')).toHaveText('Přidat, nebo nahradit?');
    await page.locator('#confirm-modal-footer button', { hasText: 'Přidat' }).click();
    await expect(page.locator('.project-item')).toHaveCount(2);

    await page.setInputFiles('#file-input', fixturePath('ukazka_KI.xml'));
    await page.locator('#confirm-modal-footer button', { hasText: 'Nahradit' }).click();
    await expect(page.locator('.project-item')).toHaveCount(1);
    await expect(page.locator('.project-item .project-name')).toContainText('ukazka_KI.xml');
  });

  test('vrstvy: hledání zúží seznam, hlavička části s celým názvem', async ({ page }) => {
    await loadSample(page, 'ukazka_DI.xml');
    await expect(page.locator('.layer-group-header').first()).toContainText('Dopravní infrastruktura');
    const items = page.locator('#jvf-layers-list .layer-item:visible');
    const total = await items.count();
    await page.locator('#layer-search').fill('osa pozemni');
    await expect(items).not.toHaveCount(total);
    await expect(items.first()).toContainText(/osa pozemní komunikace/i);
    await page.locator('#layer-search').fill('xyzneexistuje');
    await expect(page.locator('.layer-search-empty')).toBeVisible();
    // Křížek je vidět i bez hoveru a fokusu; klik hledání vymaže.
    const clear = page.locator('#layer-search + .search-clear');
    await page.locator('#layer-search').blur();
    await page.mouse.move(0, 0);
    await expect(clear).toBeVisible();
    await clear.click();
    await expect(page.locator('#layer-search')).toHaveValue('');
    await expect(clear).toBeHidden();
    await expect(items).toHaveCount(total);
  });

  test('tlačítko Změny: zaškrtávátka s počty filtrují typ i bez obarvení, tečky barevné jen při obarvení', async ({ page }) => {
    // test_klik_bez_id: 2 nové (i) + 2 editované (u).
    await loadSample(page, 'test_klik_bez_id.xml');
    // Tlačítko „Změny" (tužka) nad mapou otevře kartu; bez obarvení i s ním
    // zaškrtávátka typů filtrují.
    const btn = page.locator('#btn-changes-menu');
    await expect(btn).toBeVisible();
    await expect(btn).toContainText('Změny');
    await expect(btn.locator('.material-symbols-outlined')).toHaveText('edit');
    await btn.click();
    await expect(page.locator('#changes-card')).toBeVisible();
    await expect(page.locator('#changeset-hint')).toContainText('filtrují');
    const nove = page.locator('#toggle-show-inserted');
    await expect(nove).toBeChecked();
    await expect(page.locator('#row-show-inserted .changeset-count')).toHaveText('2');
    await expect(page.locator('#row-show-updated .changeset-count')).toHaveText('2');
    await expect(page.locator('#row-show-deleted')).toBeHidden();
    // Filtr skryje jen nové (i), editované (u) se kreslí dál — i bez obarvení.
    await page.locator('#toggle-highlight-zapis').uncheck({ force: true });
    const before = await drawnBy(page, 'jvfZapisObjektu');
    expect(before['i']).toBeGreaterThan(0);
    await nove.uncheck({ force: true });
    const after = await drawnBy(page, 'jvfZapisObjektu');
    expect(after['i']).toBeUndefined();
    expect(after['u']).toBe(before['u']);
    await nove.check({ force: true });
    expect(await drawnBy(page, 'jvfZapisObjektu')).toEqual(before);
    // Tečka v barvě změny jen při zapnutém obarvení, jinak šedá.
    const dot = page.locator('#row-show-inserted .changeset-dot');
    await page.locator('#toggle-highlight-zapis').check({ force: true });
    await expect(dot).toHaveCSS('background-color', 'rgb(45, 164, 78)');
    await page.locator('#toggle-highlight-zapis').uncheck({ force: true });
    await expect(dot).not.toHaveCSS('background-color', 'rgb(45, 164, 78)');
  });

  test('změny v souboru: vše nové → zaškrtávátko Nové i obarvení', async ({ page }) => {
    await expect(page.locator('#changes-control')).toBeHidden();
    await loadSample(page, 'ukazka_DI.xml');
    await page.locator('#btn-changes-menu').click();
    await expect(page.locator('#changes-card')).toBeVisible();
    // I jediný typ má zaškrtávátko (filtr), nápověda řekne, že je vše nové.
    await expect(page.locator('#row-show-inserted')).toBeVisible();
    await expect(page.locator('#row-show-updated')).toBeHidden();
    await expect(page.locator('#toggle-highlight-zapis')).toBeChecked();
    await expect(page.locator('#changeset-hint')).toContainText('Všechny záznamy jsou nové (7)');
    await expect(page.locator('#btn-changes-menu')).toHaveClass(/is-on/);
  });
});
