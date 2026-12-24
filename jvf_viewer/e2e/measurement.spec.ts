import { readFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import { fixturePath } from './helpers';

/**
 * Souhlas s anonymním ID, zpětná vazba a uživatelé v /analytics.
 * Měření běží v testovacím režimu vývojového serveru
 * (`localStorage['cz-dtm:analytics-test'] = '1'`, viz `analytics.ts`);
 * požadavky na PostHog se zachytí — nic nejde do produkčního projektu.
 */

interface PhEvent {
  event: string;
  properties: Record<string, unknown>;
}

/** Zachytí události odeslané do PostHogu (ingest `eu.i.posthog.com`). */
async function captureEvents(page: Page): Promise<PhEvent[]> {
  const events: PhEvent[] = [];
  await page.route('https://eu.i.posthog.com/**', async (route) => {
    const body = route.request().postData() ?? '';
    const parse = (text: string): void => {
      try {
        const data = JSON.parse(text) as PhEvent | PhEvent[] | { batch: PhEvent[] };
        const list = Array.isArray(data) ? data : 'batch' in data ? data.batch : [data];
        for (const e of list) if (e && typeof e.event === 'string') events.push(e);
      } catch {
        // jiný formát (např. form data) — v testovacím režimu bez komprese nenastává
      }
    };
    if (body) parse(body);
    await route.fulfill({ status: 200, contentType: 'application/json', body: '{"status":1}' });
  });
  return events;
}

async function enableTestMeasuring(page: Page): Promise<void> {
  await page.addInitScript(() => localStorage.setItem('cz-dtm:analytics-test', '1'));
}

const phKeys = (page: Page): Promise<string[]> =>
  page.evaluate(() => Object.keys(localStorage).filter((k) => k.startsWith('ph_')));

test.describe('Měření: souhlas s anonymním ID a zpětná vazba', () => {
  test('tlačítko Zpětná vazba nad mapou zmizí po 2 minutách', async ({ page }) => {
    await page.clock.install();
    await page.goto('./');
    await expect(page.locator('#btn-feedback')).toBeVisible();
    await page.clock.fastForward('01:50');
    await expect(page.locator('#btn-feedback')).toBeVisible();
    await page.clock.fastForward('00:15');
    await expect(page.locator('#btn-feedback')).toBeHidden();
  });

  test('bez testovacího režimu se lišta neukáže a zpětnou vazbu nejde odeslat', async ({ page }) => {
    await page.goto('./');
    await expect(page.locator('#btn-feedback')).toBeVisible();
    await expect(page.locator('#consent-bar')).toHaveCount(0);
    await page.locator('#btn-feedback').click();
    const modal = page.locator('#feedback-modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('[data-fb="note"]')).toHaveText('Zpětnou vazbu lze odeslat jen na superjvf.cz.');
    await modal.locator('.feedback-star').nth(4).click();
    await expect(modal.locator('[data-fb="submit"]')).toBeDisabled();
  });

  test('odmítnutí: žádné ID v úložišti, události s uid_persist=false a visit_id', async ({ page }) => {
    const events = await captureEvents(page);
    await enableTestMeasuring(page);
    await page.goto('./');
    const bar = page.locator('#consent-bar');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('Pomozte nám zlepšit aplikaci.');
    await expect(bar).toContainText('Aktuálně sbíráme anonymizovaná data o používání aplikace.');
    // „Co měříme?“ rozbalí detail se zaokrouhlením extentu na 1 km.
    const what = bar.getByRole('button', { name: 'Co měříme?' });
    await expect(bar.locator('[data-cb="detail"]')).toBeHidden();
    await what.click();
    await expect(what).toHaveAttribute('aria-expanded', 'true');
    await expect(bar.locator('[data-cb="detail"]')).toContainText('zaokrouhlený na 1 km');
    await bar.getByRole('button', { name: 'Pouze anonymně', exact: true }).click();
    await expect(bar).toBeHidden();
    // Po volbě (i „Pouze anonymně“) se nabídne zpětná vazba.
    await expect(page.locator('#feedback-modal')).toBeVisible();
    await expect.poll(() => events.some((e) => e.event === 'consent' && e.properties['choice'] === 'denied')).toBe(true);
    expect(await phKeys(page)).toEqual([]);
    const pv = events.find((e) => e.event === '$pageview')!;
    expect(pv.properties['uid_persist']).toBe(false);
    expect(typeof pv.properties['visit_id']).toBe('string');
    // Volba ze souhlasové lišty jde do statistik: před volbou `none`, po ní `denied`.
    expect(pv.properties['consent']).toBe('none');
    await expect.poll(() => events.some((e) => e.event === 'consent' && e.properties['consent'] === 'denied')).toBe(true);
    // Volba platí — po novém načtení se lišta neukáže.
    await page.reload();
    await expect(page.locator('#btn-feedback')).toBeVisible();
    await expect(page.locator('#consent-bar')).toHaveCount(0);
  });

  test('povolení: stejné anonymní ID po novém načtení, jiný visit_id; odvolání ID smaže', async ({ page }) => {
    const events = await captureEvents(page);
    await enableTestMeasuring(page);
    await page.goto('./');
    await page.locator('#consent-bar').getByRole('button', { name: 'Povolit', exact: true }).click();
    await expect(page.locator('#feedback-modal')).toBeVisible();
    await expect.poll(() => events.some((e) => e.event === 'consent' && e.properties['choice'] === 'granted')).toBe(true);
    await expect.poll(() => phKeys(page)).not.toEqual([]);

    const firstPv = events.find((e) => e.event === '$pageview')!;
    const firstId = firstPv.properties['distinct_id'];
    const firstVisit = firstPv.properties['visit_id'];
    await page.reload();
    await expect.poll(() => events.filter((e) => e.event === '$pageview').length).toBe(2);
    const secondPv = events.filter((e) => e.event === '$pageview')[1]!;
    expect(secondPv.properties['distinct_id']).toBe(firstId);
    expect(secondPv.properties['visit_id']).not.toBe(firstVisit);
    expect(secondPv.properties['uid_persist']).toBe(true);
    expect(secondPv.properties['consent']).toBe('granted');
    await expect(page.locator('#consent-bar')).toHaveCount(0);

    // Odvolání v O aplikaci: lišta znovu → „Ne“ smaže uložené ID.
    await page.locator('#btn-app-launcher').click();
    await page.getByRole('button', { name: 'O aplikaci a historie verzí' }).click();
    await page.getByRole('button', { name: 'Nastavení měření', exact: true }).click();
    const bar = page.locator('#consent-bar');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('Teď: povoleno.');
    await bar.getByRole('button', { name: 'Pouze anonymně', exact: true }).click();
    await expect.poll(() => phKeys(page)).toEqual([]);
  });

  test('zpětná vazba: hvězdičky, texty a e-mail odejdou jako odpověď průzkumu', async ({ page }) => {
    const events = await captureEvents(page);
    await enableTestMeasuring(page);
    await page.goto('./');
    // „Povolit“ v liště otevře formulář zpětné vazby.
    await page.locator('#consent-bar').getByRole('button', { name: 'Povolit', exact: true }).click();
    const modal = page.locator('#feedback-modal');
    await expect(modal).toBeVisible();
    const submit = modal.locator('[data-fb="submit"]');
    await expect(submit).toBeDisabled();

    // Najetí myší: náhled — hvězdička a předchozí slabě (třída .hover), hodnocení beze změny.
    await modal.locator('.feedback-star').nth(2).hover();
    await expect(modal.locator('.feedback-star.hover')).toHaveCount(3);
    await expect(modal.locator('.feedback-star.on')).toHaveCount(0);
    await modal.locator('[data-fb="text"]').hover();
    await expect(modal.locator('.feedback-star.hover')).toHaveCount(0);

    // Hvězdičky klávesnicí: →→→ = 3, ← = 2, klik na 4. hvězdu = 4.
    await modal.locator('.feedback-star').first().focus();
    for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
    await expect(modal.locator('.feedback-star[aria-checked="true"]')).toHaveAttribute('data-value', '3');
    await page.keyboard.press('ArrowLeft');
    await expect(modal.locator('.feedback-star.on')).toHaveCount(2);
    await modal.locator('.feedback-star').nth(3).click();
    await expect(modal.locator('.feedback-star.on')).toHaveCount(4);
    await expect(submit).toBeEnabled();

    // Neplatný e-mail zablokuje odeslání.
    await modal.locator('[data-fb="email"]').fill('neplatny');
    await expect(submit).toBeDisabled();
    await modal.locator('[data-fb="email"]').fill('test@example.cz');
    await modal.locator('[data-fb="text"]').fill('Skvělý nástroj');
    await modal.locator('[data-fb="missing"]').fill('Export do PDF');
    await modal.locator('[data-fb="about"]').fill('Projektant, kontroluji data od geodetů');
    await submit.click();
    await expect(modal.locator('[data-fb="thanks"]')).toBeVisible();

    await expect.poll(() => events.some((e) => e.event === 'survey sent')).toBe(true);
    const sent = events.find((e) => e.event === 'survey sent')!.properties;
    expect(sent['$survey_id']).toBe('01a24c40-598a-0000-ee4d-99b270140df3');
    expect(sent['$survey_response_ea08e889-4dfa-4a4d-8c2f-1beef8c5b2a8']).toBe(4);
    expect(sent['$survey_response_b09f2a59-eac0-46ae-a88a-eb12c130610a']).toBe('Skvělý nástroj');
    expect(sent['$survey_response_35be56d2-6a58-484c-8820-d5c9a3f74f7c']).toBe('Export do PDF');
    expect(sent['$survey_response_c85c3643-8429-44fa-90f9-956c0efb753c']).toBe('Projektant, kontroluji data od geodetů');
    expect(sent['$survey_response_106c6e3f-7b9e-46ca-be7f-6c645e94e893']).toBe('test@example.cz');
    expect(sent['mode']).toBe('jvf');
    expect(events.some((e) => e.event === 'feedback_open' && e.properties['via'] === 'consent')).toBe(true);

    // Kdo odpověděl, tomu tlačítko nad mapou hned zmizí.
    await expect(page.locator('#btn-feedback')).toBeHidden();

    // Tlačítko ve spouštěči otevře znovu prázdný formulář.
    await modal.locator('[data-fb="done"]').click();
    await page.locator('#btn-app-launcher').click();
    await page.locator('.app-launcher-link', { hasText: 'Zpětná vazba' }).click();
    await expect(modal.locator('[data-fb="form"]')).toBeVisible();
    await expect(modal.locator('.feedback-star.on')).toHaveCount(0);
    await expect(modal.locator('[data-fb="text"]')).toHaveValue('');

    // … a neukáže se ani po novém načtení stránky.
    await page.reload();
    await expect(page.locator('#btn-app-launcher')).toBeVisible();
    await expect(page.locator('#btn-feedback')).toBeHidden();
  });
});

test.describe('Měření: chyby načtení souboru', () => {
  test('chyba zobrazení pošle file_error se stage render bez názvu souboru', async ({ page }) => {
    const events = await captureEvents(page);
    await enableTestMeasuring(page);
    await page.goto('./');
    await page.locator('#consent-bar').getByRole('button', { name: 'Pouze anonymně', exact: true }).click();
    await page.locator('#feedback-modal [data-fb="close"]').click();
    await expect(page.locator('#feedback-modal')).toBeHidden();

    await page.evaluate(() => (window as unknown as { __jvfDebug: { failNextRebuild: () => void } }).__jvfDebug.failNextRebuild());
    const xml = readFileSync(fixturePath('ukazka_ZPS.xml'));
    await page.setInputFiles('#file-input', { name: 'tajny-nazev-souboru.xml', mimeType: 'text/xml', buffer: xml });
    await expect(page.locator('#confirm-modal-title')).toHaveText('Soubor se nepodařilo zobrazit');

    await expect.poll(() => events.filter((e) => e.event === 'file_error').length).toBe(1);
    const fe = events.find((e) => e.event === 'file_error')!;
    expect(fe.properties['stage']).toBe('render');
    expect(fe.properties['mode']).toBe('jvf');
    // Název souboru ani zpráva chyby nesmí do analytiky — v žádné události.
    expect(JSON.stringify(events)).not.toContain('tajny-nazev-souboru');
    expect(JSON.stringify(events)).not.toContain('Vynucená chyba');
    expect(events.some((e) => e.event === 'file_load')).toBe(false);
  });

  test('neplatná ukázka pošle file_error se size sample a stage parse', async ({ page }) => {
    const events = await captureEvents(page);
    await enableTestMeasuring(page);
    await page.route('**/fixtures/ukazka_ZPS.xml', (route) =>
      route.fulfill({ status: 200, contentType: 'text/xml', body: '<JVFDTM><neuzavreny></JVFDTM>' }));
    await page.goto('./');
    await page.locator('#consent-bar').getByRole('button', { name: 'Pouze anonymně', exact: true }).click();
    await page.locator('#feedback-modal [data-fb="close"]').click();

    await page.locator('#btn-upload-menu').click();
    await page.locator('.upload-menu-item[data-sample="ukazka_ZPS.xml"]').click();
    await expect(page.locator('#confirm-modal-title')).toHaveText('Neplatný soubor');
    await expect(page.locator('#confirm-modal-body')).toContainText('Podrobnosti');
    await expect.poll(() => events.filter((e) => e.event === 'file_error').length).toBe(1);
    const fe = events.find((e) => e.event === 'file_error')!;
    expect(fe.properties['stage']).toBe('parse');
    expect(fe.properties['size']).toBe('sample');
    expect(events.some((e) => e.event === 'sample_load')).toBe(false);
  });
});

test.describe('/analytics: uživatelé a zpětná vazba', () => {
  test('chyba načtení: popisek podle fáze (čtení / zpracování / zobrazení / data verze)', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cz-dtm-analytics:key', 'phx_test'));
    await page.route('https://eu.posthog.com/api/**', async (route) => {
      const q = (JSON.parse(route.request().postData() ?? '{}') as { query?: { query?: string } }).query?.query ?? '';
      const results = q.includes('$survey_id')
        ? []
        : [
            ['v1', '2026-12-02T10:00:00', 1764666000, 'pv / $direct', 'superjvf.cz', '', 'CZ:52'],
            ['v1', '2026-12-02T10:01:00', 1764666060, 'fe jvf read', 'superjvf.cz', '', 'CZ:52'],
            ['v1', '2026-12-02T10:02:00', 1764666120, 'fe jvf parse', 'superjvf.cz', '', 'CZ:52'],
            ['v1', '2026-12-02T10:03:00', 1764666180, 'fe jvf render', 'superjvf.cz', '', 'CZ:52'],
            ['v1', '2026-12-02T10:04:00', 1764666240, 'fe jvf data', 'superjvf.cz', '', 'CZ:52'],
          ];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results }) });
    });
    await page.goto('./analytics');
    await expect(page.locator('#app')).toBeVisible({ timeout: 20_000 });
    const days = page.locator('#days');
    await expect(days).toContainText('chyba čtení');
    await expect(days).toContainText('chyba zpracování');
    await expect(days).toContainText('chyba zobrazení');
    await expect(days).toContainText('chyba stažení dat verze');
    // Jen fáze `parse` je „chyba zpracování" (`data` už ne).
    await expect(days.getByText('chyba zpracování', { exact: true })).toHaveCount(1);
  });

  test('přístupy jednoho uživatele mají ID kraje (HK-1), filtr podle uživatele, zpětná vazba', async ({ page }) => {
    // Podstrčená odpověď Query API: 2 přístupy uživatele z Královéhradeckého kraje,
    // 1 přístup bez souhlasu (stará data — klíč = distinct_id), 1 zpětná vazba.
    await page.addInitScript(() => localStorage.setItem('cz-dtm-analytics:key', 'phx_test'));
    await page.route('https://eu.posthog.com/api/**', async (route) => {
      const q = (JSON.parse(route.request().postData() ?? '{}') as { query?: { query?: string } }).query?.query ?? '';
      const results = q.includes('$survey_id')
        ? [['2026-12-02T10:05:00', 'v2', '5', 'Paráda', 'Tisk', 'a@b.cz', 'Geodet, kontrola JVF', 'jvf', 'superjvf.cz']]
        : [
              ['v1', '2026-12-01T09:00:00', 1764576000, 'pv / $direct', 'superjvf.cz', 'user-a', 'CZ:52'],
              ['v1', '2026-12-01T09:01:00', 1764576060, 'sl ukazka_ZPS.xml', 'superjvf.cz', 'user-a', 'CZ:52'],
              ['v2', '2026-12-02T10:00:00', 1764666000, 'pv / $direct', 'superjvf.cz', 'user-a', 'CZ:52'],
              ['v2', '2026-12-02T10:05:00', 1764666300, 'fb 5', 'superjvf.cz', 'user-a', 'CZ:52'],
              ['anon-1', '2026-12-02T11:00:00', 1764669600, 'pv / $direct', 'superjvf.cz', '', 'CZ:10'],
            ];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results }) });
    });
    await page.goto('./analytics');
    await expect(page.locator('#app')).toBeVisible({ timeout: 20_000 });
    const chips = page.locator('#days .uchip');
    await expect(chips).toHaveCount(2);
    await expect(chips.first()).toHaveText('HK-1');
    await expect(page.locator('#stats')).toContainText('1uživatel s anonymním ID');
    await expect(page.locator('#stats')).toContainText('1z nich vracejících se');
    await expect(page.locator('#skipped')).toContainText('1 přístup je bez anonymního ID');

    // Zpětná vazba s hvězdičkami a odkazem na uživatele.
    await expect(page.locator('#feedback-h')).toContainText('1 odpověď · průměr 5 ★');
    await expect(page.locator('#feedback .fb')).toContainText('Paráda');
    await expect(page.locator('#feedback .fb')).toContainText('a@b.cz');
    await expect(page.locator('#feedback .fb')).toContainText('Kdo je a k čemu používá: Geodet, kontrola JVF');

    // Klik na čip = filtr na uživatele (v adrese i v poli).
    await chips.first().click();
    await expect(page.locator('#uzivatel')).toHaveValue('HK-1');
    await expect(page).toHaveURL(/uzivatel=HK-1/);
    await expect(page.locator('#days .card')).toHaveCount(2);
    await page.locator('#uzivatel').fill('');
    await expect(page.locator('#days .card')).toHaveCount(3);

    // Čip u odpovědi zpětné vazby filtruje stejně.
    await page.locator('#feedback .uchip').click();
    await expect(page.locator('#uzivatel')).toHaveValue('HK-1');
    await expect(page.locator('#days .card')).toHaveCount(2);
  });

  test('zpětná vazba z preview se nezapočítá do produkčního přehledu', async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cz-dtm-analytics:key', 'phx_test'));
    await page.route('https://eu.posthog.com/api/**', async (route) => {
      const q = (JSON.parse(route.request().postData() ?? '{}') as { query?: { query?: string } }).query?.query ?? '';
      const results = q.includes('$survey_id')
        ? [
            ['2026-12-02T10:05:00', 'v1', '5', 'Produkce', '', '', '', 'jvf', 'superjvf.cz'],
            ['2026-12-02T11:05:00', 'p1', '1', 'Test z preview', '', '', '', 'jvf', 'localhost'],
          ]
        : [
            ['v1', '2026-12-02T10:00:00', 1764666000, 'pv / $direct', 'superjvf.cz', '', 'CZ:52'],
            ['p1', '2026-12-02T11:00:00', 1764669600, 'pv / $direct', 'localhost', '', ''],
          ];
      await route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ results }) });
    });
    await page.goto('./analytics');
    await expect(page.locator('#app')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('#feedback-h')).toContainText('1 odpověď · průměr 5 ★');
    await expect(page.locator('#feedback')).not.toContainText('Test z preview');
  });
});
