import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';
import { test, expect, type Browser, type Page } from '@playwright/test';
import { loadSample, tiffF32 } from './helpers';

/**
 * Měření výkonu u velkých souborů (zadání tasks/vykon-velkych-souboru, T1).
 * V běžné sadě se přeskočí (R5). Spuštění proti produkčnímu buildu (R2):
 *
 *   cd jvf_viewer && VITE_PERF=1 npm run build
 *   PERF=1 npx playwright test e2e/perf.spec.ts
 *
 * Každá hodnota se měří `PERF_RUNS`× (výchozí 3, vždy nová stránka), bere se
 * medián. Výsledek: tabulka v konzoli a `test-results/perf.json`. Soubor:
 * `PERF_FIXTURE` (výchozí `zxml_ukazkova_data.xml`, ŽXML → nástroj /zxml).
 * Podkladová mapa ČÚZK a jiné vnější zdroje se blokují (měří se aplikace,
 * ne síť); terén 3D je vypnutý.
 */

const dirname = path.dirname(fileURLToPath(import.meta.url));
const VIEWER = path.join(dirname, '..');
const RUNS = Number(process.env['PERF_RUNS'] ?? 3);
const FIXTURE = process.env['PERF_FIXTURE'] ?? 'zxml_ukazkova_data.xml';
const TOOL_PATH = FIXTURE.startsWith('zxml') ? '/zxml' : '/';

/** Prahy rozhodovací brány (README zadání, R6). */
const THRESHOLDS = {
  loadLongestTaskMs: 1000,
  topologyMs: 1000,
  pan2dP95Ms: 33,
  idle3dFrames: 5,
  drawCalls3d: 3000,
  rotate3dP95Ms: 33,
  expandGroupMs: 200,
  searchKeyMs: 100,
  initialJsGzipKB: 500,
  threeGzipKB: 100,
  secondProjectRatio: 1.5,
} as const;

interface Measure { name: string; start: number; duration: number }
interface PerfDebug {
  perfMeasures: () => Measure[];
  scene3dStats: () => { objects: number; drawCalls: number; frames: number } | null;
}
type PerfWindow = Window & {
  __jvfDebug?: PerfDebug;
  __perfLongTasks: Array<{ start: number; duration: number }>;
  __perfFrames?: number[];
  __perfStopFrames?: () => void;
};

type RunResult = Record<string, number>;

const started = Date.now();
/** Průběh měření (běh trvá minuty). */
const log = (stage: string): void => console.log(`[perf ${((Date.now() - started) / 1000).toFixed(0)} s] ${stage}`);

const median = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};
const p95 = (xs: number[]): number => {
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.ceil(0.95 * s.length) - 1)] ?? 0;
};

async function measures(page: Page, name: string): Promise<Measure[]> {
  return page.evaluate((n) => (window as unknown as PerfWindow).__jvfDebug!.perfMeasures().filter((m) => m.name === n), name);
}

/** Počká na `count`-tou značku `jvf:<name>` a vrátí ji. */
async function waitMeasure(page: Page, name: string, count = 1): Promise<Measure> {
  await page
    .waitForFunction(
      ([n, c]) => (window as unknown as PerfWindow).__jvfDebug!.perfMeasures().filter((m) => m.name === n).length >= c,
      [`jvf:${name}`, count] as const,
      { timeout: 120_000, polling: 250 },
    )
    .catch(async (err: unknown) => {
      const all = await page.evaluate(() => (window as unknown as PerfWindow).__jvfDebug!.perfMeasures().map((m) => m.name));
      throw new Error(`Chybí ${count}. značka jvf:${name}; jsou: ${all.join(', ')}`, { cause: err });
    });
  return (await measures(page, `jvf:${name}`))[count - 1]!;
}

/** Začne sbírat rozdíly časů snímků (`requestAnimationFrame`). */
async function startFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as PerfWindow;
    const frames: number[] = [];
    w.__perfFrames = frames;
    let on = true;
    let last = 0;
    w.__perfStopFrames = () => { on = false; };
    const loop = (t: number): void => {
      if (!on) return;
      if (last) frames.push(t - last);
      last = t;
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  });
}

async function stopFrames(page: Page): Promise<number[]> {
  return page.evaluate(() => {
    const w = window as unknown as PerfWindow;
    w.__perfStopFrames?.();
    return w.__perfFrames ?? [];
  });
}

