#!/usr/bin/env node
/**
 * Velikost souborů JS sestaveného vieweru (`jvf_viewer/dist/assets/*.js`):
 * nekomprimovaně, gzip a brotli (`node:zlib`, bez závislostí).
 *
 *   node scripts/measure-bundle.mjs            # tabulka
 *   node scripts/measure-bundle.mjs --json     # JSON
 *   node scripts/measure-bundle.mjs --modules  # + rozpad hlavního souboru
 *
 * Rozpad hlavního souboru (`main-*.js`) podle modulů je **odhad** ze
 * zdrojové mapy: ke každému znaku výstupu se dohledá zdroj z mapování
 * (segmenty `mappings`), bajty se sečtou po skupinách (data verzí parseru,
 * `katalog/symbology`, `three`, `ol`, …). Brotli podíl skupiny = brotli
 * velikost jejích úseků výstupu poskládaných za sebe (komprese po skupinách
 * je jen přibližná — kontext mezi skupinami se ztrácí; podobná data, např.
 * katalogy 1.5.0.1 a 1.5.0.2, se tak počítají dvakrát). Přesný podíl
 * skupiny = rozdíl dvou buildů (s modulem a bez něj). Totéž platí pro gzip
 * podíl skupiny (`--json`, pole `gzip`; měřicí test e2e/perf.spec.ts).
 */
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync, brotliCompressSync, constants } from 'node:zlib';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const assetsDir = join(root, 'jvf_viewer', 'dist', 'assets');
const args = new Set(process.argv.slice(2));

if (!existsSync(assetsDir)) {
  console.error(`Chybí ${assetsDir} — nejdřív \`npm run build\`.`);
  process.exit(1);
}

const gzip = (buf) => gzipSync(buf, { level: 9 }).length;
const brotliQ = (quality) => (buf) =>
  brotliCompressSync(buf, { params: { [constants.BROTLI_PARAM_QUALITY]: quality } }).length;
/** Brotli s maximální kompresí (q11) — horní mez úspory přenosu. */
const brotli = brotliQ(11);
/**
 * Brotli q3 — odpovídá tomu, co skutečně posílá CDN Vercelu: hlavní soubor
 * v2026.12.9 měl v produkci 526 045 B při 2 969 359 B raw (poměr 0,177);
 * stejný poměr dává q3 (q4 ~0,168, q11 ~0,133). Empirická shoda, ne
 * dokumentované nastavení Vercelu.
 */
const brotliCdn = brotliQ(3);

const files = readdirSync(assetsDir)
  .filter((f) => f.endsWith('.js'))
  .map((name) => {
    const buf = readFileSync(join(assetsDir, name));
    return { name, raw: buf.length, gzip: gzip(buf), brotli: brotli(buf), brotliCdn: brotliCdn(buf) };
  })
  .sort((a, b) => b.raw - a.raw);

const fmt = (n) => n.toLocaleString('cs-CZ');
const pct = (part, whole) => (whole ? ((100 * part) / whole).toFixed(1) + ' %' : '–');

