# Zadání: Kontroly v CI dřív, než se kód dostane do produkce

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Nález z revize architektury (2026-12-22). Jediný workflow s kontrolami běží
až **po** pushi do `main` — tedy ve chvíli, kdy Vercel už novou verzi sám
nasazuje. Červené testy produkci nezastaví, na `develop` ani na pull
requestech se nekontroluje nic, a lint a klikací (e2e) testy neběží v CI
vůbec. Tentýž workflow navíc po každém pushi do `main` úspěšně nasazuje
viewer na GitHub Pages, ačkoli produkce je na Vercelu (superjvf.cz).

Vedle toho chybí dvě pojistky, které se dnes dělají ručně: verze Node není
nikde připnutá (CI 20, lokálně 24, Vercel podle nastavení projektu) a nikdo
nekontroluje, že při vydání sedí pět verzí v `package.json`, nadpis
v `CHANGELOG.md` a tag.

**Výsledek:** každý pull request a každý push do `develop` i `main` projde
sestavením, typecheckem, unit testy, lintem, kontrolou generovaných typů,
kontrolou konzistence vydání a e2e testy. Nasazení na GitHub Pages
a zastaralé vnořené lockfily zmizí. Verze Node je připnutá na jednom místě.
Postup vydání v `CLAUDE.md` říká, že se do `main` merguje jen commit, který
na `develop` prošel CI.

## Ověřený předpoklad (load-bearing)

- **Workflow běží jen na `main`.** `.github/workflows/deploy.yml:3-5`
  (`on: push: branches: [main]`). Žádný `pull_request`, žádný `develop`.
- **Co kontroluje.** Job `test` (`deploy.yml:17-38`): `npm ci`,
  `npm run typecheck`, `npm test`, `npm run check:generated`. Bez sestavení,
  bez lintu, bez e2e. Node 20 (`:24`).
- **Nasazení na GitHub Pages.** Joby `build` a `deploy`
  (`deploy.yml:40-82`): `npm install` zvlášť v `jvf_parser` a `jvf_viewer`
  (`:54-64`), sestaví se jen parser a viewer, výsledek jde do Pages
  (`:70-81`). Posledních několik běhů na `main` skončilo úspěchem
  (`gh run list --workflow deploy.yml`), Pages se tedy opravdu publikují.
- **Zastaralé vnořené lockfily.** `jvf_parser/package-lock.json:3`
  a `jvf_viewer/package-lock.json:3` mají verzi `2026.4.30`; kořenový
  `package-lock.json` a všechny `package.json` mají `2026.12.9`. Používá je
  jen job `build` výše.
- **Druhý workflow nechat.** `.github/workflows/upstream-versions.yml`
  (týdenní hlídání nových verzí datových modelů) se nemění.
- **Kořenové skripty.** `package.json:18-27`: `build` (pět balíčků
  v pořadí typy → parser → topologie → CAD → viewer), `typecheck`, `test`
  (parser, topologie, CAD), `check:generated`, `lint` (`eslint .`).
- **Lint dnes projde.** `npm run lint` (2026-12-22, `develop`): 0 chyb,
  65 varování, návratový kód 0.
- **E2E.** `jvf_viewer/package.json:19` (`test:e2e` = `playwright test`),
  `@playwright/test` `^1.49.0` (`:35`). `jvf_viewer/playwright.config.ts`:
  pro `CI` už má `forbidOnly`, `retries: 1`, `workers: 1`, HTML report
  (`:20-23`), sám si pustí dev server na portu 5173 (`:30-35`) a na
  externích službách ČÚZK záměrně nezávisí (`:10-13`). Sada má 95 testů
  ve třech souborech (`e2e/smoke.spec.ts`, `measurement.spec.ts`,
  `line-symbols.spec.ts`), lokálně běží 1,5–2,5 minuty.
- **Knihovny se čtou ze složky `dist/`.** `jvf_parser/package.json:14-20`
  a obdobně ostatní (`main`/`exports` → `./dist/…`); `dist/` knihoven je
  zatím v gitu (`.gitignore:3-7`). CI má přesto před testy knihovny
  sestavit, aby testovalo aktuální zdroj — a aby fungovalo i po odbavení
  zadání `dist-mimo-git`.
