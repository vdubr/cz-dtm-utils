# Zadání: Chyby při načtení a vykreslení — rozlišit, nic neztratit, 3D se zotaví

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Revize architektury (2026-12-22) našla v cestě „soubor → mapa" čtyři místa,
kde chyba skončí špatnou hláškou, ztrátou dat nebo tichým selháním:

1. **Chyba vykreslení se hlásí jako neplatný soubor.** Jeden `try/catch`
   obaluje parsování i přestavbu vieweru. Uživatel s platným souborem, na
   kterém spadne vykreslení (chyba v našem kódu), dostane hlášku
   „Zkontrolujte, že jde o platný JVF DTM soubor" a v analytice se to
   započítá jako chyba parsování. Zprávu parseru (řádek a sloupec vadného
   XML) uživatel naopak nikdy neuvidí.
2. **„Nahradit" může smazat data.** Načtené projekty se smažou těsně před
   přestavbou vieweru. Když přestavba spadne, úložiště projektů je prázdné,
   ale mapa dál kreslí staré vrstvy.
3. **Selhání terénu po startu 3D scény nikdo neodchytí** a výsledek stahování
   se může přilepit na jinou (novější) scénu.
4. **Ztráta WebGL kontextu** (uspání notebooku, přetížená grafika, mnoho
   záložek) nechá 3D plátno černé bez jakékoli zprávy.

**Výsledek:** uživatel vždy dostane pravdivou hlášku (čtení / neplatný soubor
se zprávou parseru / chyba zobrazení), po neúspěšném „Nahradit" zůstanou
původní data, selhání terénu se ohlásí a tlačítko Terén odpovídá stavu,
a po ztrátě WebGL kontextu aplikace nabídne obnovení 3D nebo návrat do 2D.

## Ověřený předpoklad (load-bearing)

Všechny cesty jsou relativní k `jvf_viewer/src/`, řádky platí pro `develop`
`f6a3c5b`.

**Načtení souboru**
- `ui/fileUpload.ts:125-147` — `ingestXml` dělá vše v jedné funkci: protokol
  chyb, dotaz přidat / nahradit, `parseJvfDtm(xml)` (`:139`), kontrola režimu
  a verze (`:141-142`), `clearProjects()` při „Nahradit" (`:144`) a hned
  `onLoad(data, name)` (`:145`).
- `ui/fileUpload.ts:170-188` — jediný `try/catch` kolem `ingestXml`. Větev
  `catch` (`:181-184`) vždy pošle `track('file_error', { …, stage: 'parse' })`
  a `alert` s textem o neplatném souboru; `err.message` se nikde nezobrazí.
- `ui/fileUpload.ts:294-317` — `loadSample` (ukázky) má stejný společný
  `try/catch`, hlášku „Ukázkový soubor … se nepodařilo načíst" a **žádnou**
  událost analytiky při chybě.
- `main.ts:374-384` — `onLoad` je `onJvfLoaded`; ten (`main.ts:493-504`) volá
  `addProject` a `rebuildAll({ fitView: true })`. Výjimka z `rebuildAll`
  tedy propadne do `catch` ve `fileUpload.ts`.
- `state/projects.ts:94-121` — API úložiště: `addProject`, `removeProject`,
  `clearProjects` (`projects.length = 0`). Funkce pro vrácení předchozího
  stavu **neexistuje**. `clearProjects` volá ještě `main.ts:269`.
- Zprávy parseru jsou použitelné pro uživatele: `jvf_parser/src/1.4.3/parser.ts:108`
  a `jvf_parser/src/1.5.0.1/parser.ts:124` hází
  `Neplatný XML soubor: … (řádek N, sloupec M)`; chybějící kořen / data hází
  anglické `Invalid JVF DTM XML: missing …` (`1.4.3/parser.ts:118,123`,
  `1.5.0.1/parser.ts:135,139`).
- Analytika: `analytics.ts:67` — `file_error: { mode; size; stage: 'read' | 'parse' }`.
  Stránka `/analytics` čte `stage` v `analytics-page/sync.ts:103`
  (`fe <mode> <stage>`) a popisuje ho v `analytics-page/app.ts:286`
  (`read` → „chyba čtení", vše ostatní → „chyba zpracování").
