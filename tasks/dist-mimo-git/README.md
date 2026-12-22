# Zadání: Sestavené knihovny (`dist/`) pryč z gitu

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.
> **Navazuje na zadání `ci-pred-nasazenim`** — to musí být hotové dřív.

## Kontext

Nález z revize architektury (2026-12-22). Čtyři knihovny (`jvf_dtm_types`,
`jvf_parser`, `jvf_topology`, `jvf_cad`) mají sestavený výstup `dist/`
uložený v gitu. Viewer, testy topologie a CAD i pomocné skripty čtou
knihovny právě z `dist/`. Důsledky:

- Kdo změní zdroj knihovny a zapomene ji sestavit a `dist/` commitnout,
  nechá viewer i testy ostatních balíčků běžet proti staré verzi. Už se to
  stalo: v gitu je `jvf_parser/dist/udm-2.1.1/styles.js`, jehož zdroj
  neexistuje.
- Každá změna knihovny dělá dvojí diff (zdroj + `dist/`) a konflikty při
  rebase.
- Komentář v `.gitignore`, že `dist/` musí být v gitu kvůli Vercelu, už
  neplatí — Vercel všechny knihovny sestavuje sám.

**Výsledek:** `dist/` knihoven není v gitu. Čistý klon je po `npm ci`
připravený: běží dev server, typecheck, testy, e2e i sestavení pro Vercel.
Souhrnné příkazy z kořene (`typecheck`, `test`) a dev server vieweru si
knihovny před spuštěním samy sestaví, takže nemohou běžet proti starému
výstupu.

## Ověřený předpoklad (load-bearing)

- **`dist/` knihoven je v gitu záměrně.** `.gitignore:2` ignoruje `dist/`,
  `:3-7` čtyři složky knihoven vrací zpět s komentářem „Keep workspace
  package dists for Vercel build". V gitu je 174 souborů: `jvf_parser` 126,
  `jvf_topology` 22, `jvf_cad` 18, `jvf_dtm_types` 8
  (`git ls-files jvf_dtm_types/dist jvf_parser/dist jvf_topology/dist
  jvf_cad/dist | wc -l`).
- **Mapy se necommitují.** `.gitignore:9-10` ignoruje `*.js.map`
  a `*.d.ts.map`, takže commitnutý `dist/` je bez nich — odtud varování
  Vite „Failed to load source map" při běhu dev serveru z čistého checkoutu.
- **Rozchod se zdrojem.** `jvf_parser/dist/udm-2.1.1/styles.js` a `.d.ts`
  jsou v gitu, ale `jvf_parser/src/udm-2.1.1/` obsahuje jen `attributes.ts`,
  `parser.ts`, `types.ts` a `generated/`.
- **Balíčky míří na `dist/`.** `jvf_dtm_types/package.json:14-20`,
  `jvf_parser/package.json:14-20`, `jvf_cad/package.json:14-20`
  (`./dist/index.js`), `jvf_topology/package.json:14-20`
  (`./dist/1.4.3/index.js`). Vzájemné závislosti jsou `file:../…`
  (např. `jvf_parser/package.json:43`, `jvf_topology/package.json:29,33`,
  `jvf_cad/package.json:29-30`, `jvf_viewer/package.json:26-28`).
- **Kdo `dist/` čte.**
  - Viewer: importy `jvf-parser`, `jvf-topology`, `jvf-cad`
    (`jvf_viewer/src/main.ts:9` aj.); `jvf_viewer/tsconfig.json` nemá
    `paths` ani `references`, `vite.config.ts:66-69` jen vyjímá balíčky
    z předkompilace závislostí. Typecheck i dev server tedy potřebují
    `dist/`.
  - Testy: `jvf_topology/tests/1.4.3/topology/pairs-integrity.test.ts:8`,
    `fixture-layer1.test.ts:10`, `tests/zxml/runall-zxml.test.ts:8`
    a `jvf_cad/tests/export.test.ts:4` importují `jvf-parser`. Žádný balíček
    nemá `vitest.config.*`, rozlišení jde přes `exports`.
  - Skripty: `scripts/diagnose.mjs:7-8` a `scripts/compare-topology.mjs:15-16`
    importují přímo `../jvf_parser/dist/…` a `../jvf_topology/dist/…`.
