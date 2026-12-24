import { defineConfig } from 'vitest/config';

/**
 * Unit testy vieweru — jen čistá logika bez DOM (prostředí `node`, žádné
 * jsdom). Co potřebuje DOM, mapu nebo three.js scénu, testuje Playwright
 * (`e2e/`). `include` je povinné: bez něj by Vitest sebral i `e2e/*.spec.ts`
 * a spadl na Playwright API.
 *
 * Vlastní konfigurace (ne `vite.config.ts`) záměrně: testy nepotřebují
 * pluginy buildu (stránka `/about`, přepisy) ani konstanty `define` —
 * kód čte `__APP_MODES__` / `__RELEASE_BUILD__` přes `typeof … === 'undefined'`.
 */
export default defineConfig({
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
