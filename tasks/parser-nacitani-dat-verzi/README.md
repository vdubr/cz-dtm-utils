# Zadání: Parser — data verze načítat až podle souboru, jeden popis verze

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Nález z revize architektury (2026-12-22): `jvf-parser` při jakémkoli importu
natáhne **katalogy entit, číselníky a styly všech šesti verzí** datového
modelu najednou. Uživatel, který otevře jeden soubor JVF 1.4.3, tak stahuje
i data UDM a obou verzí ŽXML. Každá další verze přidá dalších 10–20 tisíc
generovaných řádků, které se načtou vždy.

Druhá část nálezu: o tom, co která verze umí (struktura XSD, který parser,
které páry pro topologii), rozhodují **podmínky psané natvrdo** na několika
místech (`'1.4.3'`, `startsWith('1.5')`, `'udm'`). Přidání verze nebo dialektu
znamená najít a upravit všechna tato místa.

**Výsledek:**
1. Data verze (katalog, číselníky, styly) se načtou, až když je verze známá —
   hlavní část aplikace je menší a nová verze ji nezvětší.
2. Vlastnosti verze jsou zapsané v jednom popisu (deskriptoru), kterým se
   router, dialekty a topologie řídí.
3. Katalogy všech verzí a mapa variant Katalogu jsou hlídané testy.

## Ověřený předpoklad (load-bearing)

Ověřeno čtením kódu na `develop` (`f6a3c5b`) a měřením produkce 2026-12-22.

### Co se dnes načítá vždy
- `jvf_parser/src/router.ts:34-45` — statické importy `ENTITY_CATALOG`
  a `enum-labels` všech šesti verzí; `:48-55` mapa `CATALOGS`, `:62-69`
  `LABELS`, `:71-73` `BOOLEAN_ATTRS_BY_VERSION` (obojí
  `Record<JvfVersion, …>` — úplnost hlídá kompilátor, to zachovat).
- `jvf_parser/src/styles/resolve.ts:7-8` — statické importy `UDM_STYLES`
  a `ZXML_STYLES` + `ZXML_JVF_EXTENSIONS`; `:17-20` `STYLES_BY_DIALECT`,
  `:32-34` `EXTENSIONS_BY_DIALECT`. Obě verze ŽXML sdílí tabulku z
  `zxml-1.5.1.6` (komentář `:13-16`).
- `jvf_parser/src/index.ts:3` — `export * from './1.4.3/index.js'`, které
  re-exportuje generovaná data 1.4.3 (`1.4.3/index.ts:39-49` `ENTITY_CATALOG`,
  enumy, `ENUM_LABELS`; `:92` sdílené atributy); `index.ts:68-72` exportuje
  `ZXML_STYLES` a `UDM_STYLES` z kořene balíčku.
- `jvf_cad/src/symbols.ts:19-34` — statické importy tří sad symbolů
  (`generated/symbols.ts`, `symbols-zxml.ts`, `symbols-dtm.ts`) sloučené do
  `CAD_SYMBOLS`. Celý `jvf-cad` se ale ve vieweru načítá líně
  (`jvf_viewer/src/ui/exportCad.ts:102`, `await import('jvf-cad')`).
- Velikost generovaných zdrojů (bajty zdrojového TS): `1.4.3` 306 kB,
  `1.5.0.1` 347 kB, `1.5.0.2` 347 kB, `udm-2.1.1` 898 kB, `zxml-1.4.2.1`
  745 kB, `zxml-1.5.1.6` 667 kB (dohromady 3,3 MB, 84 tisíc řádků);
  `jvf_cad/src/generated` 565 kB; ručně udržovaná
  `jvf_parser/src/katalog/symbology.ts` 127 kB.
- Produkce (v2026.12.9, `https://superjvf.cz`, 2026-12-22): hlavní soubor
  `assets/main-*.js` má **2 969 359 B** nekomprimovaně a **526 045 B**
  v brotli. Kolik z toho tvoří data verzí, se zatím neměřilo — proto T1.