/** Tažení myší po přímce tam a zpět (krok ~ jeden snímek), levé tlačítko. */
async function drag(page: Page, x: number, y: number, dx: number, dy: number, steps = 45): Promise<void> {
  await page.mouse.move(x, y);
  await page.mouse.down();
  for (const dir of [1, -1]) {
    for (let i = 1; i <= steps; i++) {
      const f = dir === 1 ? i / steps : 1 - i / steps;
      await page.mouse.move(x + dx * f, y + dy * f);
      await page.waitForTimeout(16);
    }
  }
  await page.mouse.up();
}

/**
 * Doba od akce `act` po vykreslení dalšího snímku: `expand` = klik na
 * hlavičku skupiny, `search` = stisk klávesy v hledání (vstup do pole),
 * `searchSettle` = stisk klávesy až po překreslení seznamu (i po případné
 * prodlevě hledání; bez změny seznamu nejdéle 2 s).
 */
async function timeToFrame(page: Page, act: 'expand' | 'search' | 'searchSettle', arg: string): Promise<number> {
  return page.evaluate(async ([a, v]) => {
    const list = document.getElementById('features-list')!;
    let changed: Promise<void> = Promise.resolve();
    if (a === 'searchSettle') {
      changed = new Promise<void>((resolve) => {
        const mo = new MutationObserver(() => { mo.disconnect(); resolve(); });
        mo.observe(list, { childList: true });
        setTimeout(() => { mo.disconnect(); resolve(); }, 2000);
      });
    }
    const t0 = performance.now();
    if (a === 'expand') {
      const headers = [...list.querySelectorAll<HTMLElement>('.feature-group-header')];
      headers.find((h) => h.dataset['element'] === v)!.click();
    } else {
      const input = document.getElementById('features-search') as HTMLInputElement;
      input.value = v;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
    await changed;
    await new Promise<void>((r) => requestAnimationFrame(() => setTimeout(r, 0)));
    return performance.now() - t0;
  }, [act, arg] as const);
}

async function blockNetwork(page: Page): Promise<void> {
  // Vnější zdroje (dlaždice ČÚZK, PostHog, …) — měří se aplikace, ne síť.
  await page.route(/^https?:\/\/(?!localhost[:/]|127\.0\.0\.1[:/])/, (route) => route.abort());
  await page.route('**/proxy/**', (route) => route.abort());
  const tiff = tiffF32();
  await page.route('**/api/dmr5g**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/tiff', body: tiff }).catch(() => {}));
}