- **Sestavení knihoven.** Každá má `"build": "tsc"` (`package.json:23`),
  `tsconfig.json` s `outDir: ./dist`, `rootDir: ./src`, bez `incremental`
  a bez `composite` (`jvf_parser/tsconfig.json:7-8`, ostatní tři jsou shodné
  kopie). `tsc` staré soubory z `dist/` nemaže.
- **Kořenové skripty.** `package.json:18` (`build`: typy → parser →
  topologie → CAD → viewer), `:19` (`typecheck`), `:20` (`test`: parser,
  topologie, CAD). Žádný `prepare`, `pre*` ani `build:libs`.
- **Viewer.** `jvf_viewer/package.json:15-19`: `dev` = `vite`, `build` =
  `tsc && vite build`, `test:e2e` = `playwright test`.
  `jvf_viewer/playwright.config.ts:30-35` pouští `npm run dev` jako
  `webServer`.
- **Vercel.** `vercel.json:2-4`: `buildCommand: npm run build` (sestaví
  všechny knihovny v pořadí), `installCommand: npm install
  --ignore-scripts=false` (skripty balíčků při instalaci běží).
- **Lint `dist/` ignoruje.** `eslint.config.mjs:10`.
- **`check:generated` se `dist/` netýká.** `package.json:24` porovnává jen
  `jvf_parser/src/*/generated/*.ts`.

## Architektonické rozhodnutí

- **R1 — Zůstat u „knihovny se před použitím sestaví".** Balíčky dál míří
  na `dist/`; mění se jen to, že `dist/` vzniká sestavením, ne z gitu.
  Zamítnutá varianta „`exports` na `src` pro vývoj": viewer by typecheckoval
  zdroje knihoven pod vlastním, odlišným `tsconfig` (jiné přísnostní volby,
  `noUnusedLocals`), a rozlišení by se muselo nastavit čtyřikrát jinak
  (tsc, Vite, Vitest, čisté Node skripty `scripts/*.mjs`). Projektové
  reference TypeScriptu (`tsc -b`) jsou čistší cíl, ale větší zásah — mimo
  rozsah, lze navázat později.
- **R2 — Skript `build:libs`.** Kořenový `build:libs` sestaví čtyři knihovny
  v pořadí typy → parser → topologie → CAD. Kořenový `build` se přepíše na
  `npm run build:libs && npm run build -w jvf-viewer` (jedno místo s pořadím).
- **R3 — Čistý klon je připravený po instalaci.** Kořenový skript `prepare`
  spustí `build:libs`. `npm ci` i `npm install` tak nechají `dist/`
  sestavený — v novém klonu, v novém worktree i na Vercelu (tam se knihovny
  sestaví dvakrát, při instalaci a při `npm run build`; je to pár sekund
  a nevadí to).
- **R4 — Souhrnné příkazy nemohou běžet proti starému výstupu.** Kořenové
  `pretypecheck` a `pretest` spustí `build:libs`. Viewer dostane `predev`
  (spustí `build:libs` z kořene), takže dev server i e2e testy (které dev
  server pouštějí) začínají s čerstvými knihovnami.
- **R5 — Rychlé opakované sestavení.** Do `tsconfig.json` čtyř knihoven
  přidat `"incremental": true` (soubor `tsconfig.tsbuildinfo` v `dist/`,
  tedy mimo git), aby opakované `build:libs` beze změn trvalo jednotky
  sekund. Čas před a po změřit a zapsat do resume.
- **R6 — Úklid zastaralých výstupů.** Kořenový skript `clean:libs` smaže
  `dist/` čtyř knihoven (Node `fs.rmSync`, ne `rm -rf`, kvůli přenositelnosti).
  Do běžného toku se nezapojuje; slouží při ověřování a když v `dist/`
  zůstanou soubory bez zdroje.