- **Komponenta pro hlášku existuje:** `showConfirm` (`ui/confirmModal.ts`) —
  `fileUpload.ts:94-98` ji už používá pro informační hlášku s jedním tlačítkem
  „Rozumím". Tělo je `bodyHtml` (surové HTML) → text ze souboru i zprávu
  chyby je nutné prohnat `escapeHtml` (`util/text.ts:10`), jak to dělá
  `fileUpload.ts:96`. Toast / snackbar v aplikaci není.

**Terén a 3D scéna**
- `viewer3d/threeScene.ts:1138-1142` — `initThreeScene` volá
  `void ensureTerrainLoaded()` bez `.catch`. Komentář tvrdí „pokud selže,
  ukáže se error v konzoli", ve skutečnosti jde o neodchycené odmítnutí
  promise: `ensureTerrainLoaded` při selhání všech dlaždic hází
  (`:1328-1330`).
- `viewer3d/threeScene.ts:1288-1341` — po `await Promise.allSettled(…)` se
  kontroluje jen `if (!state)` (`:1307`). `state` je modulová proměnná
  (`:236`); když mezitím proběhne `disposeThreeScene` + `initThreeScene`
  (nový soubor ve 3D — `ui/toggle3d.ts:182-194`), `state` už je **nová**
  scéna a staré meshe se do ní přidají (`:1319`) a přepíšou
  `state.terrainMeshes` (`:1325`).
- `ui/toggle3d.ts:311-339` — ruční zapnutí terénu tlačítkem chybu řeší
  správně (`alert`, `setTerrainVisible(false)`, `syncTerrainButton()`). Chybí
  to jen pro automatické načtení při startu scény.
- `ui/toggle3d.ts:195-203` — komentář přiznává, že po `reloadThreeSceneData`
  není k dispozici promise načítání terénu („bez promise handle").
- V celém `jvf_viewer/src` není žádný posluchač `webglcontextlost` ani
  `webglcontextrestored` (ověřeno hledáním).
- `viewer3d/threeScene.ts:1238-1257` — `disposeThreeScene` ruší posluchače
  přes `state.controlsAbort.abort()`; nové posluchače na plátně se mají
  registrovat se stejným `AbortSignal`.
- Pro e2e je ve vývojovém serveru háček `window.__jvfDebug` (`main.ts:138-152`).

## Architektonické rozhodnutí

- **R1 — Tři druhy chyby, tři hlášky.** Čtení souboru (`stage: 'read'`),
  neplatný soubor (`stage: 'parse'`) a chyba zobrazení (`stage: 'render'`).
  Hranice: vše do úspěšného návratu `parseJvfDtm` včetně je „parse"; výjimka
  z `onLoad` je „render". Kontroly režimu a verze (`ensureAppModeForFile`,
  `validateFileVersion`) chybu nehází a zůstávají beze změny.
- **R2 — Zpráva parseru se uživateli ukáže**, vždy přes `escapeHtml`. Hláška
  „parse": „Soubor „X" se nepodařilo načíst. Zkontrolujte, že jde o platný
  JVF DTM soubor." + řádek „Podrobnosti: <zpráva parseru>". Hláška „render":
  „Soubor „X" se podařilo přečíst, ale nepodařilo se ho zobrazit. Jde
  o chybu aplikace — <zpráva>." Název souboru jen v hlášce, **nikdy**
  v analytice (zůstává pravidlo `fileUpload.ts:174`).
- **R3 — Hlášky přes `showConfirm`** s jedním tlačítkem „Rozumím" místo
  `alert()` — jen ve `fileUpload.ts` (čtení, parse, render, ukázka). Ostatní
  `alert()` v aplikaci (`main.ts:496`, `toggle3d.ts:77,324`) jsou mimo scope.
- **R4 — „Nahradit" je vratné.** Před smazáním si viewer zapamatuje seznam
  projektů; když přestavba s novým souborem spadne, vrátí původní projekty
  a přestaví viewer znovu. Do `state/projects.ts` přibude
  `restoreProjects(snapshot: readonly JvfProject[])` (nastaví kolekci na
  dané projekty; provenience ve `WeakMap` zůstala, znovu se neregistruje).
  Mazání a přidání patří k sobě → `clearProjects()` se z `fileUpload.ts`
  přesune do `main.ts` (`onJvfLoaded` dostane režim `'add' | 'replace'`).