async function runOnce(browser: Browser): Promise<RunResult> {
  const context = await browser.newContext({ viewport: { width: 1400, height: 900 } });
  const page = await context.newPage();
  const r: RunResult = {};
  try {
    await blockNetwork(page);
    await page.addInitScript(() => {
      const w = window as unknown as PerfWindow;
      w.__perfLongTasks = [];
      new PerformanceObserver((list) => {
        for (const e of list.getEntries()) w.__perfLongTasks.push({ start: e.startTime, duration: e.duration });
      }).observe({ type: 'longtask', buffered: true });
    });
    await page.goto(TOOL_PATH);
    const hasDebug = await page.evaluate(() => typeof (window as unknown as PerfWindow).__jvfDebug?.perfMeasures === 'function');
    expect(hasDebug, 'build bez VITE_PERF=1 — nejdřív `VITE_PERF=1 npm run build`').toBe(true);
    await page.waitForTimeout(500);

    // ── Načtení souboru: nejdelší blok hlavního vlákna, značky ──
    log('Načtení souboru: nejdelší blok hlavního vlákna, značky');
    const t0 = await page.evaluate(() => performance.now());
    await loadSample(page, FIXTURE);
    const render2d = await waitMeasure(page, 'render2d');
    const longTasks = await page.evaluate((from) =>
      (window as unknown as PerfWindow).__perfLongTasks.filter((t) => t.start >= from), t0);
    r['loadLongestTaskMs'] = Math.max(0, ...longTasks.map((t) => t.duration));
    r['parseMs'] = (await waitMeasure(page, 'parse')).duration;
    r['layers2dMs'] = (await waitMeasure(page, 'layers2d')).duration;
    r['rebuildMs'] = (await waitMeasure(page, 'rebuild')).duration;
    r['render2dMs'] = render2d.duration;
    r['loadTotalMs'] = render2d.start + render2d.duration - t0;
    await page.waitForTimeout(1500); // dojede animace přiblížení na data

    // ── Posun 2D mapy: 95. percentil doby snímku ──
    log('Posun 2D mapy: 95. percentil doby snímku');
    const map = (await page.locator('#map-container').boundingBox())!;
    await startFrames(page);
    await drag(page, map.x + map.width * 0.4, map.y + map.height * 0.5, 300, 120);
    const pan = await stopFrames(page);
    r['pan2dP95Ms'] = p95(pan);
    r['pan2dFrames'] = pan.length;

    // ── Kontrola topologie ──
    log('Kontrola topologie');
    await page.locator('#btn-validate').click();
    r['topologyMs'] = (await waitMeasure(page, 'topology')).duration;
    await expect(page.locator('#error-panel')).toBeVisible();
    await page.locator('#btn-validate').click();
    await expect(page.locator('#error-panel')).toBeHidden();

    // ── 3D: snímky v klidu, draw calls, otáčení ──
    log('3D: snímky v klidu, draw calls, otáčení');
    await page.locator('#btn-3d').click();
    await page.waitForFunction(() => ((window as unknown as PerfWindow).__jvfDebug!.scene3dStats()?.objects ?? 0) > 0, null, { timeout: 120_000 });
    r['scene3dMs'] = (await waitMeasure(page, 'scene3d')).duration;
    await page.waitForTimeout(2000); // textury značek, usazení kamery
    const stats = () => page.evaluate(() => (window as unknown as PerfWindow).__jvfDebug!.scene3dStats()!);
    const f0 = (await stats()).frames;
    await page.waitForTimeout(5000);
    r['idle3dFrames'] = (await stats()).frames - f0;
    const canvas = (await page.locator('#three-canvas').boundingBox())!;
    await startFrames(page);
    await drag(page, canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.5, 250, 60);
    const rot = await stopFrames(page);
    r['rotate3dP95Ms'] = p95(rot);
    r['rotate3dFrames'] = rot.length;
    const st = await stats();
    r['drawCalls3d'] = st.drawCalls;
    r['objects3d'] = st.objects;
    await page.locator('#btn-3d').click();
    await expect(page.locator('#three-canvas')).toBeHidden();

    // ── Přehled prvků: rozbalení největší skupiny, stisk klávesy v hledání ──
    log('Přehled prvků: rozbalení největší skupiny, stisk klávesy v hledání');
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-list .feature-group-header').first()).toBeVisible();
    const largest = await page.evaluate(() => {
      const hs = [...document.querySelectorAll<HTMLElement>('#features-list .feature-group-header')];
      const count = (h: HTMLElement): number => Number(h.querySelector('.group-count-badge')?.textContent ?? 0);
      const h = hs.reduce((a, b) => (count(b) > count(a) ? b : a));
      return { element: h.dataset['element']!, count: count(h), name: h.querySelector('.feature-group-name')?.textContent ?? '' };
    });
    r['largestGroupRows'] = largest.count;
    r['expandGroupMs'] = await timeToFrame(page, 'expand', largest.element);
    await expect(page.locator('#features-list .feature-row').first()).toBeVisible();
    // Znak z názvu rozbalené skupiny → skupina zůstane celá (nejhorší případ).
    const ch = largest.name.trim().charAt(0).toLowerCase() || 'a';
    const keys: number[] = [];
    const settles: number[] = [];
    for (let i = 0; i < 3; i++) {
      keys.push(await timeToFrame(page, 'search', ch));
      await page.waitForTimeout(400); // dojede případná prodleva hledání
      await timeToFrame(page, 'search', '');
      await page.waitForTimeout(200);
      settles.push(await timeToFrame(page, 'searchSettle', ch));
      await timeToFrame(page, 'search', '');
      await page.waitForTimeout(200);
    }
    r['searchKeyMs'] = median(keys);
    // Stisk → překreslený seznam (s prodlevou hledání, je-li) — doplňková hodnota.
    r['searchSettleMs'] = median(settles);
    await page.locator('#btn-features').click();
    await expect(page.locator('#features-panel')).toBeHidden();

    // ── Druhý stejný projekt ──
    log('Druhý stejný projekt');
    // Kopie pod jiným jménem (stejný soubor podruhé input nezmění → žádná událost).
    const addCopy = async (n: number): Promise<void> => {
      await page.setInputFiles('#file-input', {
        name: `kopie${n}_${FIXTURE}`,
        mimeType: 'text/xml',
        buffer: readFileSync(path.join(VIEWER, 'public', 'fixtures', FIXTURE)),
      });
      await page.locator('#confirm-modal-footer button', { hasText: 'Přidat' }).click();
    };
    await addCopy(2);
    const rebuild2 = await waitMeasure(page, 'rebuild', 2);
    const layers2 = await waitMeasure(page, 'layers2d', 2);
    r['rebuild2Ms'] = rebuild2.duration;
    r['layers2d2Ms'] = layers2.duration;
    r['secondProjectRatio'] = rebuild2.duration / r['rebuildMs']!;
    r['render2d2Ms'] = (await waitMeasure(page, 'render2d', 2)).duration;
    // Třetí projekt (T9: přestavba nesmí stavět znovu vrstvy prvních dvou).
    await page.waitForTimeout(500);
    await addCopy(3);
    const rebuild3 = await waitMeasure(page, 'rebuild', 3);
    r['rebuild3Ms'] = rebuild3.duration;
    r['layers2d3Ms'] = (await waitMeasure(page, 'layers2d', 3)).duration;
    r['thirdProjectRatio'] = rebuild3.duration / r['rebuildMs']!;
  } finally {
    await context.close();
  }
  return r;
}

