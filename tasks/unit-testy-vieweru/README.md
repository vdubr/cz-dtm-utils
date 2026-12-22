# Zadání: Unit testy vieweru (Vitest) a vytažení čisté logiky

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Viewer (`jvf_viewer`, ~18 tisíc řádků) nemá žádné unit testy — jen Playwright
e2e (88+ testů, ~1,5 min, občas nestabilní pod zátěží). Knihovny (parser,
topologie, CAD) Vitest mají a kořenový `npm test` je spouští; viewer v něm
chybí.

Revize architektury (2026-12-22) navrhla tři refaktory vieweru
(`stav-zobrazeni-a-smer-zavislosti`, `synchronizace-zobrazeni`,
`rozdeleni-velkych-modulu`). Všechny přesouvají logiku mezi moduly a mají
být **beze změny chování**. Bez rychlých testů čisté logiky by jedinou
pojistkou byla pomalá e2e sada. Toto zadání proto refaktorům **předchází**:
zavede Vitest ve vieweru, pokryje stavové moduly a vytáhne čistou logiku
uvězněnou v modulech, které v Node nejdou ani naimportovat.

**Výsledek:** `npm test` v kořeni spouští i testy vieweru (řádově sekundy),
stavové moduly a vytažené čisté funkce mají testy, chování aplikace se
nezměnilo.

## Ověřený předpoklad (load-bearing)

Cesty relativní ke kořeni repozitáře, řádky platí pro `develop` `f6a3c5b`.

- **Viewer nemá Vitest.** `jvf_viewer/package.json:14-21` má skripty `dev`,
  `build`, `preview`, `typecheck`, `test:e2e`, `test:e2e:ui` — žádný `test`;
  v `devDependencies` (`:34-40`) Vitest není. Knihovny ho mají:
  `jvf_parser/package.json:24,39` (`"test": "vitest run"`, `vitest ^1.0.0`),
  stejně `jvf_topology` a `jvf_cad`. Žádný balíček nemá `vitest.config.*`.
- **Kořenový `npm test` viewer vynechává:** `package.json:20`
  (`test -w jvf-parser && test -w jvf-topology && test -w jvf-cad`).
- **Past s e2e soubory:** `npx vitest run` ve `jvf_viewer` bez konfigurace
  sebere `e2e/*.spec.ts` (Playwright) a spadne — ověřeno při rebase
  2026-12-09. Vitest proto **musí** mít `include` omezené na `src/`.
- **`tsconfig` vieweru** (`jvf_viewer/tsconfig.json`) zahrnuje `src/**/*`
  a má `noUnusedLocals` / `noUnusedParameters` — testy v `src/` se budou
  typově kontrolovat.
- **Knihovny se berou z `dist`:** `jvf_viewer/package.json:26-28`
  (`file:../jvf_parser` …). Stavové moduly importují `jvf-parser`
  (`src/state/appMode.ts:22-33`), takže testy vieweru potřebují sestavené
  knihovny — stejně jako dnešní testy topologie a CAD.
- **Stavové moduly jsou čisté** (žádný přístup k DOM při načtení modulu;
  ověřeno hledáním `document.` / `window.` / `localStorage` na úrovni modulu):
  - `src/state/layerVisibility.ts` (46 ř.) — `isLayerVisible`,
    `setLayerVisible`, `toggleLayerVisible`, `resetLayerVisibility`,
    `subscribeLayerVisibility`.
  - `src/state/changesetToggle.ts` (102 ř.) — `isChangesetZapis`,
    `isShowZapis`, `setShowZapis`, `setChangesetFlags`,
    `shouldHighlightZapis`, `subscribeChangesetToggle`.
  - `src/state/featureFilter.ts` (254 ř.) — úrovně, projekty, obsahové
    části, filtr atributu, `matchesFeatureFilter` (`:198`),
    `filterDtmForExport` (`:215`), `countFilteredRecords` (`:226`),
    `resetFeatureFilter`, `subscribeFeatureFilter`.
  - `src/state/projects.ts` — `addProject` (`:94`, limit `MAX_PROJECTS`),
    `removeProject`, `clearProjects`, `resolveLayerKey` (`:150`),
    `isMultiProject`.
  - `src/state/zaznamId.ts` — `featureRefKey`, `findZaznamByRef`,
    `dtmIdOf`, `resolveZaznamId` (`:111`, klíč závisí na `isMultiProject()`).
  - `src/state/attributeIndex.ts`, `src/state/contentParts.ts`
    (`compareContentParts`), `src/state/appModeIds.ts`
    (`normalizeAppModeId`).
  - `src/state/appMode.ts` — `appModeFromPath`; čte `import.meta.env.BASE_URL`
    (`:149`) a URL čte jen za `typeof window !== 'undefined'`.