/** Skupina modulu podle cesty zdroje. */
function groupOf(source) {
  const s = source.replace(/\\/g, '/');
  let m = s.match(/jvf_parser\/(?:src|dist)\/([^/]+)\/generated\//);
  if (m) return `jvf_parser generated ${m[1]}`;
  if (/jvf_parser\/(?:src|dist)\/katalog\/symbology/.test(s)) return 'jvf_parser katalog/symbology';
  if (/jvf_parser\/(?:src|dist)\/katalog\/variantAttrMap/.test(s)) return 'jvf_parser katalog/variantAttrMap';
  if (/jvf_parser\//.test(s)) return 'jvf_parser (ostatní)';
  if (/jvf_topology\//.test(s)) return 'jvf_topology';
  if (/jvf_cad\//.test(s)) return 'jvf_cad';
  if (/jvf_dtm_types\//.test(s)) return 'jvf_dtm_types';
  m = s.match(/node_modules\/((?:@[^/]+\/)?[^/]+)\//);
  if (m) return m[1] === 'ol' || m[1] === 'three' ? m[1] : `node_modules (ostatní)`;
  // Cesty vieweru jsou v mapě relativní k `dist/assets` (`../../src/…`).
  if (/(?:^|\/)src\//.test(s)) return 'jvf_viewer/src';
  if (/CHANGELOG\.md/.test(s)) return 'CHANGELOG.md';
  return 'ostatní';
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64I = Object.fromEntries([...B64].map((c, i) => [c, i]));
function decodeVlq(str) {
  const out = [];
  let value = 0, shift = 0;
  for (const ch of str) {
    const d = B64I[ch];
    value += (d & 31) << shift;
    if (d & 32) shift += 5;
    else {
      out.push(value & 1 ? -(value >>> 1) : value >>> 1);
      value = 0;
      shift = 0;
    }
  }
  return out;
}

/** Rozpad souboru na skupiny podle zdrojové mapy. */
function breakdown(fileName) {
  const code = readFileSync(join(assetsDir, fileName), 'utf8');
  const mapPath = join(assetsDir, fileName + '.map');
  if (!existsSync(mapPath)) return null;
  const map = JSON.parse(readFileSync(mapPath, 'utf8'));
  const groups = map.sources.map(groupOf);
  const lines = code.split('\n');
  const chunks = new Map(); // skupina → pole úseků textu
  const add = (g, text) => {
    if (!text) return;
    if (!chunks.has(g)) chunks.set(g, []);
    chunks.get(g).push(text);
  };
  let src = 0;
  map.mappings.split(';').forEach((lineMap, li) => {
    const line = lines[li] ?? '';
    let col = 0, prevCol = 0, prevGroup = 'nemapováno';
    if (!lineMap) { add('nemapováno', line); return; }
    for (const seg of lineMap.split(',')) {
      if (!seg) continue;
      const v = decodeVlq(seg);
      col += v[0];
      add(prevGroup, line.slice(prevCol, col));
      if (v.length >= 4) { src += v[1]; prevGroup = groups[src]; } else prevGroup = 'nemapováno';
      // řádek/sloupec zdroje nepotřebujeme, ale musí se načítat delty
      prevCol = col;
    }
    add(prevGroup, line.slice(prevCol));
  });
  return [...chunks.entries()]
    .map(([group, parts]) => {
      const buf = Buffer.from(parts.join(''));
      return { group, raw: buf.length, gzip: gzip(buf), brotli: brotli(buf) };
    })
    .sort((a, b) => b.raw - a.raw);
}

const main = files.find((f) => /^main-.*\.js$/.test(f.name));
const result = { files, main: main?.name ?? null, modules: null };
if (args.has('--modules') && main) result.modules = breakdown(main.name);

if (args.has('--json')) {
  console.log(JSON.stringify(result, null, 2));
} else {
  const keys = ['raw', 'gzip', 'brotli', 'brotliCdn'];
  const total = Object.fromEntries(keys.map((k) => [k, files.reduce((a, f) => a + f[k], 0)]));
  const w = Math.max(...files.map((f) => f.name.length), 10);
  const row = (name, f) =>
    `${name.padEnd(w)}  ${fmt(f.raw).padStart(11)}  ${fmt(f.gzip).padStart(10)}  ${fmt(f.brotli).padStart(10)}  ${fmt(f.brotliCdn).padStart(10)}`;
  console.log(`${'soubor'.padEnd(w)}  ${'raw'.padStart(11)}  ${'gzip'.padStart(10)}  ${'br q11'.padStart(10)}  ${'br q3≈CDN'.padStart(10)}`);
  for (const f of files) console.log(row(f.name, f));
  console.log(row('celkem', total));
  if (result.modules && main) {
    const sumBr = result.modules.reduce((a, m) => a + m.brotli, 0);
    console.log(`\nRozpad ${main.name} (raw ${fmt(main.raw)} B, brotli ${fmt(main.brotli)} B; brotli po skupinách = odhad, součet ${fmt(sumBr)} B):`);
    const gw = Math.max(...result.modules.map((m) => m.group.length));
    for (const m of result.modules) {
      console.log(`  ${m.group.padEnd(gw)}  ${fmt(m.raw).padStart(11)}  ${pct(m.raw, main.raw).padStart(7)}  ${fmt(m.brotli).padStart(10)}  ${pct(m.brotli, sumBr).padStart(7)}`);
    }
  }
}