- **Node není připnutý.** V repozitáři není `.nvmrc` ani `.node-version`,
  žádný `package.json` nemá `engines`. Lokálně `node -v` = `v24.14.1`.
  `jvf_parser/start-viewer.sh` volá `nvm use 22` a míří na neexistující
  cestu (mimo rozsah, řeší zadání s provozními drobnostmi).
- **Vercel.** `vercel.json:2-4`: `buildCommand: npm run build`,
  `installCommand: npm install --ignore-scripts=false`. Vercel nasazuje
  `main` sám a na výsledek GitHub Actions nečeká.
- **Verze a CHANGELOG.** Verzi má pět balíčků (`jvf_dtm_types`, `jvf_parser`,
  `jvf_topology`, `jvf_cad`, `jvf_viewer`, vždy `package.json:3`), kořen
  verzi nemá. `CHANGELOG.md:8` je `## [Unreleased]`, `:45` první vydaná
  sekce `## [2026.12.9] - 2026-12-09`. Tagy mají tvar `v2026.12.9`.
  Postup vydání: `CLAUDE.md`, sekce „Workflow nasazení nové verze"
  (`:19-34`); druhý popis je v `.opencode/commands/release.md`.

## Architektonické rozhodnutí

- **R1 — Jeden workflow `ci.yml`.** Spouští se na `pull_request`, na push
  do `develop` a `main` a na tagy `v*`. `deploy.yml` se smaže celý (jeho job
  `test` nahradí `ci.yml`, joby `build` a `deploy` na Pages se ruší).
- **R2 — Dva joby.** `kontroly`: `npm ci` → `npm run build` →
  `npm run typecheck` → `npm test` → `npm run lint` →
  `npm run check:generated` → `node scripts/check-release.mjs`.
  `e2e`: `npm ci` → sestavení knihoven (`npm run build`) →
  `npx playwright install --with-deps chromium` →
  `npm run test:e2e -w jvf-viewer`; při selhání nahrát
  `jvf_viewer/playwright-report` a `jvf_viewer/test-results` jako artefakt.
  Joby běží souběžně. `concurrency` podle větve s `cancel-in-progress`.
- **R3 — Sestavení před kontrolami.** `npm run build` je první krok po
  instalaci, aby typecheck vieweru i testy topologie a CAD běžely proti
  právě sestaveným knihovnám, ne proti tomu, co je náhodou v gitu.
- **R4 — Lint blokuje jen chybami.** Varování (dnes 65) CI neshazují;
  `--max-warnings` se nenastavuje. Úklid varování není součást zadání.
- **R5 — Node 24, připnutý na jednom místě.** `.nvmrc` s `24`, kořenový
  `package.json` dostane `"engines": { "node": "24.x" }` a CI používá
  `node-version-file: .nvmrc`. Důvod volby: je to verze, na které se dnes
  vyvíjí. Vercel čte `engines` z kořenového `package.json`; že tak opravdu
  sestavuje, ověří uživatel (ruční úkol M2).
- **R6 — Kontrola konzistence vydání skriptem.** `scripts/check-release.mjs`
  (čistý Node, bez závislostí) selže, když: (a) pět verzí v `package.json`
  není stejných; (b) verze balíčků v kořenovém `package-lock.json`
  neodpovídá; (c) první vydaná sekce `## [X] - RRRR-MM-DD` v `CHANGELOG.md`
  (první za `[Unreleased]`) nemá `X` rovné verzi; (d) běh je nad tagem
  (`GITHUB_REF_TYPE=tag`) a tag není `v` + verze. Mimo tag se bod (d)
  přeskakuje. Skript dostane kořenový skript `check:release`.
- **R7 — Pojistka před produkcí je „zelený `develop`".** Vydání se dělá
  lokálním merge `develop → main` a pushem, ne pull requestem, a Vercel na
  CI nečeká. Protože `main` je předek `develop`, má merge commit stejný
  obsah jako vydávaný commit na `develop`. Do postupu v `CLAUDE.md` se proto
  přidá krok: před merge ověřit, že CI pro vydávaný commit na `develop`
  skončilo úspěchem (`gh run list --branch develop --limit 1`). Tvrdé
  blokování (povinný check na `main`, čekání Vercelu) vyžaduje nastavení
  v GitHubu a Vercelu — to jsou ruční úkoly M1 a M3, běžec je nedělá.
- **R8 — Vnořené lockfily smazat.** `jvf_parser/package-lock.json`
  a `jvf_viewer/package-lock.json` po zrušení jobu `build` nikdo nepoužívá.