- **R5 — Neúspěšné „Přidat" po sobě uklidí.** Když `rebuildAll` spadne po
  `addProject`, nový projekt se odebere (`removeProject`) a viewer se přestaví
  z původních projektů. Když spadne i tato druhá přestavba, chyba se jen
  zaloguje (`console.error`) — hláška „render" se ukáže jednou.
- **R6 — Události analytiky.** `file_error.stage` se rozšíří o `'render'`;
  ukázky při chybě pošlou `file_error` se `size: 'sample'` a správným
  `stage`. `/analytics` dostane popisek „chyba zobrazení".
- **R7 — Generace scény.** V `threeScene.ts` přibude modulové počitadlo
  generace, které se zvýší v `initThreeScene` i `disposeThreeScene`. Každá
  asynchronní funkce, která po `await` sahá na `state`, si generaci na
  začátku uloží a po `await` při neshodě výsledky uvolní a skončí. Povinně
  `ensureTerrainLoaded`; běžec projde i ostatní `await` v souboru
  (`setBasemap`, `applyCurrentBasemap`, `refreshTerrainTexture`, detail
  textury) a doplní kontrolu tam, kde po `await` následuje zápis do `state`.
- **R8 — Automatické načtení terénu hlásí selhání.** `initThreeScene` promise
  odchytí; při selhání nastaví terén jako vypnutý a zavolá posluchače
  „terén se nepodařilo načíst" (nový `onTerrainLoadFailed(listener)`
  v `threeScene.ts`). `toggle3d.ts` na něj srovná tlačítko
  (`syncTerrainButton`) a ukáže stejnou hlášku jako u ručního zapnutí
  (`toggle3d.ts:324-327`). Zastaralé výsledky podle R7 se **nehlásí**.
- **R9 — Ztráta WebGL kontextu.** Na plátně posluchače `webglcontextlost`
  (`preventDefault()`, zastavit smyčku vykreslování, ukázat hlášku) a
  `webglcontextrestored` (scénu znovu postavit stejnou cestou jako
  `reloadThreeSceneData`). Hláška přes `showConfirm`: „3D zobrazení se
  přerušilo (grafická karta uvolnila prostředky)." s tlačítky „Zpět do 2D"
  a „Obnovit 3D". Posluchače se registrují s `controlsAbort.signal`.
- **Mimo scope:** časové limity a `AbortController` pro síťové dotazy na
  terén / parcely, chyby dlaždic 2D podkladu, kódování souboru jiné než
  UTF-8, přesun parsování do Web Workeru (zadání `vykon-velkych-souboru`).

## Implementace

### A. `ui/fileUpload.ts` — fáze a hlášky
1. `JvfLoadCallback` rozšířit o třetí parametr `mode: AddMode`
   (`fileUpload.ts:114`); `ingestXml` už `clearProjects()` nevolá (`:144`
   smazat, import `clearProjects` z `:14` odebrat) a volá
   `onLoad(data, name, chosen)`.
2. Zavést třídu `LoadError extends Error` s polem `stage: 'parse' | 'render'`
   (lokálně ve `fileUpload.ts`). V `ingestXml` obalit `parseJvfDtm(xml)`
   (a `parseErrorProtocol(xml)` na `:134`) → `stage: 'parse'`; obalit
   `onLoad(…)` → `stage: 'render'`. Původní chyba v `cause`.
3. Společná funkce `reportLoadError(name, err, size)` — podle `stage` vybere
   text (R2), pošle `track('file_error', …)` (R6) a ukáže `showConfirm`
   (R3). Volá ji `loadJvfFile` (`:181-184`), `reader.onerror` (`:191-196`,
   `stage: 'read'`) i `loadSample` (`:311-313`). `await` na `showConfirm`
   **před** `resolve(used)`, aby se při dávce souborů hlášky nepřekrývaly
   (dávka běží sekvenčně — `loadJvfFiles`, `:207-216`).
4. Overlay načítání (`loading-overlay`) skrýt **před** zobrazením hlášky.

