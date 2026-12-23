# Úkoly: Sestavené knihovny (`dist/`) pryč z gitu

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–D, rozhodnutí R1–R8). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

**Předpoklad:** zadání `ci-pred-nasazenim` je hotové (existuje
`.github/workflows/ci.yml`). Není-li, toto zadání nezačínat.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [x] **T1 — `build:libs` a rychlé opakované sestavení** — README §A, R2, R5
  - Kořenový `package.json`: `build:libs` (typy → parser → topologie → CAD),
    `build` přepsat na `npm run build:libs && npm run build -w jvf-viewer`.
  - `tsconfig.json` čtyř knihoven: `"incremental": true`,
    `"tsBuildInfoFile": "./dist/tsconfig.tsbuildinfo"`.
  - Změřit `time npm run build:libs` třikrát: před změnou `tsconfig`
    (přes původní příkazy), po změně poprvé, po změně podruhé beze změn
    zdrojů. Časy zapsat do resume.
  - **Závislosti:** žádné.
  - **Akceptace:** `npm run build:libs` a `npm run build` skončí kódem 0;
    `git status --short` po sestavení neukazuje `tsconfig.tsbuildinfo`
    mimo `dist/`; `npm run typecheck && npm test` zelené. `dist/` je v tomto
    kroku pořád v gitu — změny v něm, které sestavení vyvolá, commitnout
    spolu s úkolem.

- [ ] **T2 — Automatické sestavení před použitím** — README §A, R3, R4, R6
  - Kořenový `package.json`: `prepare`, `pretypecheck`, `pretest`
    (všechny `npm run build:libs`), `clean:libs` (Node `fs.rmSync` nad
    čtyřmi `dist/`).
  - `jvf_viewer/package.json`: `predev` (`npm run build:libs --prefix ..`).
  - **Závislosti:** T1.
  - **Akceptace:** `npm run clean:libs && npm run typecheck` → kód 0
    a `jvf_parser/dist/index.js` znovu existuje; `npm run clean:libs &&
    npm test` → zelené; `npm run clean:libs`, pak v `jvf_viewer` `npm run dev`
    → server naběhne a `curl -s -o /dev/null -w '%{http_code}'
    http://localhost:<port>/` vrátí `200`; `npm install` z kořene skončí
    kódem 0 a nechá `dist/` sestavený. Po zkouškách obnovit commitnutý stav
    `dist/` (`git status --short` bez smazaných souborů v `dist/`).

- [ ] **T3 — Vyřadit `dist/` z gitu** — README §B, R7
  - `git rm -r --cached` čtyř složek `dist/`; z `.gitignore` smazat řádky
    s komentářem „Keep workspace package dists…" a čtyřmi výjimkami.
    Samostatný commit jen s tímto.
  - **Závislosti:** T2.
  - **Akceptace:** `git ls-files | grep -c '/dist/'` vrátí `0`;
    `git check-ignore jvf_parser/dist/index.js` vypíše cestu (je ignorovaná);
    soubory na disku zůstaly (`ls jvf_parser/dist/index.js`);
    `git status --short` je po commitu čistý i po `npm run build:libs`.

- [ ] **T4 — Ověření čistým klonem** — README, Verifikace body 1–7 a 9
  - Projít body 1–7 v dočasném klonu mimo repozitář, klon nakonec smazat.
    Najde-li se závada, opravit ji v pracovním stromu, commitnout a klon
    založit znovu.
  - **Závislosti:** T3.
  - **Akceptace:** všech sedm bodů projde podle očekávání uvedeného
    v README; do resume zapsat skutečné výstupy klíčových příkazů (počet
    testů, návratové kódy) a čas `npm ci` včetně `prepare`.

- [ ] **T5 — CI a dokumentace** — README §C, §D
  - `.github/workflows/ci.yml`: v jobu `e2e` vypustit samostatný krok
    sestavení knihoven (udělá ho `prepare` a `predev`); job `kontroly`
    beze změny.
  - `CLAUDE.md` (kde `dist/` vzniká, `build:libs`, `clean:libs`, co udělat
    po změně zdroje knihovny za běhu dev serveru), `CHANGELOG.md`
    `[Unreleased]` → `### Změněno`.
  - **Závislosti:** T4.
  - **Akceptace:** `grep -n "build:libs" CLAUDE.md` něco najde;
    `grep -n "Keep workspace package dists" -r . --include=.gitignore`
    nic nenajde; po pushi větve a otevření pull requestu do `develop`
    ukáže `gh pr checks <číslo>` joby `kontroly` i `e2e` jako úspěšné.

---

## Poznámky pro `/make-tasks`
- **Pořadí je podstatné:** nejdřív automatické sestavení (T1–T2), teprve pak
  vyřazení z gitu (T3). Opačně by mezikrok nechal repozitář nefunkční.
- **Ověřovat v čistém klonu, ne v pracovním stromu.** `git rm --cached`
  nechává soubory na disku, takže v pracovním stromu „funguje všechno"
  i tehdy, když by čistý klon selhal.
- **Po sloučení zmizí `dist/` i z ostatních pracovních kopií.** Commit, který
  soubory z gitu odebírá, je při `git pull` / přepnutí větve smaže i z disku
  v hlavním checkoutu a v ostatních worktree. Tam pak stačí `npm install`
  nebo `npm run build:libs`. Uvést to výslovně v závěrečném shrnutí
  a v `CLAUDE.md`.
- **Vercel:** `prepare` poběží i při instalaci na Vercelu
  (`installCommand` má `--ignore-scripts=false`) a knihovny se tam sestaví
  dvakrát. Je to záměr (R3); neřešit výjimkami pro prostředí.
- **`tsc` nemaže staré soubory.** Zbylý `jvf_parser/dist/udm-2.1.1/styles.js`
  zmizí až po `npm run clean:libs`; v čistém klonu nevznikne vůbec.
- **`scripts/diagnose.mjs` a `scripts/compare-topology.mjs`** importují
  `dist/` přímo — neupravovat, jen počítat s tím, že vyžadují sestavené
  knihovny.
- **Port 5173** musí být při e2e zkoušce volný; běžící dev server z jiného
  worktree by Playwright použil místo vlastního a ověření by nic neřeklo.
- Po každém úkolu: review → build/test → oprava → CHANGELOG + memory →
  resume do `../finished/T<N>.md` → commit (konvence `CLAUDE.md`). Nikdy
  nezasahovat do `main`.
