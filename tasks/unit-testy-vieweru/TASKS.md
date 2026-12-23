# Úkoly: Unit testy vieweru (Vitest) a vytažení čisté logiky

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–E, rozhodnutí R1–R7). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [x] **T1 — Vitest ve vieweru a zapojení do `npm test`** — README §A, R1/R2/R3
  - `vitest` do `devDependencies`, skripty `test` / `test:watch`,
    `vitest.config.ts` s `include: ['src/**/*.test.ts']`, kořenový
    `package.json:20`, `npm install` (lockfile). Jeden první test
    (`src/util/text.test.ts`), aby běh nebyl prázdný.
  - **Závislosti:** žádné.
  - **Akceptace:** `npm run build && npm test` v kořeni zelené a výpis
    obsahuje běh `jvf-viewer`; `npm run test -w jvf-viewer` nespustí nic
    z `e2e/`; `npm run typecheck && npm run lint` zelené; `git status`
    ukazuje změnu `package-lock.json` jen o Vitest pro viewer.

- [x] **T2 — Testy stavových modulů: viditelnost, změnové věty, filtr** — README §B, R5/R6
  - `layerVisibility.test.ts`, `changesetToggle.test.ts`,
    `featureFilter.test.ts` (včetně `matchesFeatureFilter`,
    `filterDtmForExport`, `countFilteredRecords`).
  - **Závislosti:** T1.
  - **Akceptace:** testy zelené; každý exportovaný `set*` / `toggle*` /
    `reset*` má aspoň jeden test stavu **a** jeden test oznámení posluchačům;
    žádná změna v `src/state/*.ts` mimo testy.

- [x] **T3 — Testy projektů, klíčů záznamů a režimů aplikace** — README §B (povinné případy)
  - `projects.test.ts`, `zaznamId.test.ts`, `attributeIndex.test.ts`,
    `contentParts.test.ts`, `appModeIds.test.ts`, `appMode.test.ts`.
  - **Závislosti:** T1.
  - **Akceptace:** testy zelené; pokryté povinné případy z README §B
    (klíče s jedním a dvěma projekty, `MAX_PROJECTS`, `appModeFromPath`
    včetně `/jzm`); žádná změna produkčního kódu.

- [x] **T4 — Testy hotových čistých modulů** — README §C
  - `measureMath.test.ts`, `text.test.ts` (rozšířit), `zip.test.ts`,
    `analytics.test.ts` (jen `sizeBucket`, `extentProps`,
    `shouldEnableAnalytics`).
  - Pokud import `analytics.ts` v Node selže na vedlejším efektu, vytáhnout
    tyto tři funkce do `analyticsMath.ts` podle R4 a zapsat do resume.
  - **Závislosti:** T1.
  - **Akceptace:** testy zelené; `measureMath` má test na každou z 12
    exportovaných funkcí.

- [x] **T5 — Vytáhnout výpočty stylů (`map/styleMath.ts`)** — README §D1, R4
  - **Závislosti:** T1.
  - **Akceptace:** `jvfLayers.ts` funkce importuje, vlastní kopie nemá;
    testy `styleMath.test.ts` zelené (hranice `HIDE_ICON_RESOLUTION`,
    `resolution <= 0`, minimum 1 px / 2 px); e2e testy symbolů a čar
    (`e2e/line-symbols.spec.ts`, legenda) zelené.

- [ ] **T6 — Vytáhnout logiku Přehledu prvků (`state/featureListLogic.ts`)** — README §D2, R4
  - **Závislosti:** T1.
  - **Akceptace:** `featuresPanel.ts` funkce importuje; testy zelené
    (výšky z 2D i 3D geometrií, plocha s dvojí geometrií, hledání bez
    diakritiky podle dnešní normalizace, úrovně včetně záznamu bez úrovně);
    e2e testy Přehledu prvků zelené.

- [ ] **T7 — Parser changelogu s testy** — README §D3, R4
  - **Závislosti:** T1.
  - **Akceptace:** `parseChangelog` exportovaná a testovaná na vzorovém
    markdownu; test ověří, že skutečný `CHANGELOG.md` z kořene se rozparsuje
    na ≥ 5 verzí a první vydaná má tvar `[YYYY.M.D] - YYYY-MM-DD`;
    e2e test „Historie verzí" / stránky `/about` zelený.

- [ ] **T8 — Převody souřadnic scény a parsování parcel** — README §D4, §D5, R4
  - `viewer3d/sceneCoords.ts`, `map/parcelParse.ts`; původní exporty zůstávají
    (obálky), volající se nemění.
  - **Závislosti:** T1.
  - **Akceptace:** testy zelené (převod tam a zpět, převýšení 0); e2e testy
    měření ve 3D a dotazu na parcelu zelené; `git grep -n "sjtskToScene\|sceneToSjtsk"`
    ukazuje stejné volající jako před úkolem.

- [ ] **T9 — Dokumentace a závěrečné ověření** — README §E + Verifikace
  - `CLAUDE.md` (testy vieweru, pravidlo pro novou logiku). Celá e2e sada,
    kontrola bundlu.
  - **Závislosti:** T2–T8.
  - **Akceptace:** všechny body sekce „Verifikace" README splněné, počty
    testů uvedené v resume.

---

## Poznámky pro `/make-tasks`
- **Žádná změna chování.** Vytažení je přesun; když test odhalí chybu,
  neopravuj ji — zapiš do resume a nahlas v souhrnu zadání (R5).
- **`include` ve `vitest.config.ts` je povinné** — bez něj Vitest sebere
  Playwright testy z `e2e/` a spadne.
- Testy vieweru potřebují sestavené knihovny (`npm run build` v kořeni) —
  stejně jako testy topologie a CAD. Pokud zadání `dist-mimo-git` (#18) už
  proběhlo, drž se jeho způsobu (build před testy / alias na `src`).
- Stavové moduly jsou singletony → `beforeEach` s `reset*()` (R6), jinak se
  testy ovlivňují navzájem.
- Nepřidávej `jsdom` (R1). Funkce, která potřebuje DOM, do tohoto zadání
  nepatří.
- Úkoly T2–T8 jsou na sobě nezávislé — lze je odbavit v libovolném pořadí,
  každý samostatným commitem.
- `CHANGELOG.md` se nemění; `infoModal.ts` také ne.
- Po každém úkolu: review → typecheck / lint / `npm test` / dotčené e2e →
  oprava → resume do `../finished/T<N>.md` → commit. Nikdy nezasahovat do `main`.
