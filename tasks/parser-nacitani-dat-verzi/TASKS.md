# Úkoly: Parser — data verze načítat až podle souboru, jeden popis verze

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–F, rozhodnutí R1–R9). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [x] **T1 — Změřit velikost bundlu a podíl dat verzí** — README §A, R1
  - `scripts/measure-bundle.mjs` (velikost souborů `jvf_viewer/dist/assets/*.js`
    nekomprimovaně / gzip / brotli) + rozpad hlavního souboru na moduly.
  - **Závislosti:** žádné.
  - **Akceptace:** `VITE_RELEASE_BUILD=1 npm run build && node scripts/measure-bundle.mjs`
    vypíše tabulku; v resume je velikost hlavního souboru a podíl
    `jvf_parser/src/*/generated` po verzích, `katalog/symbology.ts`, `three`
    a `ol` (bajty i % brotli) a **výslovné rozhodnutí podle R1**: „T3–T5
    dělat / přeskočit" s čísly.

- [x] **T2 — Testy stávajícího chování čtení dat verzí** — README §B
  - Doplnit do testů parseru jistotu před refaktorem: pro každou z šesti
    verzí `getEntityCatalog`, `getEnumLabels`, `getBooleanAttrs`,
    `getStyleTable`, `getExtensionTable` vrací neprázdná / očekávaná data
    (styly jen u dialektů, rozšíření jen u ŽXML) a neznámá verze spadne na
    `knownVersion` (`router.ts:79-82`).
  - **Závislosti:** žádné.
  - **Akceptace:** nový soubor `jvf_parser/tests/version-data.test.ts`
    zelený na nezměněném kódu; `npm test -w jvf-parser` zelené.