- **R7 — `.gitignore`.** Smazat řádky `:3-7` (komentář a čtyři výjimky).
  Pravidlo `dist/` pak pokryje vše. Řádky s mapami (`:9-10`) zůstávají.
- **R8 — Mimo rozsah.** Projektové reference, sledování změn knihoven za
  běhu dev serveru (`tsc -w`), přechod Vercelu na `npm ci`, přepis
  `scripts/diagnose.mjs` a `compare-topology.mjs` (fungují dál, jen
  vyžadují sestavené knihovny).

## Implementace

### A. Skripty a konfigurace

- Kořenový `package.json`: `build:libs`, upravený `build`, `prepare`,
  `pretypecheck`, `pretest`, `clean:libs` (R2–R4, R6).
- `jvf_viewer/package.json`: `predev` (R4). Volat kořenový skript tak, aby
  fungoval i při spuštění z `jvf_viewer/` (`npm run build:libs --prefix ..`).
- `tsconfig.json` čtyř knihoven: `incremental` (R5).

### B. Vyřazení z gitu

- `git rm -r --cached jvf_dtm_types/dist jvf_parser/dist jvf_topology/dist
  jvf_cad/dist` (soubory na disku zůstanou), úprava `.gitignore` (R7).
- Jeden samostatný commit, aby šel velký diff snadno přeskočit při čtení
  historie.

### C. CI

- `.github/workflows/ci.yml` (ze zadání `ci-pred-nasazenim`): po `npm ci` je
  `dist/` hotový díky `prepare`. Výslovný krok `npm run build` v jobu
  `kontroly` ponechat (ověřuje i sestavení vieweru); v jobu `e2e` lze krok
  sestavení knihoven vypustit, protože ho udělá `prepare` a `predev`.

### D. Dokumentace

- `CLAUDE.md`: do sekce o struktuře / závislostech mezi balíčky doplnit, že
  `dist/` knihoven není v gitu, vzniká při `npm ci` / `npm install`
  (`prepare`) a před `typecheck`, `test` a `dev`; po změně zdroje knihovny
  za běhu dev serveru je potřeba `npm run build:libs`. Zmínit `clean:libs`.
- `CHANGELOG.md` `[Unreleased]` → `### Změněno`: jeden řádek „Interní:
  sestavené knihovny nejsou v repozitáři".
- `jvf_viewer/src/ui/infoModal.ts` se nemění.

## Verifikace (end-to-end)

Ověřuje se **simulací čistého klonu**, ne v pracovním stromu (tam `dist/`
na disku zůstává a chybu by zakryl).

1. `git clone --no-hardlinks . "$CLAUDE_JOB_DIR/tmp/klon"` (nebo jiný dočasný
   adresář mimo repozitář), v klonu přepnout na větev zadání.
   `git ls-files | grep -c '/dist/'` → `0`; `ls jvf_parser/dist` → neexistuje.
2. V klonu `npm ci` → po doběhu existují `jvf_dtm_types/dist/index.js`,
   `jvf_parser/dist/index.js`, `jvf_topology/dist/1.4.3/index.js`,
   `jvf_cad/dist/index.js`.
3. V klonu `npm run typecheck && npm test && npm run lint` → kód 0.
4. V klonu `npm run clean:libs && npm run typecheck` → kód 0 (knihovny si
   `pretypecheck` sestaví sám).
5. V klonu simulace Vercelu: `npm run clean:libs && rm -rf node_modules &&
   npm install --ignore-scripts=false && VITE_RELEASE_BUILD=1 npm run build`
   → kód 0, existuje `jvf_viewer/dist/index.html`.
6. V klonu `npm run clean:libs && CI=1 npm run test:e2e -w jvf-viewer`
   → sada projde (dev server si knihovny sestaví přes `predev`). Port 5173
   musí být volný.
7. `jvf_parser/dist/udm-2.1.1/styles.js` v klonu po sestavení neexistuje.
8. Po pushi větve: workflow „CI" na pull requestu skončí úspěchem
   (`gh pr checks <číslo>`).
9. Dočasný klon smazat.