### B. `main.ts` + `state/projects.ts` — vratné „Nahradit"
1. `state/projects.ts`: přidat `restoreProjects(snapshot)`.
2. `main.ts:493-504` `onJvfLoaded(data, fileName, mode)`:
   snapshot `[...getProjects()]` → při `replace` `clearProjects()` →
   `addProject` → `try { rebuildAll({ fitView: true }) } catch (err) {
   restoreProjects(snapshot); try { rebuildAll() } catch (e2) { console.error }
   throw err; }`. Limit projektů (`alert` na `:496`) zůstává.
3. Upravit obě registrace (`main.ts:374-384`) a typ v `ui/dragDrop.ts`
   (používá `loadJvfFiles`, `dragDrop.ts:78`).

### C. `analytics.ts` + `/analytics`
- `analytics.ts:67` → `stage: 'read' | 'parse' | 'render'`.
- `analytics-page/app.ts:286` → `read` „chyba čtení", `render` „chyba
  zobrazení", jinak „chyba zpracování".

### D. `viewer3d/threeScene.ts` — generace scény a terén
- Počitadlo generace (R7), kontrola v `ensureTerrainLoaded` (`:1296-1310`)
  místo samotného `if (!state)`.
- `initThreeScene` (`:1140-1142`): `ensureTerrainLoaded().catch(…)` podle R8;
  opravit zavádějící komentář na `:1139`.
- `onTerrainLoadFailed` + napojení v `ui/toggle3d.ts` (vedle obsluhy tlačítka
  `:307-340`).

### E. `viewer3d/threeScene.ts` + `ui/toggle3d.ts` — WebGL kontext
- Posluchače podle R9 v `initThreeScene`; exportovat `onContextLost(listener)`.
- `toggle3d.ts`: hláška a obě akce (návrat do 2D = existující `switchTo2d`,
  obnovení = `reloadThreeSceneData(currentObjekty)`).
- Do `__jvfDebug` (`main.ts:139`) přidat `loseContext3d()` /
  `restoreContext3d()` přes rozšíření `WEBGL_lose_context` — jen pro e2e.

### F. Dokumentace
- `ui/infoModal.ts` — do části o načítání souborů věta, že aplikace
  rozlišuje neplatný soubor a chybu zobrazení a že „Nahradit" při chybě
  ponechá původní data; do části o 3D věta o obnovení po přerušení.
- `CHANGELOG.md` `[Unreleased]` → `Opraveno` (4 řádky podle bodů 1–4
  Kontextu).

## Verifikace (end-to-end)

- `npm run typecheck && npm run lint && npm test` zelené.
- E2E (`jvf_viewer`, `npx playwright test`) — nové testy:
  1. **Neplatný XML** (soubor s neuzavřeným elementem) → dialog obsahuje
     „Podrobnosti" a text „řádek"; žádný projekt se nepřidá.
  2. **Chyba zobrazení při „Nahradit"**: načíst ukázku, pak načíst druhý
     platný soubor s volbou „Nahradit" a vynutit výjimku z přestavby
     (jednorázový háček v `__jvfDebug`, např. `failNextRebuild()`) → dialog
     s textem „nepodařilo se ho zobrazit", v panelu Projekty zůstane
     původní projekt a mapa ho kreslí (`getJvfLayers().length > 0`).
  3. **Ztráta kontextu**: přepnout do 3D, `__jvfDebug.loseContext3d()` →
     dialog; „Obnovit 3D" → `scene3dStats()` vrací nenulový počet objektů;
     „Zpět do 2D" → mapa 2D viditelná.
  4. **Souběh terénu**: se zapnutým terénem ve 3D načíst rychle po sobě dva
     soubory (odpověď DMR zpožděná přes `page.route`) → `getVisibleTerrainCount()`
     odpovídá počtu dlaždic poslední scény, v konzoli žádné neodchycené
     odmítnutí (`page.on('pageerror')` prázdné).
- Celá e2e sada zelená (`88+` testů), žádný test nesmí záviset na `alert`.
- Ručně: načíst `ukazka_ZPS.xml`, pak textový soubor přejmenovaný na `.xml`
  → hláška s podrobnostmi, ukázka zůstává načtená.
