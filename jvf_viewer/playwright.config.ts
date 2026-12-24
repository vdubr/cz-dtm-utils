import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright konfigurace pro e2e (klikací) testy JVF DTM Prohlížeče.
 *
 * Testy si samy nastartují Vite dev server (`npm run dev`) na fixním portu
 * a jedou proti němu. Base `/` odpovídá `vite.config.ts`, takže vstupní
 * URL je `http://localhost:5173/` (JVF), nástroje `/udm`, `/zxml`.
 *
 * Poznámka k síti: podkladové mapy (ČÚZK WMS) a 3D terén (DMR5G) vyžadují
 * externí síť přes dev proxy. Smoke testy níže na těchto externích zdrojích
 * ZÁMĚRNĚ nezávisí — ověřují jen chování aplikace (parsování souboru,
 * přepínání panelů, DOM stav), aby byly stabilní i v CI bez přístupu k ČÚZK.
 *
 * Měření výkonu (`PERF=1`, jen `e2e/perf.spec.ts`, v běžné sadě se přeskočí)
 * jede proti produkčnímu buildu s ladicím háčkem: `VITE_PERF=1 npm run build`
 * a `vite preview` na portu 4173 (spustí se sám, nebo se použije běžící).
 */
const perf = !!process.env['PERF'];
const port = perf ? 4173 : 5173;

export default defineConfig({
  testDir: './e2e',
  timeout: 30_000,
  expect: { timeout: 10_000 },
  fullyParallel: true,
  forbidOnly: !!process.env['CI'],
  retries: process.env['CI'] ? 1 : 0,
  workers: process.env['CI'] ? 1 : undefined,
  reporter: process.env['CI'] ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: `http://localhost:${port}/`,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: perf
    ? {
        command: `npx vite preview --port ${port} --strictPort`,
        url: `http://localhost:${port}/`,
        reuseExistingServer: true,
        timeout: 120_000,
      }
    : {
        command: `npm run dev -- --port ${port} --strictPort`,
        url: `http://localhost:${port}/`,
        reuseExistingServer: !process.env['CI'],
        timeout: 120_000,
      },
});