- [x] **T3 — Parser: `loadVersionData` + synchronní mezipaměť** — README §B, R2/R3/R4
  - `src/versionData.ts`, úprava `router.ts`, `styles/resolve.ts`, `index.ts`
    (odstranit `UDM_STYLES` / `ZXML_STYLES` z kořene); testy parseru načítají
    data v `beforeAll`; test chyby u nenačtené verze.
  - **Závislosti:** T1 (jen při rozhodnutí „dělat"), T2.
  - **Akceptace:** `npm run build -w jvf-parser && npm test -w jvf-parser`
    zelené; v `jvf_parser/dist/router.js` není statický import
    `generated/entities.js` jiné verze než 1.4.3
    (`grep -c "generated/entities" jvf_parser/dist/router.js` → 1);
    `getEntityCatalog('zxml-1.5.1.6')` před `loadVersionData` vyhodí chybu
    podle R3, po něm vrátí katalog; test T2 po doplnění `beforeAll` zelený.

- [x] **T4 — Viewer, CAD a topologie čekají na data verze** — README §C, R5/R6
  - `jvf_viewer/src/state/versionData.ts` + napojení v `ui/fileUpload.ts`
    (`ingestXml`), `main.ts` (změna aktivní verze), `ui/legendModal.ts`;
    `beforeAll(loadVersionData)` v testech `jvf_cad` a `jvf_topology`;
    JSDoc u `exportDxf`.
  - **Závislosti:** T3.
  - **Akceptace:** `npm run build && npm run typecheck && npm test && npm run lint`
    zelené; `npm run test:e2e -w jvf-viewer` zelené **bez úprav testů**;
    `node scripts/measure-bundle.mjs` ukáže hlavní soubor menší o podíl z T1
    (± 10 %) a nové samostatné soubory pro data verzí; ruční scénáře z README
    (Verifikace bod 4) prošly, včetně zablokovaného souboru s daty verze.

- [x] **T5 — (volitelné) Symboly CAD podle profilu** — **přeskočeno** (viz resume) — README §F, R6
  - `jvf_cad/src/symbols.ts`: sady `udm` / `zxml` / `dtm` dynamickým importem.
  - **Závislosti:** T4. Lze přeskočit (jvf-cad se už načítá líně celý).
  - **Akceptace:** `npm test -w jvf-cad` zelené; export DXF z `udm_minimal.xml`
    a `zxml_vzornik.xml` má stejný otisk SHA-256 jako před úpravou;
    `measure-bundle` ukáže rozdělený soubor jvf-cad.

- [x] **T6 — Jeden popis verze místo podmínek natvrdo** — README §D, R7/R8
  - `structure` u základních verzí JVF a `crossObjectTopology` u dialektů
    v `jvf-dtm-types`; `VERSION_DESCRIPTORS` v parseru; router, `dialects/zxml.ts`
    a `jvf_topology/src/1.4.3/index.ts` čtou popis.
  - **Závislosti:** T3 (při přeskočení T3–T5 žádné — pak `load` v deskriptoru
    není a zůstává statická mapa).
  - **Akceptace:** `grep -n "startsWith('1.5')\|=== '1.4.3'\|id === 'udm'" jvf_parser/src/router.ts jvf_parser/src/dialects/zxml.ts jvf_topology/src/1.4.3/index.ts`
    nevrátí nic; všechny stávající testy parseru a topologie zelené beze
    změny očekávání; nový test projde routerem se smyšlenou verzí přidanou
    jen do popisu.

- [x] **T7 — Testy integrity katalogu pro 1.5.0.2 a obě verze ŽXML** — README §E
  - Parametrizovaný test katalog × XSD pro `1.5.0.1`, `1.5.0.2`,
    `zxml-1.4.2.1`, `zxml-1.5.1.6`.
  - **Závislosti:** žádné (při hotovém T3 s `loadVersionData` v `beforeAll`).
  - **Akceptace:** `npm test -w jvf-parser` zelené; test pro každou ze čtyř
    verzí ověřuje počet položek proti počtu objektových XSD a
    `codeBase` / `codeSuffix` / `geomType` každé položky; záměrná chyba
    v jedné položce katalogu (lokálně, necommitovat) test shodí.

- [ ] **T8 — Kontrola `variantAttrMap` proti číselníkům každé verze** — README §E
  - `jvf_parser/tests/katalog/variant-map.test.ts`.
  - **Závislosti:** žádné.
  - **Akceptace:** test zelený; v resume je tabulka nalezených nesouladů
    (kód objektu, atribut, hodnota, verze) nebo věta „bez nesouladu";
    případné výjimky jsou v testu vyjmenované s komentářem, data
    `symbology.ts` ani `variantAttrMap.ts` se nemění.

- [ ] **T9 — (volitelné) Úklid veřejného API parseru** — README §F, R9
  - Explicitní exporty v `jvf_parser/src/index.ts`, `@deprecated` u aliasů 1.4.3.
  - **Závislosti:** T3, T6. Lze přeskočit.
  - **Akceptace:** `npm run build && npm run typecheck && npm test` zelené;
    žádný soubor ve `jvf_viewer/src`, `jvf_cad/src`, `jvf_topology/src`
    nepřestal typově sedět; seznam odebraných exportů v resume.

- [ ] **T10 — Dokumentace** — pravidla `CLAUDE.md`
  - `CLAUDE.md`: postup „Přidání dalšího dialektu / verze" upravit podle
    nového popisu verze a `loadVersionData`; `CHANGELOG.md` `[Unreleased]` →
    `Změněno`: rychlejší načtení aplikace (jen při hotovém T4, s čísly z měření).
  - **Závislosti:** T4 nebo T6 (podle toho, co se dělalo).
  - **Akceptace:** `CLAUDE.md` odpovídá kódu; `CHANGELOG.md` má řádek, pokud
    se změnila velikost stahovaných dat; `infoModal.ts` beze změny (funkce
    aplikace se nemění).

---

## Poznámky pro `/make-tasks`
- **R1 je brána:** bez čísel z T1 se T3–T5 nezačínají. Při podílu pod 15 %
  je přeskoč, zapiš důvod a pokračuj T6–T8 (ty mají hodnotu samy o sobě).
- **R3 je load-bearing:** nenačtená data = chyba. Nikdy nevracet katalog
  jiné verze „aby to nespadlo".
- Viewer i `jvf-cad` berou `jvf-parser` z `dist/` — po úpravě parseru vždy
  `npm run build -w jvf-parser` před testy ostatních balíčků.
- Složky `dist/` knihoven jsou zatím v gitu (`.gitignore:3-7`); pokud to
  v době odbavení stále platí, commitni přestavěný `dist` spolu se zdroji,
  jinak (po zadání `dist-mimo-git`) ne.
- T6 koordinuj se zadáním `topologie-del-oblasti-podle-verze` (README R8) —
  tabulku párů podle verze nezakládej podruhé.
- T8: nesoulad je nález pro uživatele, ne pokyn přepsat symbologii.
- Po každém úkolu: review → build/test → oprava → CHANGELOG (jen T10) →
  resume do `../finished/T<N>.md` → commit. Nikdy nezasahovat do `main`.