/** Úvodní balík JS (skripty a modulepreload z `dist/index.html`) po gzipu a podíl three.js. */
function bundleSizes(): RunResult {
  const dist = path.join(VIEWER, 'dist');
  const html = readFileSync(path.join(dist, 'index.html'), 'utf8');
  const srcs = [...html.matchAll(/<(?:script[^>]*\ssrc|link[^>]*rel="modulepreload"[^>]*\shref)="\/?(assets\/[^"]+\.js)"/g)]
    .map((m) => m[1]!);
  const gz = (f: string): number => gzipSync(readFileSync(path.join(dist, f)), { level: 9 }).length;
  const initial = [...new Set(srcs)].reduce((a, f) => a + gz(f), 0);
  const out = execFileSync('node', [path.join(VIEWER, '..', 'scripts', 'measure-bundle.mjs'), '--json', '--modules'], {
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  });
  const json = JSON.parse(out) as { modules: Array<{ group: string; gzip: number }> | null };
  const three = json.modules?.find((m) => m.group === 'three')?.gzip ?? 0;
  return { initialJsGzipKB: initial / 1000, threeGzipKB: three / 1000, initialJsFiles: srcs.length };
}

test.skip(!process.env['PERF'], 'měření výkonu jen s PERF=1 (R5)');
// Plný Chromium v novém headless režimu má hardwarové WebGL (Metal / GPU);
// výchozí `chromium-headless-shell` kreslí 3D softwarově (SwiftShader) —
// otáčení scény by měřilo CPU rasterizaci, ne aplikaci.
test.use({ channel: 'chromium', actionTimeout: 60_000 });

test('měření výkonu (T1)', async ({ browser }) => {
  test.setTimeout(20 * 60_000);
  const runs: RunResult[] = [];
  for (let i = 0; i < RUNS; i++) runs.push(await runOnce(browser));
  const keys = Object.keys(runs[0]!);
  const med: RunResult = Object.fromEntries(keys.map((k) => [k, median(runs.map((r) => r[k]!))]));
  Object.assign(med, bundleSizes());

  const gate = {
    T2: med['loadLongestTaskMs']! > THRESHOLDS.loadLongestTaskMs,
    T3: med['topologyMs']! > THRESHOLDS.topologyMs,
    T4: med['pan2dP95Ms']! > THRESHOLDS.pan2dP95Ms,
    T5: med['idle3dFrames']! > THRESHOLDS.idle3dFrames,
    T6: med['drawCalls3d']! > THRESHOLDS.drawCalls3d && med['rotate3dP95Ms']! > THRESHOLDS.rotate3dP95Ms,
    T7: med['expandGroupMs']! > THRESHOLDS.expandGroupMs || med['searchKeyMs']! > THRESHOLDS.searchKeyMs,
    T8: med['initialJsGzipKB']! > THRESHOLDS.initialJsGzipKB && med['threeGzipKB']! > THRESHOLDS.threeGzipKB,
    T9: med['secondProjectRatio']! > THRESHOLDS.secondProjectRatio,
  };
  const result = { date: new Date().toISOString(), fixture: FIXTURE, runs: RUNS, median: med, thresholds: THRESHOLDS, gate, raw: runs };
  mkdirSync(path.join(VIEWER, 'test-results'), { recursive: true });
  writeFileSync(path.join(VIEWER, 'test-results', 'perf.json'), JSON.stringify(result, null, 2));

  const fmt = (v: number): string => (Number.isInteger(v) ? String(v) : v.toFixed(1));
  console.log(`\nMěření výkonu — ${FIXTURE}, medián z ${RUNS} běhů`);
  console.table(Object.fromEntries(Object.entries(med).map(([k, v]) => [k, {
    medián: fmt(v),
    běhy: runs.map((r) => (r[k] === undefined ? '' : fmt(r[k]!))).join(' / '),
    práh: k in THRESHOLDS ? String(THRESHOLDS[k as keyof typeof THRESHOLDS]) : '',
  }])));
  console.log('Rozhodovací brána (true = práh překročen):', JSON.stringify(gate));

  for (const k of Object.keys(THRESHOLDS)) expect(Number.isFinite(med[k]), k).toBe(true);
});