### Kdo data čte a jestli synchronně
- **Jádra parserů generovaná data nepotřebují.** Mimo `router.ts`,
  `styles/resolve.ts` a re-exporty v `1.4.3/index.ts` žádný soubor v
  `jvf_parser/src` (mimo `generated/`) neimportuje `entities.js`,
  `enum-labels.js`, `enums.js`, `shared-attrs.js` ani `styles.js`.
  `parseJvfDtm` (`router.ts:164-179`) tedy může zůstat synchronní.
- **Synchronní čtenáři ve vieweru:**
  - `ui/featuresPanel.ts:468` `labelForAttribute` (vykreslení atributů),
  - `state/attributeIndex.ts:119` `labelForAttribute`,
  - `ui/legendModal.ts:185` `getEntityCatalog(getActiveVersion())` — legenda
    jde otevřít **bez načteného souboru**, aktivní verzi nastavuje
    `main.ts:265` a `:270` (`setActiveVersion(appModeDef(mode).defaultVersion)`),
  - `ui/legendModal.ts:354`, `ui/symbolZip.ts:33-63` (`getStyleTable`,
    `getEntityCatalog`, `getExtensionTable`),
  - `map/dialectStyle.ts:51-53` (`getStyleTable`, `getExtensionTable`),
    `:139`, `:147` (`labelForAttribute`).
- **Synchronní čtenáři v `jvf-cad`:** `export.ts:113` `labelForAttribute`,
  `:137` `getStyleTable`, `:143` `getExtensionTable`; `exportDxf` je
  synchronní funkce (`export.ts:130`).
- **`jvf-topology` data verzí nečte** (běhová závislost jen na
  `jvf-dtm-types`).
- **Načtení souboru ve vieweru je asynchronní:** `ui/fileUpload.ts` `ingestXml`
  (`:139` `parseJvfDtm(xml)` uvnitř `async` funkce, pak `onLoad`) — přirozené
  místo, kde na data verze počkat.

### Podmínky psané natvrdo
- `router.ts:100-108` `sniffVersionByStructure` vrací `'1.5.0.1'` / `'1.4.3'`;
  `:111-115` `structureFamily` — `base.startsWith('1.5') ? '1.5' : '1.4'`;
  `:174-177` výběr jádra parseru podle `version === '1.4.3'`.
- `dialects/zxml.ts:72-80` — `base === '1.4.3'` vybírá jádro parseru;
  `dialects/udm.ts:7,11` a `udm-2.1.1/parser.ts:38-40` — id `'udm'`.
- `jvf_topology/src/1.4.3/index.ts:133` — `dialectOf(version)?.id === 'udm'`
  vypíná meziobjektové kontroly; `:136-137` — řetěz `base === '1.4.3'` /
  `'1.5.0.1' || '1.5.0.2'` vybírá tabulky párů.
- Registr verzí: `jvf_dtm_types/src/versions.ts:20` (`JVF_VERSIONS`), registr
  dialektů `jvf_dtm_types/src/dialects.ts:29` (`DialectId`), `:49-64`
  (`DIALECTS` s `baseJvfVersion`).

### Testy katalogů
- Úplná kontrola katalogu proti XSD existuje pro **1.4.3**
  (`tests/1.4.3/entities/catalog-integrity.test.ts`,
  `catalog-completeness.test.ts`, `xsd-cross-validation.test.ts`),
  **1.5.0.1** (`tests/1.5.0.1/entities/catalog-integrity.test.ts:52-120` —
  počet 393, `codeBase`/`codeSuffix`/`geomType` proti XSD, PSPI) a **UDM**
  (`tests/udm-2.1.1/entities/catalog-integrity.test.ts`).
- Pro **1.5.0.2** je jen kontrola počtu a jedné změny
  (`tests/1.5.0.2/jvf1502.test.ts:29-35`); pro **ŽXML** počty a vybrané
  objekty (`tests/zxml/zxml.test.ts:34-80`). Porovnání každé položky s XSD
  u těchto tří verzí chybí. (Revize tvrdila „žádné testy" — není to přesné,
  testy jsou, jen neúplné.)