- **Čisté moduly mimo `state/`:** `src/map/measureMath.ts` (103 ř., 12
  funkcí: `polylineLength`, `polygonArea`, `formatLength`, `formatArea` …),
  `src/util/text.ts` (`joinCs`, `escapeHtml`, `plural`), `src/util/zip.ts`
  (`crc32`, `createZip`), `src/analytics.ts` (`extentProps` `:107`,
  `sizeBucket` `:263`, `shouldEnableAnalytics` `:272` — exportované).
- **Logika uvězněná v modulech, které v Node nejdou použít:**
  - `src/map/jvfLayers.ts:124-165` — `adaptiveIconScale`,
    `flatCoordsToRing`, `mmToPx`, `dashMmToPx` (neexportované, čistá
    aritmetika).
  - `src/ui/featuresPanel.ts:106`, `:118`, `:332` — `searchMatcher`,
    `collectPresentLevelKeys`, `extractElevations`. Modul při načtení sahá
    na DOM (`featuresPanel.ts:51-59`), takže nejde naimportovat.
  - `src/ui/changelog.ts:111` — `parseChangelog(raw)` je neexportovaná;
    exportovaná je jen `buildChangelogHtml()` (`:145`), která čte
    `CHANGELOG.md?raw` a `__RELEASE_BUILD__` (`:147`).
  - `src/viewer3d/threeScene.ts:2030-2041` — `sceneToSjtsk` / `sjtskToScene`
    počítají z modulového `state` (střed scény, převýšení); samotný převod
    je čistá aritmetika.
  - `src/map/parcelQuery.ts:57-129` — `parcelGeometryUrl`,
    `parseParcelGeometry`, `parcelInfoUrl`, `nahlizeniUrl`, `parseParcelInfo`
    jsou exportované a čisté, ale modul importuje `ui/toggle3d` a
    `viewer3d/threeScene` (`:29-32`).
