# Úkoly: Kontroly v CI dřív, než se kód dostane do produkce

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–F, rozhodnutí R1–R9). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [x] **T1 — Připnout Node** — README §C, R5
  - `.nvmrc` (obsah `24`), kořenový `package.json`: `"engines": { "node":
    "24.x" }`. Spustit `npm install` a commitnout změněný kořenový
    `package-lock.json`.
  - **Závislosti:** žádné.
  - **Akceptace:** `cat .nvmrc` vypíše `24`; `node -e
    "console.log(require('./package.json').engines.node)"` vypíše `24.x`;
    `npm ci` z kořene skončí kódem 0; `npm run typecheck && npm test` zelené.

- [x] **T2 — Skript kontroly vydání** — README §D, R6
  - `scripts/check-release.mjs` + kořenový skript `check:release`.
  - **Závislosti:** žádné.
  - **Akceptace:** `npm run check:release` → kód 0 na čistém stromu; tři
    negativní zkoušky z README (Verifikace body 2 a 3) vrátí kód 1 se
    srozumitelnou hláškou; po zkouškách `git status --short` neukazuje
    změny v `package.json` ani `CHANGELOG.md`; `npm run lint` bez chyb.

- [x] **T3 — Workflow `ci.yml`, konec `deploy.yml`** — README §A, R1–R4
  - Nový `.github/workflows/ci.yml` (joby `kontroly` a `e2e`), smazat
    `.github/workflows/deploy.yml`. `upstream-versions.yml` neměnit.
  - **Závislosti:** T1 (`node-version-file`), T2 (`check:release`).
  - **Akceptace:** lokálně projde posloupnost jobu `kontroly`
    (README, Verifikace bod 1) i `CI=1 npm run test:e2e -w jvf-viewer`;
    YAML je platný (`npx --yes yaml-lint .github/workflows/ci.yml` nebo
    `python3 -c "import yaml,sys; yaml.safe_load(open('.github/workflows/ci.yml'))"`);
    `ls .github/workflows` ukáže jen `ci.yml` a `upstream-versions.yml`;
    v `ci.yml` není řetězec `pages`.

- [x] **T4 — Smazat vnořené lockfily** — README §B, R8
  - `git rm jvf_parser/package-lock.json jvf_viewer/package-lock.json`.
  - **Závislosti:** T3 (job, který je používal, už neexistuje).
  - **Akceptace:** `git ls-files | grep -c package-lock.json` vrátí `1`;
    `npm ci && npm run build` z kořene skončí kódem 0.

- [x] **T5 — Dokumentace a ruční úkoly** — README §E, §F, R7
  - `CLAUDE.md` (sekce Nasazení + krok „ověřit zelené CI na `develop`"
    a `npm run check:release` v postupu vydání), `.opencode/commands/release.md`,
    `CHANGELOG.md` `[Unreleased]` → `### Změněno`, `tasks/rucni-ukoly.md`
    (položky M1–M3 doslova podle README §F).
  - **Závislosti:** T3.
  - **Akceptace:** `grep -n "check:release" CLAUDE.md
    .opencode/commands/release.md` najde oba soubory; `grep -in "github pages"
    CLAUDE.md .github -r` nic nenajde; `tasks/rucni-ukoly.md` obsahuje tři
    nové položky s odkazem na `ci-pred-nasazenim`.

- [x] **T6 — Ověření na GitHubu** — README, Verifikace bod 5
  - Pushnout větev zadání, otevřít pull request do `develop` (draft stačí)
    a počkat na doběh workflow „CI".
  - **Závislosti:** T1–T5.
  - **Akceptace:** `gh pr checks <číslo>` ukáže `kontroly` i `e2e` jako
    úspěšné. Selže-li e2e jen v CI (časování, chybějící závislost
    prohlížeče), opravit konfiguraci workflow, ne mazat testy; nestabilní
    test zapsat do resume s názvem a chybou. Workflow „Deploy jvf_viewer to
    GitHub Pages" se pro tento commit nespustil.

---

## Poznámky pro `/make-tasks`
- **Scope = `.github/workflows`, kořenové soubory, `scripts/check-release.mjs`,
  dokumentace.** Kód aplikace ani knihoven se nemění.
- **Ruční úkoly M1–M3 nedělat** — nastavení GitHubu a Vercelu je na
  uživateli; běžec je jen zapíše do `tasks/rucni-ukoly.md` a zmíní
  v závěrečném shrnutí.
- **`engines` mění verzi Node i na Vercelu** (čte ji z kořenového
  `package.json`). Zmínit to výslovně v resume T1 a v závěrečném shrnutí,
  ať uživatel zkontroluje první nasazení (M2).
- **Lint:** dnes 0 chyb a 65 varování; varování neřešit a CI jimi neshazovat
  (R4).
- **E2E v CI běží sériově** (`workers: 1`, `retries: 1` už jsou
  v `playwright.config.ts`); počítat s 5–10 minutami. Port 5173 musí být
  při lokální zkoušce volný — jiný dev server by Playwright použil místo
  vlastního.
- **Do `main` nezasahovat.** Workflow se na `main` poprvé spustí až při
  dalším vydání; to je v pořádku.
- Po každém úkolu: review → build/test → oprava → CHANGELOG + memory →
  resume do `../finished/T<N>.md` → commit (konvence `CLAUDE.md`).