### Mapa variant Katalogu
- `jvf_parser/src/katalog/variantAttrMap.ts:1-2` je generovaná skriptem
  `jvf_parser/scripts/katalog/build-variant-map.ts`, který čte **jen 1.4.3**
  (`:21` `ENTITY_CATALOG` z `1.4.3/generated/entities.js`, `:27` enumy z
  `1.4.3/generated/enums.ts`). `katalog/resolve.ts` ji používá pro záznamy
  **všech verzí**. Jestli se hodnoty číselníků v 1.5.x liší, se dnes nikde
  neověřuje.
- `jvf_parser/src/katalog/symbology.ts:1-4` — původní generátor už
  v repozitáři není, data se udržují ručně.

## Architektonické rozhodnutí

- **R1 — Nejdřív měřit, pak rozhodnout (brána).** T1 změří, kolik bajtů
  hlavního souboru vieweru tvoří data verzí (nekomprimovaně i brotli).
  **Líné načítání (T3–T5) se dělá jen tehdy, když data verzí mimo 1.4.3
  tvoří aspoň 15 % brotli velikosti hlavního souboru.** Při menším podílu se
  T3–T5 přeskočí (zapsat do resume s čísly) a pokračuje se T6.
- **R2 — Mechanismus: asynchronní načtení + synchronní mezipaměť.**
  Parser dostane
  ```ts
  /** Načte katalog, číselníky a styly verze; opakované volání je levné. */
  export function loadVersionData(version: JvfVersion | string): Promise<void>;
  export function isVersionDataLoaded(version: JvfVersion | string): boolean;
  /** Pohodlná cesta: naparsuje a počká na data verze souboru. */
  export function parseJvfDtmWithData(xml: string): Promise<JvfDtm>;
  ```
  Stávající `getEntityCatalog`, `getEnumLabels`, `getBooleanAttrs`,
  `labelForAttribute`, `getStyleTable`, `getExtensionTable`,
  `usesDialectStyle` **zůstávají synchronní se stejnými signaturami** a čtou
  mezipaměť. Důvod: všichni čtenáři ve vieweru i v CAD volají synchronně
  z vykreslovacích funkcí (viz Ověřený předpoklad); převod na `async` by se
  rozlil přes celé UI.
- **R3 — Nenačtená data jsou chyba, ne tichý pád na jinou verzi.**
  Synchronní funkce při chybějících datech vyhodí
  `Error('jvf-parser: data verze <id> nejsou načtena — zavolej loadVersionData()')`.
  Tichý návrat prázdného katalogu by vedl k popiskům a vzhledu špatné verze.
  Výjimka: `labelForAttribute` vrací `undefined` jako dnes u neznámého
  atributu **jen** pro načtenou verzi.
- **R4 — 1.4.3 zůstává načtená vždy.** Kořen balíčku ji re-exportuje
  (`index.ts:3`) a je to `DEFAULT_VERSION`. Líně se načítají `1.5.0.1`,
  `1.5.0.2`, `udm-2.1.1`, `zxml-1.4.2.1`, `zxml-1.5.1.6` a tabulky stylů.
  Exporty `UDM_STYLES` a `ZXML_STYLES` z kořene (`index.ts:68-72`) se
  **odstraní** (jinak by styly zůstaly ve hlavní části); testy je importují
  přímo ze `src/<verze>/generated/styles.js`. Balíčky jsou `private`,
  veřejné API mimo monorepo neexistuje.
- **R5 — Viewer čeká na jednom místě.** Nový
  `jvf_viewer/src/state/versionData.ts` s `ensureVersionData(version)`:
  volá se (a) v `ingestXml` po `parseJvfDtm` a před `onLoad`, (b) při změně
  aktivní verze (`main.ts:265`, `:270`, přepínač verze legendy) před tím,
  než se legenda smí vykreslit. Během čekání platí stávající překryv
  „načítání"; selhání načtení (síť) → srozumitelná hláška, ne bílá stránka.
