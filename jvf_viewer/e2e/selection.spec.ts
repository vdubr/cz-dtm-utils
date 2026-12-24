import { test, expect, type Page } from '@playwright/test';
import { fixturePath, loadSample, type JvfDebug } from './helpers';

/**
 * Výběr prvku a zvýraznění ve 2D a 3D (zadání synchronizace-zobrazeni, R8):
 * (a) klik do mapy zvýrazní bez přiblížení, řádek v panelu s přiblížením,
 * (c) zavření panelu zruší zvýraznění, výběrová karta „Prvky v tomto místě"
 * — náhled řádku a návrat zvýraznění na původní výběr (prvek i nález
 * kontroly).
 * Pravidlo (b) (přenos výběru 2D ↔ 3D s přiblížením) hlídá smoke.spec.ts
 * „vybraný prvek / nález kontroly se přenese do 3D a zpět do 2D".
 */

type Ref = { elementName: string; objectId: string } | null;

function debug<T>(page: Page, fn: (d: JvfDebug) => T): Promise<T> {
  return page.evaluate(`(${fn.toString()})(window.__jvfDebug)`) as Promise<T>;
}

/** Střed a rozlišení 2D mapy. */
function view2d(page: Page): Promise<{ center: number[]; resolution: number }> {
  return page.evaluate(() => {
    const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
    const v = d.olMap.getView();
    return { center: v.getCenter()!, resolution: v.getResolution()! };
  });
}

/** Počká, až se 2D pohled přestane hýbat (doběhne animace). */
async function settle2d(page: Page): Promise<void> {
  await expect.poll(async () => {
    const a = await view2d(page);
    await page.waitForTimeout(150);
    const b = await view2d(page);
    return Math.hypot(a.center[0]! - b.center[0]!, a.center[1]! - b.center[1]!) + Math.abs(a.resolution - b.resolution);
  }).toBeLessThan(0.001);
}

/** Budova 200×200 m (`test_klik_plocha.xml`): bod na hraně a uvnitř (S-JTSK). */
const EDGE: [number, number, number] = [-520700, -1164200, 0];
const INSIDE: [number, number, number] = [-520650, -1164150, 0];

