#!/usr/bin/env node
/**
 * Kontrola konzistence vydání (CalVer `YYYY.M.D`, viz CLAUDE.md „Verzování").
 *
 * Selže (kód 1), když:
 *  (a) pět workspace balíčků nemá v `package.json` stejnou verzi,
 *  (b) kořenový `package-lock.json` má u některého balíčku jinou verzi,
 *  (c) první vydaná sekce `## [X] - RRRR-MM-DD` v `CHANGELOG.md` (první za
 *      `[Unreleased]`) nemá `X` rovné verzi balíčků,
 *  (d) běh je nad tagem (`GITHUB_REF_TYPE=tag`) a tag není `v` + verze.
 *      Mimo tag se (d) přeskakuje.
 *
 * Bez závislostí, spouští se z kořene: `npm run check:release`.
 */
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const WORKSPACES = ['jvf_dtm_types', 'jvf_parser', 'jvf_topology', 'jvf_cad', 'jvf_viewer'];

const readJson = (rel) => JSON.parse(readFileSync(join(ROOT, rel), 'utf8'));
const errors = [];

// (a) verze balíčků
const versions = WORKSPACES.map((ws) => ({ ws, version: readJson(`${ws}/package.json`).version }));
const version = versions[0].version;
for (const { ws, version: v } of versions) {
  if (v !== version) {
    errors.push(`${ws}/package.json má verzi „${v}", čekala se „${version}" (jako ${versions[0].ws}).`);
  }
}

// (b) kořenový lockfile
const lock = readJson('package-lock.json');
for (const ws of WORKSPACES) {
  const v = lock.packages?.[ws]?.version;
  if (v !== version) {
    errors.push(
      `package-lock.json má u „${ws}" verzi „${v ?? '(chybí)'}", čekala se „${version}" — spusťte npm install.`
    );
  }
}

// (c) první vydaná sekce CHANGELOGu
const headings = [...readFileSync(join(ROOT, 'CHANGELOG.md'), 'utf8').matchAll(/^## \[([^\]]+)\](.*)$/gm)];
const released = headings.find((m) => m[1].toLowerCase() !== 'unreleased');
if (!released) {
  errors.push('CHANGELOG.md nemá žádnou vydanou sekci „## [verze] - RRRR-MM-DD".');
} else {
  if (released[1] !== version) {
    errors.push(`CHANGELOG.md: první vydaná sekce je „[${released[1]}]", čekala se „[${version}]".`);
  }
  if (!/^ - \d{4}-\d{2}-\d{2}\s*$/.test(released[2])) {
    errors.push(`CHANGELOG.md: nadpis „## [${released[1]}]${released[2]}" nemá tvar „## [verze] - RRRR-MM-DD".`);
  }
}

// (d) tag
if (process.env.GITHUB_REF_TYPE === 'tag') {
  const tag = process.env.GITHUB_REF_NAME ?? '';
  if (tag !== `v${version}`) {
    errors.push(`Tag „${tag}" neodpovídá verzi balíčků — čekal se „v${version}".`);
  }
}

if (errors.length > 0) {
  console.error(`Kontrola vydání selhala (${errors.length}):`);
  for (const e of errors) console.error(`  - ${e}`);
  process.exit(1);
}
console.log(`Kontrola vydání v pořádku: verze ${version} v 5 balíčcích, lockfilu a CHANGELOG.md.`);