- **R9 — Mimo rozsah.** Přechod Vercelu na `npm ci`, hlavičky mezipaměti,
  `start-viewer.sh`, společný základ `tsconfig`, unit testy vieweru, úklid
  varování lintu, vyřazení `dist/` z gitu (samostatné zadání `dist-mimo-git`,
  které na toto navazuje).

## Implementace

### A. Workflow

- Nový `.github/workflows/ci.yml` podle R1–R4. `actions/checkout@v4`,
  `actions/setup-node@v4` s `node-version-file: .nvmrc`, `cache: npm`,
  `cache-dependency-path: package-lock.json`. `permissions: contents: read`.
  U `e2e` nastavit `timeout-minutes: 20`.
- Smazat `.github/workflows/deploy.yml`.

### B. Úklid

- Smazat `jvf_parser/package-lock.json` a `jvf_viewer/package-lock.json`
  (R8). Ověřit, že `npm ci` z kořene dál funguje.

### C. Node

- `.nvmrc`, `engines` v kořenovém `package.json` (R5). Po úpravě
  `package.json` spustit `npm install`, aby se srovnal kořenový lockfile,
  a commitnout ho.

### D. Kontrola vydání

- `scripts/check-release.mjs` (R6) + skript `check:release` v kořenovém
  `package.json`. Chybová hláška česky a konkrétní (který soubor, jaká
  hodnota, jaká se čekala).

### E. Dokumentace

- `CLAUDE.md`, sekce „Nasazení": popsat `ci.yml`, co kontroluje a kdy běží;
  do „Workflow nasazení nové verze" doplnit krok z R7 a zmínku
  o `npm run check:release`; odstranit případné zmínky o GitHub Pages.
- `.opencode/commands/release.md`: stejný krok (ověřit zelené CI na
  `develop`, `npm run check:release`).
- `CHANGELOG.md`: změna se netýká uživatelů aplikace. Do `[Unreleased]`
  → `### Změněno` jeden řádek „Interní: kontroly v CI na pull requestech
  a větvi develop" (stejný styl jako dřívější „Interní údržba").
- `jvf_viewer/src/ui/infoModal.ts` se nemění (žádná změna funkcí aplikace).

### F. Ruční úkoly pro uživatele (běžec je jen zapíše)

Zapsat do `tasks/rucni-ukoly.md` jako nové položky s odkazem na toto zadání:

- **M1 — GitHub Pages:** v nastavení repozitáře (Settings → Pages) vypnout
  publikování; stará stránka jinak zůstane viset ve stavu posledního
  nasazení.
- **M2 — Node ve Vercelu:** v projektu Vercelu (Settings → General →
  Node.js Version) ověřit, že odpovídá `24.x`, a po prvním nasazení
  zkontrolovat v logu sestavení skutečnou verzi.
- **M3 — Tvrdá pojistka (volitelné):** buď v GitHubu ochrana větve `main`
  s povinným checkem `kontroly` a `e2e` (pak se vydání musí dělat pull
  requestem `develop → main`), nebo ve Vercelu vypnout automatické nasazení
  `main` a nasazovat až po zeleném CI. Rozhodnutí je na uživateli; bez něj
  platí měkké pravidlo R7.

## Verifikace (end-to-end)

1. Lokálně přesně kroky jobu `kontroly`: `npm ci && npm run build &&
   npm run typecheck && npm test && npm run lint && npm run check:generated
   && npm run check:release` — vše s návratovým kódem 0.
2. `npm run check:release` negativně: dočasně změnit verzi v jednom
   `package.json` → skript skončí kódem 1 a napíše, který balíček nesedí;
   dočasně přepsat nadpis v `CHANGELOG.md` → kód 1. Změny vrátit.
3. `GITHUB_REF_TYPE=tag GITHUB_REF_NAME=v0.0.1 npm run check:release`
   → kód 1; s `GITHUB_REF_NAME=v<aktuální verze>` → kód 0.
4. Lokálně `CI=1 npm run test:e2e -w jvf-viewer` (po uvolnění portu 5173)
   — sada projde.
5. Po pushi větve a otevření pull requestu do `develop`: v GitHubu běží
   workflow „CI" se dvěma joby a oba skončí úspěchem
   (`gh pr checks <číslo>`). Workflow „Deploy jvf_viewer to GitHub Pages"
   se už nespouští.
6. `git ls-files | grep -c package-lock.json` vrátí `1`.