const project = (page: Page, p: [number, number, number]) =>
  page.evaluate(([x, y, z]) =>
    (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug.project3d(x!, y!, z!), p);

test.beforeEach(async ({ page }) => {
  await page.goto('./');
});

test.describe('Výběr prvku a zvýraznění (2D / 3D)', () => {
  test('2D: klik do mapy zvýrazní bez přiblížení, řádek v panelu s přiblížením, zavření panelu zvýraznění zruší', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    await settle2d(page);

    // (a) Klik do mapy: výběr + zvýraznění, pohled se nemění.
    const before = await view2d(page);
    const box = (await page.locator('#map-container').boundingBox())!;
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await expect(page.locator('.feature-row.active')).toHaveCount(1);
    await expect.poll(() => debug(page, (d) => d.highlightedRef2d())).not.toBeNull();
    await page.waitForTimeout(800);
    const after = await view2d(page);
    expect(Math.hypot(after.center[0]! - before.center[0]!, after.center[1]! - before.center[1]!)).toBeLessThan(0.01);
    expect(after.resolution).toBeCloseTo(before.resolution, 6);

    // Druhý klik na vybraný řádek výběr i zvýraznění zruší.
    const row = page.locator('.feature-row.active');
    await row.click();
    await expect(page.locator('.feature-row.active')).toHaveCount(0);
    expect(await debug(page, (d) => d.highlight2d())).toBe(0);

    // (a) Řádek v panelu: zvýraznění s přiblížením (mapa odsunutá pryč se vrátí).
    await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      const v = d.olMap.getView();
      v.setCenter([v.getCenter()![0]! + 3000, v.getCenter()![1]!]);
    });
    const away = await view2d(page);
    await page.locator('.feature-row').first().click();
    await expect.poll(() => debug(page, (d) => d.highlight2d())).toBeGreaterThan(0);
    await expect.poll(async () => {
      const c = (await view2d(page)).center;
      return Math.hypot(c[0]! - away.center[0]!, c[1]! - away.center[1]!);
    }).toBeGreaterThan(1000);

    // (c) Zavření panelu zvýraznění zruší.
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeHidden();
    expect(await debug(page, (d) => d.highlight2d())).toBe(0);
    expect(await debug(page, (d) => d.highlightedRef2d())).toBeNull();
  });

  test('3D: klik na prvek zvýrazní bez přiblížení, řádek v panelu s přiblížením, zavření panelu zvýraznění zruší', async ({ page }) => {
    await page.setInputFiles('#file-input', fixturePath('test_klik_plocha.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    // Panel otevřít předem — jeho otevření mění velikost plátna (a tím průmět).
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await expect.poll(() => debug(page, (d) => d.scene3dStats()?.objects ?? 0)).toBeGreaterThan(0);
    await expect.poll(async () => {
      const e = await project(page, EDGE);
      return e ? debug(page, new Function('d', `return d.pick3d(${e.x}, ${e.y})`) as (d: JvfDebug) => unknown) : null;
    }).not.toBeNull();
    // Kamera trochu oddálit, aby bylo přiblížení na prvek poznat.
    const canvasBox = (await page.locator('#three-canvas').boundingBox())!;
    await page.mouse.move(canvasBox.x + canvasBox.width / 2, canvasBox.y + canvasBox.height / 2);
    await page.mouse.wheel(0, 600);
    await page.waitForTimeout(700);

    // (a) Klik na hranu budovy: výběr + zvýraznění, kamera se nehne.
    const p0 = (await project(page, INSIDE))!;
    const edge = (await project(page, EDGE))!;
    await page.mouse.click(edge.x, edge.y);
    await expect(page.locator('.feature-row.active')).toHaveCount(1);
    await expect.poll(() => debug(page, (d) => d.highlightedRef3d())).not.toBeNull();
    await page.waitForTimeout(800);
    const p1 = (await project(page, INSIDE))!;
    expect(Math.hypot(p1.x - p0.x, p1.y - p0.y)).toBeLessThan(1);

    // Druhý klik na vybraný řádek zvýraznění zruší.
    await page.locator('.feature-row.active').click();
    await expect(page.locator('.feature-row.active')).toHaveCount(0);
    expect(await debug(page, (d) => d.highlight3d())).toBe(0);

    // (a) Řádek v panelu: zvýraznění s přiblížením (kamera se pohne).
    await page.locator('.feature-row').first().click();
    await expect.poll(() => debug(page, (d) => d.highlight3d() ?? 0)).toBeGreaterThan(0);
    await expect.poll(async () => {
      const p = (await project(page, INSIDE))!;
      return Math.hypot(p.x - p1.x, p.y - p1.y);
    }).toBeGreaterThan(5);

    // (c) Zavření panelu zvýraznění zruší.
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeHidden();
    expect(await debug(page, (d) => d.highlight3d())).toBe(0);
    expect(await debug(page, (d) => d.highlightedRef3d())).toBeNull();
  });

  test('výběrová karta: náhled řádku a návrat zvýraznění na původní výběr (2D i 3D)', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeVisible();
    await settle2d(page);

    // 2D: pixel mapy, pod kterým jsou aspoň dva různé prvky.
    const spot = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: {
        olMap: import('ol/Map').default;
        getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }>;
      } }).__jvfDebug;
      const [w, h] = d.olMap.getSize()!;
      for (const { olLayer } of d.getJvfLayers()) {
        for (const f of olLayer.getSource()!.getFeatures()) {
          const g = f.getGeometry();
          if (g?.getType() !== 'Point') continue;
          const px = d.olMap.getPixelFromCoordinate((g as import('ol/geom/Point').default).getCoordinates());
          if (!px || px[0]! < 40 || px[1]! < 40 || px[0]! > w! - 40 || px[1]! > h! - 40) continue;
          const keys = new Set<string>();
          d.olMap.forEachFeatureAtPixel(px, (feat) => {
            const id = feat.get('jvfObjectId');
            if (id) keys.add(`${feat.get('jvfElementName')}::${id}`);
          }, { hitTolerance: 4, layerFilter: (l) => l.get('jvfHalo') !== true });
          if (keys.size >= 2) return { x: px[0]!, y: px[1]! };
        }
      }
      return null;
    });
    expect(spot).not.toBeNull();
    const mapBox = (await page.locator('#map-container').boundingBox())!;
    const at = { x: mapBox.x + spot!.x, y: mapBox.y + spot!.y };
    const card = page.locator('#pick-card');
    const rows = card.locator('.pick-card-row');

    // Výběr z karty (první řádek) = původní výběr A.
    await page.mouse.click(at.x, at.y);
    await expect(card).toBeVisible();
    expect(await rows.count()).toBeGreaterThanOrEqual(2);
    await rows.first().click();
    await expect(card).toBeHidden();
    const a2d = (await debug(page, (d) => d.highlightedRef2d())) as Ref;
    expect(a2d).not.toBeNull();

    // Znovu karta: náhled druhého řádku zvýrazní jiný prvek, odjetí z karty vrátí A.
    await page.mouse.click(at.x, at.y);
    await expect(card).toBeVisible();
    await rows.nth(1).hover();
    await expect.poll(() => debug(page, (d) => d.highlightedRef2d())).not.toEqual(a2d);
    expect(await debug(page, (d) => d.highlightedRef2d())).not.toBeNull();
    await page.mouse.move(mapBox.x + 10, mapBox.y + mapBox.height - 10);
    await expect.poll(() => debug(page, (d) => d.highlightedRef2d())).toEqual(a2d);
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect(page.locator('#features-panel')).toBeVisible();

    // 3D: výběr A se přenese (zvýraznění), pak totéž s kartou ve 3D.
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await expect.poll(() => debug(page, (d) => d.highlightedRef3d())).toEqual(a2d);
    await page.waitForTimeout(800); // doběhne přiblížení na výběr
    const canvasBox = (await page.locator('#three-canvas').boundingBox())!;
    const spot3d = await page.evaluate(([w, h]) => {
      const d = (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug;
      const c = document.getElementById('three-canvas')!.getBoundingClientRect();
      for (let y = 40; y < h! - 40; y += 6) {
        for (let x = 40; x < w! - 40; x += 6) {
          const refs = d.pick3dAll(c.left + x, c.top + y);
          if (refs.length >= 2) return { x: c.left + x, y: c.top + y };
        }
      }
      return null;
    }, [canvasBox.width, canvasBox.height]);
    expect(spot3d).not.toBeNull();
    await page.mouse.click(spot3d!.x, spot3d!.y);
    await expect(card).toBeVisible();
    await rows.nth(1).hover();
    const preview3d = rows.nth(0);
    await expect.poll(() => debug(page, (d) => d.highlightedRef3d())).not.toBeNull();
    // Náhled jednoho z řádků se liší od A (A může být mezi prvky na místě).
    let differs = !(JSON.stringify(await debug(page, (d) => d.highlightedRef3d())) === JSON.stringify(a2d));
    if (!differs) {
      await preview3d.hover();
      differs = !(JSON.stringify(await debug(page, (d) => d.highlightedRef3d())) === JSON.stringify(a2d));
    }
    expect(differs).toBe(true);
    await page.mouse.move(canvasBox.x + 10, canvasBox.y + canvasBox.height - 10);
    await expect.poll(() => debug(page, (d) => d.highlightedRef3d())).toEqual(a2d);
  });

  test('výběrová karta zavřená bez výběru vrátí zvýraznění vybraného nálezu kontroly (2D i 3D)', async ({ page }) => {
    await loadSample(page, 'ukazka_ZPS.xml');
    await settle2d(page);
    const initial = await view2d(page);

    // Panel kontroly s vybraným nálezem (zvýraznění + přiblížení na jeho prvek).
    await page.locator('#btn-validate').click();
    await expect(page.locator('#error-panel')).toBeVisible();
    for (const h of await page.locator('.error-group-header').all()) await h.click();
    await page.locator('.error-row.has-target').first().click();
    await expect(page.locator('.error-row.active')).toHaveCount(1);
    await expect.poll(() => debug(page, (d) => d.highlightedRef2d())).not.toBeNull();
    const finding = (await debug(page, (d) => d.highlightedRef2d())) as Ref;

    // Pohled zpět na celá data (zvýraznění zůstane) a místo s více prvky.
    await page.evaluate(([cx, cy, res]) => {
      const v = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug.olMap.getView();
      v.cancelAnimations();
      v.setCenter([cx!, cy!]);
      v.setResolution(res!);
    }, [initial.center[0]!, initial.center[1]!, initial.resolution]);
    await settle2d(page);
    const spot = await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: {
        olMap: import('ol/Map').default;
        getJvfLayers: () => Array<{ olLayer: import('ol/layer/Vector').default }>;
      } }).__jvfDebug;
      d.olMap.renderSync();
      const [w, h] = d.olMap.getSize()!;
      for (const { olLayer } of d.getJvfLayers()) {
        for (const f of olLayer.getSource()!.getFeatures()) {
          const g = f.getGeometry();
          if (g?.getType() !== 'Point') continue;
          const px = d.olMap.getPixelFromCoordinate((g as import('ol/geom/Point').default).getCoordinates());
          if (!px || px[0]! < 40 || px[1]! < 40 || px[0]! > w! - 40 || px[1]! > h! - 40) continue;
          const keys = new Set<string>();
          d.olMap.forEachFeatureAtPixel(px, (feat) => {
            const id = feat.get('jvfObjectId');
            if (id) keys.add(`${feat.get('jvfElementName')}::${id}`);
          }, { hitTolerance: 4, layerFilter: (l) => l.get('jvfHalo') !== true });
          if (keys.size >= 2) return { x: px[0]!, y: px[1]! };
        }
      }
      return null;
    });
    expect(spot).not.toBeNull();
    const mapBox = (await page.locator('#map-container').boundingBox())!;
    const card = page.locator('#pick-card');
    const rows = card.locator('.pick-card-row');

    // 2D: karta, náhled jiného řádku, zavření bez výběru → zpět nález.
    const previewOther = async (view: 'highlightedRef2d' | 'highlightedRef3d') => {
      const current = () => page.evaluate((v) =>
        (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug[v](), view);
      for (let i = 0; i < (await rows.count()); i++) {
        await rows.nth(i).hover();
        if (JSON.stringify(await current()) !== JSON.stringify(finding)) break;
      }
      const shown = await current();
      expect(shown).not.toBeNull();
      expect(shown).not.toEqual(finding);
    };
    await page.mouse.click(mapBox.x + spot!.x, mapBox.y + spot!.y);
    await expect(card).toBeVisible();
    await previewOther('highlightedRef2d');
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect.poll(() => debug(page, (d) => d.highlightedRef2d())).toEqual(finding);
    await expect(page.locator('#error-panel')).toBeVisible();
    await expect(page.locator('.error-row.active')).toHaveCount(1);

    // 3D: nález se přenese, karta zavřená bez výběru ho vrátí.
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeVisible();
    await expect.poll(() => debug(page, (d) => d.highlightedRef3d())).toEqual(finding);
    await page.waitForTimeout(800); // doběhne přiblížení na výběr
    // Nález je osamělý definiční bod — pohled na celá data (zvýraznění zůstane).
    await page.locator('.btn-nav3d[data-nav="reset"]').click();
    await page.waitForTimeout(800);
    expect(await debug(page, (d) => d.highlightedRef3d())).toEqual(finding);
    const canvasBox = (await page.locator('#three-canvas').boundingBox())!;
    const spot3d = await page.evaluate(([w, h, sel]) => {
      const d = (window as unknown as { __jvfDebug: JvfDebug }).__jvfDebug;
      const c = document.getElementById('three-canvas')!.getBoundingClientRect();
      const selKey = JSON.stringify(sel);
      for (let y = 40; y < h! - 40; y += 6) {
        for (let x = 40; x < w! - 40; x += 6) {
          const refs = d.pick3dAll(c.left + x, c.top + y);
          // Aspoň dva prvky a mezi nimi jiný než nález (náhled ho změní).
          if (refs.length >= 2 && refs.some((r) => JSON.stringify(r) !== selKey)) {
            return { x: c.left + x, y: c.top + y };
          }
        }
      }
      return null;
    }, [canvasBox.width, canvasBox.height, finding] as const);
    expect(spot3d).not.toBeNull();
    await page.mouse.click(spot3d!.x, spot3d!.y);
    await expect(card).toBeVisible();
    await previewOther('highlightedRef3d');
    await page.keyboard.press('Escape');
    await expect(card).toBeHidden();
    await expect.poll(() => debug(page, (d) => d.highlightedRef3d())).toEqual(finding);
    await expect(page.locator('.error-row.active')).toHaveCount(1);
  });

  test('2D: přiblížení na vybraný řádek přebije běžící animaci pohledu (úvodní přiblížení na data)', async ({ page }) => {
    // 4 budovy 20 m vedle sebe; řádky jsou v panelu rovnou vidět.
    await page.setInputFiles('#file-input', fixturePath('test_klik_bez_id.xml'));
    await expect(page.locator('#btn-features')).toBeEnabled();
    await page.locator('#btn-features').click();
    const rows = page.locator('.feature-row');
    await expect(rows).toHaveCount(4);
    await settle2d(page);

    // Výchozí: kam vede klik na 2. řádek bez souběžné animace.
    await rows.nth(1).click();
    await settle2d(page);
    const target = (await view2d(page)).center;
    await rows.nth(3).click();
    await settle2d(page);

    // Dlouhá animace jinam (jako úvodní přiblížení na data po načtení souboru)
    // a během ní klik na řádek — pohled musí skončit na prvku, ne na rozsahu.
    await page.evaluate(() => {
      const d = (window as unknown as { __jvfDebug: { olMap: import('ol/Map').default } }).__jvfDebug;
      d.olMap.getView().fit([-530000, -1170000, -510000, -1150000], { duration: 3000 });
    });
    await rows.nth(1).click();
    await settle2d(page);
    const end = (await view2d(page)).center;
    expect(Math.hypot(end[0]! - target[0]!, end[1]! - target[1]!)).toBeLessThan(0.5);
  });
});