- **R6 — `exportDxf` zůstává synchronní.** Předpoklad „data verze `dtm.verze`
  jsou načtena" se zapíše do JSDoc; viewer je má načtená z R5. Testy CAD
  volají `loadVersionData` v `beforeAll`. Rozdělení `CAD_SYMBOLS` podle
  profilu je volitelné (T5) — `jvf-cad` se už celý načítá líně.
- **R7 — Jeden popis verze.** Vlastnosti, podle kterých se dnes větví
  natvrdo, se zapíšou do dat:
  - `jvf-dtm-types`: u každé základní verze JVF `structure: '1.4' | '1.5'`
    (nová tabulka vedle `JVF_VERSIONS`); u dialektu v `DIALECTS` příznak
    `crossObjectTopology: boolean` (UDM `false`, ŽXML `true`).
  - `jvf-parser`: `VERSION_DESCRIPTORS: Record<JvfVersion, { structure;
    load: () => Promise<VersionData> }>` — router vybírá jádro parseru podle
    `structure` základní verze, ne podle `'1.4.3'`.
  - `jvf-topology`: tabulka `Record<JvfBaseVersion, { defbodPlocha; osaObvod }>`
    a rozhodnutí o meziobjektových kontrolách podle `crossObjectTopology`.
  Chování se nemění; neznámá verze dál dostane jen obecné kontroly.
- **R8 — Souběh se zadáním `topologie-del-oblasti-podle-verze`.** To zadání
  opravuje, že kontrola DEL oblastí bere páry jen z 1.4.3. Tabulku párů podle
  verze (R7) zavede to zadání, které poběží dřív; druhé ji jen použije.
- **R9 — Mimo scope:** přesun symbologie do samostatného balíčku, typované
  atributy podle `EntityAttrsMap`, přegenerování `symbology.ts`. Úklid
  veřejného API parseru je jen volitelný poslední úkol.

## Implementace

### A. Měření (T1)
- Skript `scripts/measure-bundle.mjs` (Node, bez závislostí): pro každý soubor
  v `jvf_viewer/dist/assets/*.js` vypíše velikost nekomprimovaně, gzip
  a brotli (`node:zlib`); volitelně `--json`.
- Rozpad hlavního souboru: build s `sourcemap: true` už je zapnutý
  (`jvf_viewer/vite.config.ts`, `build.sourcemap`); podíl modulů spočítat
  z `main-*.js.map` (součet délek `sourcesContent` podle cesty je jen hrubý
  odhad — přesnější je dočasný build se zakomentovanými verzemi nebo
  `rollup-plugin-visualizer` spuštěný jednorázově přes `npx`, bez přidání do
  `package.json`).
- Výstup: tabulka do resume (hlavní soubor celkem, podíl `jvf_parser/*/generated`
  po verzích, `katalog/symbology`, `three`, `ol`).

### B. Parser — načítání dat verze (T3)
- Nový `jvf_parser/src/versionData.ts`: typ `VersionData { catalog; labels;
  booleanAttrs; styles?; extensions? }`, mezipaměť `Map<JvfVersion, VersionData>`
  předvyplněná 1.4.3, registr načítačů s `() => import('./<verze>/generated/…')`,
  `loadVersionData` (sdílí rozpracovaný `Promise`, aby se verze nenačítala
  dvakrát), `isVersionDataLoaded`.
- `router.ts`: odstranit statické importy `:34-45` (kromě 1.4.3), getters
  čtou mezipaměť přes `knownVersion` (`:79-82`); přidat `parseJvfDtmWithData`.
- `styles/resolve.ts`: `getStyleTable` / `getExtensionTable` čtou mezipaměť
  (styly jsou součást `VersionData`); zachovat sdílení tabulky ŽXML mezi
  oběma verzemi.
- `index.ts`: exporty nových funkcí, odstranit `:68-72` (R4).
- Testy parseru, které čtou data verzí: `await loadVersionData(...)`
  v `beforeAll`; nový test, že nenačtená verze vyhodí chybu podle R3.