- **CI:** dnes jen `.github/workflows/deploy.yml` (push do `main`) — spouští
  kořenový `npm test`. Nové CI zavádí zadání `ci-pred-nasazenim` (#17);
  protože volá kořenový `npm test`, testy vieweru se v něm objeví samy.

## Architektonické rozhodnutí

- **R1 — Vitest stejné řady jako knihovny** (`^1.0.0`), prostředí `node`.
  Žádné `jsdom` / `happy-dom`: testuje se jen logika bez DOM. Co DOM
  potřebuje, zůstává na e2e.
- **R2 — Konfigurace `jvf_viewer/vitest.config.ts`** s
  `include: ['src/**/*.test.ts']` (e2e se nesmí sebrat) a s `define` pro
  `__APP_MODES__` a `__RELEASE_BUILD__` jen pokud je testy potřebují
  (kód je čte přes `typeof … === 'undefined'`).
- **R3 — Testy leží vedle kódu:** `src/state/featureFilter.test.ts` apod.
  Do produkčního bundlu se nedostanou (Vite bundluje jen od vstupních bodů);
  typová kontrola je pokrývá.
- **R4 — Vytahování = přesun beze změny.** Funkce se přesune do nového
  čistého modulu, původní modul ji importuje. Žádná úprava algoritmu,
  zaokrouhlení, pořadí ani textů. Signatura se mění jen tam, kde funkce četla
  modulový stav (převody souřadnic dostanou střed a převýšení parametrem;
  původní exporty zůstanou jako tenké obálky).
- **R5 — Testy zachycují dnešní chování**, i když vypadá divně. Nalezená
  chyba se neopravuje v tomto zadání: zapíše se do resume a test ji označí
  komentářem `// dnešní chování — viz resume T<N>`.
- **R6 — Stav se mezi testy čistí.** Stavové moduly jsou singletony →
  každý test začíná `reset*()` / `clearProjects()` (`beforeEach`).
- **R7 — Pořadí podle přínosu:** nejdřív to, o co se opřou refaktory #21
  a #22 (stavové moduly, klíče záznamů), pak vytažená logika.
- **Mimo scope:** testy s DOM nebo three.js scénou, pokrytí (`coverage`)
  jako brána, přepis e2e testů, viditelnost záznamu jako jedna funkce
  (vzniká až v zadání `synchronizace-zobrazeni`, které k ní přidá vlastní
  testy), `toPickItems` v `main.ts`.

## Implementace

### A. Infrastruktura
- `jvf_viewer/package.json`: `devDependencies` + `vitest`, skripty
  `"test": "vitest run"`, `"test:watch": "vitest"`; po úpravě `npm install`
  v kořeni (srovná `package-lock.json`).
- `jvf_viewer/vitest.config.ts` podle R2.
- Kořenový `package.json:20`: na konec přidat `&& npm run test -w jvf-viewer`.
- `eslint.config.mjs` — ověřit, že `*.test.ts` projdou lintem (globals `node`
  už nastavené jsou).

### B. Testy stavových modulů (bez úprav kódu)
`layerVisibility`, `changesetToggle`, `featureFilter`, `projects`,
`zaznamId`, `attributeIndex`, `contentParts`, `appModeIds`, `appMode`
(`appModeFromPath`: `/`, `/udm`, `/zxml`, `/zxml/`, starší `/jzm`, neznámá
cesta). U každého modulu: výchozí stav, změna, oznámení posluchačům (volá se
jen při skutečné změně), `reset`, odhlášení posluchače.

Povinné případy:
- `resolveZaznamId` / `resolveLayerKey` — klíč s jedním projektem a se dvěma
  (prefix projektu); přidání druhého projektu **změní** klíče prvního
  (dnešní chování, R5).
- `matchesFeatureFilter` a `filterDtmForExport` — průnik dimenzí (úroveň ×
  projekt × atribut); záznam bez úrovně (`LEVEL_NONE`).
- `addProject` — vrací `null` při `MAX_PROJECTS`.

### C. Testy hotových čistých modulů (bez úprav kódu)
`map/measureMath.ts`, `util/text.ts`, `util/zip.ts` (CRC známého řetězce,
ZIP jde rozbalit — stačí kontrola hlaviček), `analytics.ts`
(`sizeBucket` hranice, `extentProps` hrubé / přesné, `shouldEnableAnalytics`).

### D. Vytažení a testy (R4)
1. `map/jvfLayers.ts:124-165` → `map/styleMath.ts` (`adaptiveIconScale`,
   `flatCoordsToRing`, `mmToPx`, `dashMmToPx` + konstanty, které potřebují).
2. `ui/featuresPanel.ts:106,118,332` → `state/featureListLogic.ts`
   (`extractElevations`, `collectPresentLevelKeys`, `searchMatcher` —
   hledaný výraz parametrem, žádné čtení `currentSearch`).
3. `ui/changelog.ts` → exportovat `parseChangelog` (příp. přesun do
   `util/changelogParse.ts`); testy na vzorovém markdownu: nadpisy verzí,
   sekce, vnořené odrážky, `**tučné**` a `` `kód` ``, escapování HTML.
4. `viewer3d/threeScene.ts:2030-2041` → `viewer3d/sceneCoords.ts`
   (`toScene(origin, exaggeration, x, y, z)` / `toSjtsk(…)` s obyčejnými
   čísly na vstupu i výstupu); test: převod tam a zpět vrací původní
   souřadnice, převýšení 0 se chová jako dnes (`|| 1`, `:2033`).
5. `map/parcelQuery.ts:57-129` → `map/parcelParse.ts` (URL a parsování
   odpovědí); testy na uložených ukázkách odpovědí (krátké řetězce v testu).

### E. Dokumentace
- `CLAUDE.md` (struktura / testy): viewer má unit testy, `npm test` je
  spouští; pravidlo „novou čistou logiku psát mimo moduly s DOM a přidat test".
- `CHANGELOG.md` se **nemění** (žádná změna pro uživatele).

## Verifikace (end-to-end)

- `npm run build && npm test` v kořeni — doběhnou testy všech čtyř balíčků,
  viewer hlásí `Test Files N passed`, **žádný** soubor z `e2e/`.
- `npm run test -w jvf-viewer` samostatně pod 10 s.
- `npm run typecheck && npm run lint` zelené.
- `npm run build -w jvf-viewer`: v `jvf_viewer/dist/assets/*.js` není řetězec
  `vitest` ani `describe(` (testy nejsou v bundlu).
- Celá e2e sada zelená (`cd jvf_viewer && npx playwright test`) — důkaz, že
  vytažení nezměnilo chování; zvlášť sledovat testy legendy / symbolů,
  Přehledu prvků, měření ve 3D, dotazu na parcelu a „Historie verzí".