### C. Viewer a CAD (T4)
- `jvf_viewer/src/state/versionData.ts` + napojení podle R5
  (`ui/fileUpload.ts` `ingestXml`, `main.ts:265-270`, `ui/legendModal.ts`).
- `jvf_cad/tests/export.test.ts`: `beforeAll(loadVersionData…)`;
  `jvf_cad/src/export.ts`: JSDoc podle R6.
- `jvf_topology/tests` (fixture testy přes `jvf-parser`): doplnit načtení
  tam, kde testy čtou katalog.
- E2E: stávající sada musí projít beze změn testů.

### D. Popis verze (T6)
- Podle R7: tabulka struktury v `jvf_dtm_types/src/versions.ts`, příznak
  v `dialects.ts`, `VERSION_DESCRIPTORS` v parseru, úprava `router.ts:111-115`
  a `:174-177`, `dialects/zxml.ts:72-80`, `jvf_topology/src/1.4.3/index.ts:129-146`.
- Test: přidání smyšlené verze do deskriptorů v testu (bez zásahu do
  routeru) projde routerem správným jádrem parseru.

### E. Testy katalogů a mapy variant (T7, T8)
- Zobecnit `tests/1.5.0.1/entities/catalog-integrity.test.ts` na
  parametrizovaný test přes `1.5.0.1`, `1.5.0.2`, `zxml-1.4.2.1`,
  `zxml-1.5.1.6` (cesta k XSD `jvf_parser/docs/<id>/xsd`, očekávané počty:
  1.5.0.x 393; ŽXML 1.4.2.1 357 JVF + 136 SŽ; 1.5.1.6 372 JVF + 141 SŽ —
  počty ověřit proti XSD, ne opsat).
- Nový `tests/katalog/variant-map.test.ts`: pro každou verzi a každou položku
  `VARIANT_ATTR`, jejíž `codeBase` je v katalogu verze: `attrName` je mezi
  atributy entity a každý klíč `valueToVariantIndex` existuje v
  `getEnumLabels(verze)[attrName]`. Nesoulad **neopravovat potichu** —
  vypsat do resume (kód, atribut, hodnota, verze) a test nastavit tak, aby
  hlídal dnešní stav (seznam známých výjimek s komentářem).

### F. (volitelné) Úklid API a symboly CAD (T5, T9)
- T5: `jvf_cad/src/symbols.ts` — načítat sadu symbolů podle profilu
  (`udm` / `zxml` / `dtm`) dynamickým importem při exportu.
- T9: explicitní seznam exportů v `jvf_parser/src/index.ts` místo
  `export *`, aliasy 1.4.3 (`ENTITY_CATALOG`, `ENUM_LABELS`) označit
  `@deprecated`.

## Verifikace (end-to-end)

1. `node scripts/measure-bundle.mjs` před změnou a po T4 — tabulka do resume;
   hlavní soubor musí být v brotli menší o podíl změřený v T1 (± 10 %),
   a po načtení ukázky ŽXML se v síťovém panelu objeví samostatný soubor
   s daty `zxml`.
2. `npm run build && npm run typecheck && npm test && npm run lint` zelené.
3. `npm run test:e2e -w jvf-viewer` zelené beze změn testů.
4. Ručně (`npm run dev -w jvf-viewer`):
   - `/` → otevřít Legendu DTM **bez souboru** (data výchozí verze se načtou),
   - načíst `ukazka_ZPS.xml` (1.4.3), pak „Přidat" `test_verze_1.5.0.2.xml`
     — popisky číselníků v Přehledu prvků u obou projektů správné,
   - `/zxml` + „vzorník znaků SŽ", `/udm` + `udm_minimal.xml` — znaky,
     legenda, Export do CAD funguje,
   - v nástrojích prohlížeče zablokovat soubor s daty verze → aplikace ukáže
     hlášku, nezůstane viset překryv „načítání".
5. `npm run check:generated` zelené (generátor typů se nemění).
