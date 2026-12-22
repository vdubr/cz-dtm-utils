# Zadání: Vzhled prvku rozhodovat na jednom místě (viewer i export do CAD)

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Nález z revize architektury (2026-12-22): o tom, **kterým vzhledem se prvek
kreslí**, rozhoduje stejné pořadí pravidel na dvou místech — ve vieweru
a v exportu do CAD. Pořadí je:

1. **styl dialektu** (UDM: všechny objekty; ŽXML: objekty SŽ `999…`),
2. **rozšíření číselníků SŽ** u objektů JVF v souboru ŽXML (jen záznamy
   s hodnotou z rozšíření, např. kabelová rezerva),
3. **Katalog DTM ČR** (ČÚZK) — vše ostatní.

Obě místa se dnes drží ve shodě ručně (komentáře „stejně jako viewer",
„jako viewer"). Když se pořadí změní jen na jednom místě (nový dialekt, nové
rozšíření), mapa a výkres DXF se potichu rozejdou — přesně tahle chyba už
jednou nastala (CHANGELOG 2026.12.9, Opraveno: „ŽXML: objekty JVF podle
Katalogu ČÚZK i v exportu do CAD").

**Výsledek:** pořadí pravidel je zapsané **jednou** v knihovně `jvf-parser`
a viewer (2D, 3D, legenda, panel vrstev) i `jvf-cad` ho jen volají. Vzhled
mapy ani výkresu se nemění — jde o čistý refaktor chráněný testy shody.

## Ověřený předpoklad (load-bearing)

Ověřeno čtením kódu na `develop` (`f6a3c5b`).

- **Export do CAD má pořadí zapsané přímo v `exportDxf`**
  (`jvf_cad/src/export.ts:135-147`):
  - `:137` `styles = options.styles ?? getStyleTable(dtm.verze)`,
  - `:138-139` `dialectFor(ot)` = `usesDialectStyle(dtm.verze, ot)` (nebo
    vždy, když volající předal `options.styles`),
  - `:140-141` reprezentativní vzhled (hladina):
    `resolveRepresentativeAppearance` × `resolveKatalogRepresentativeAppearance`,
  - `:143` `extensions = options.styles ? undefined : getExtensionTable(dtm.verze)`,
  - `:144-147` vzhled záznamu: dialekt → `resolveExtensionAppearance` →
    `resolveKatalogAppearance`.
- **Viewer má totéž pořadí rozdělené do dvou souborů:**
  - `jvf_viewer/src/map/dialectStyle.ts:49-62` `markDialectObjekty` — podle
    `usesDialectStyle` zapíše typ do `bindings`, jinak (má-li typ rozšíření)
    do `extensionBindings` (dvě `WeakMap` nad `ObjektovyTyp`, `:41-43`);
  - `dialectStyle.ts:100-105` `resolveDialectLook` — dialekt → rozšíření;
  - `dialectStyle.ts:108-111` `resolveDialectRepresentativeLook` — jen dialekt;
  - `jvf_viewer/src/map/jvfLayers.ts:382-389` `resolveStyle`, `:397-402`
    `resolveRepresentativeStyle`, `:506-514` `resolveStyleForZaznam` —
    výsledek dialektu, jinak `resolveKatalogLook` /
    `resolveKatalogRepresentativeLook` z parseru.
- **Sdílené je dnes jen dílčí rozhodnutí** `usesDialectStyle(version, ot)`
  (`jvf_parser/src/styles/resolve.ts:76-79`) a jednotlivé „resolvery":
  `resolveAppearance` (`:86-104`), `resolveExtensionAppearance` (`:47-62`),
  `resolveRepresentativeAppearance` (`:121-138`), `getStyleTable` (`:23-26`),
  `getExtensionTable` (`:37-40`). **Jejich složení do pořadí sdílené není.**
- **Katalog má dvě podoby výsledku.** Viewer pracuje s `KatalogLook`
  (`jvf_parser/src/katalog/resolve.ts:27-50`: `color`, `fill`, `widthMm`,
  `dashMm`, `svg`, `lineSvg`, `ticksMm`). Export do CAD ho převádí na obecný
  `Appearance` funkcí `toAppearance` (`jvf_parser/src/katalog/appearance.ts:18-28`),
  která **`lineSvg` a `ticksMm` nepřenáší** — značky vložené do linie a příčky
  plotu Katalogu se do DXF nekreslí. To je známý rozdíl, ne chyba tohoto zadání.
- **Kdo ve vieweru vzhled volá** (jedna definice pro všechna zobrazení):
  `map/jvfLayers.ts`, `viewer3d/threeScene.ts`, `ui/legendModal.ts`,
  `ui/layerPanel.ts`, `ui/symbolSwatch.ts` — všichni přes funkce z
  `jvfLayers.ts` (`resolveStyle`, `resolveStyleForZaznam`,
  `resolveRepresentativeStyle`, `resolveVariantStyles`, `resolveDataStyle`).
- **Varianty pro legendu** mají vlastní složení téhož pořadí:
  `jvfLayers.ts:417-426` `resolveVariantStyles` (dialekt → Katalog + rozšíření)
  a `dialectStyle.ts:178-201` `resolveDialectVariantLooks`.
- **Testy:** `jvf_cad/tests/export.test.ts` (jediný soubor testů CAD; od `:142`
  čte `jvf_viewer/public/fixtures/test_katalog_vzhled.xml`),
  `jvf_parser/tests/katalog/resolve.test.ts`,
  `jvf_parser/tests/udm-2.1.1/styles.test.ts`,
  `jvf_parser/tests/zxml-1.5.1.6/styles.test.ts`. Viewer unit testy nemá
  (jen Playwright `jvf_viewer/e2e/`).
- **Veřejné API parseru** pro vzhled je v `jvf_parser/src/index.ts:30-72`.

## Architektonické rozhodnutí

- **R1 — Jedna funkce pořadí v `jvf-parser`.** Nový modul
  `jvf_parser/src/styles/look.ts` s rozlišeným výsledkem:
  ```ts
  export type ResolvedLook =
    | { source: 'dialect' | 'extension'; appearance: Appearance }
    | { source: 'katalog'; look: KatalogLook };

  export interface LookOptions {
    /** Vynucená tabulka stylů (CAD `options.styles`) — platí pro všechny typy, bez rozšíření. */
    styles?: StyleTable;
  }

  /** Vzhled záznamu (bez záznamu = základní vzhled typu). */
  export function resolveLook(version: string, ot: ObjektovyTyp, zaznam?: ZaznamObjektu, opts?: LookOptions): ResolvedLook | undefined;
  /** Reprezentativní vzhled typu (legenda, panel vrstev, hladina v CAD). */
  export function resolveRepresentativeLook(version: string, ot: ObjektovyTyp, opts?: LookOptions): ResolvedLook | undefined;
  /** Zdroj vzhledu typu bez ohledu na záznam: 'dialect' | 'katalog' (+ příznak, že typ má rozšíření). */
  export function lookSourceOf(version: string, ot: CodeKey, opts?: LookOptions): { source: 'dialect' | 'katalog'; hasExtension: boolean };
  ```
  Pořadí uvnitř přesně podle dnešního `export.ts:137-147`: dialekt
  (`usesDialectStyle` nebo `opts.styles`) → rozšíření (jen se záznamem a bez
  `opts.styles`) → Katalog. Reprezentativní vzhled rozšíření **nezkouší**
  (shodně s dneškem: `export.ts:140-141`, `dialectStyle.ts:108-111`).
- **R2 — Výsledek nese zdroj, ne už hotový styl.** Viewer z `ResolvedLook`
  dál staví `ResolvedStyle` svými `buildDialectResolvedStyle` /
  `buildKatalogResolvedStyle` (`jvfLayers.ts:330-376`); CAD z větve
  `katalog` udělá `Appearance` exportovanou funkcí
  `katalogLookToAppearance` (dnešní neexportovaná `toAppearance`,
  `appearance.ts:18`). Převod se **nesjednocuje** — každé zobrazení má jiný
  cílový model.
- **R3 — Viewer si pamatuje jen verzi typu.** `dialectStyle.ts` nahradí dvě
  `WeakMap` jednou `WeakMap<ObjektovyTyp, string>` (typ → verze projektu)
  a o zdroji vzhledu se ptá `resolveLook` / `lookSourceOf`. `isDialectStyled`
  zůstane jako tenký obal nad `lookSourceOf(...).source === 'dialect'`.
  Cesty k SVG (`svgPath`, adresář = id dialektu) zůstávají ve vieweru.
- **R4 — Žádná změna vzhledu.** Mapa, 3D, legenda ani DXF se nesmí změnit.
  Důkaz: (a) nový test shody v parseru nad ukázkovými soubory všech modelů,
  (b) DXF z ukázek je před refaktorem a po něm bajtově shodné,
  (c) e2e testy vieweru zelené.
- **R5 — Mimo scope:** přesun symbologie (`katalog/`, `styles/`) do
  samostatného balíčku `jvf-symbology` (možný další krok — parser by pak
  nenesl prezentační kód); doplnění `lineSvg` / `ticksMm` Katalogu do exportu
  CAD; prefix typu čáry `UDM_` u souborů ŽXML (`export.ts:153`,
  `styles ? 'UDM_' : 'DTM_'`) — jen zapsat do resume jako pozorování.
- **R6 — Varianty legendy jsou volitelné.** Sjednocení výčtu variant
  (`resolveVariantStyles`) je úkol T4 „(volitelné)" — pořadí pro mapu a CAD
  (R1) má přednost.

## Implementace

### A. Parser — `jvf_parser/src/styles/look.ts` (nový)
- Implementovat `resolveLook`, `resolveRepresentativeLook`, `lookSourceOf`
  podle R1 nad existujícími funkcemi z `styles/resolve.ts` a
  `katalog/resolve.ts` (nic nepřepisovat, jen složit).
- `katalog/appearance.ts`: exportovat `katalogLookToAppearance` (přejmenovaná
  `toAppearance`), stávající `resolveKatalogAppearance` /
  `resolveKatalogRepresentativeAppearance` ponechat (volají ji).
- `src/index.ts`: exportovat nové funkce a typ `ResolvedLook`, `LookOptions`.
- Testy `jvf_parser/tests/styles/look.test.ts`:
  - UDM (`samples/udm-2.1.1/udm_minimal.xml`): každý typ → `dialect`;
  - ŽXML (`samples/zxml-1.5.1.6/zxml_vzornik.xml`): typ s kódem `999…` →
    `dialect`; objekt JVF se záznamem s hodnotou z rozšíření → `extension`,
    jiný záznam téhož typu → `katalog`;
  - čisté JVF (`samples/1.4.3/ukazka_ZPS.xml`) → `katalog`;
  - **shoda se starým složením:** pro každý záznam všech výše uvedených
    souborů platí `resolveLook(...)` ≡ výsledek dnešního řetězce
    (`usesDialectStyle` ? `resolveAppearance` : `resolveExtensionAppearance`
    ?? `resolveKatalogLook`), totéž pro reprezentativní vzhled;
  - `opts.styles` vynutí `dialect` pro všechny typy a vypne rozšíření.

### B. Export do CAD — `jvf_cad/src/export.ts`
- Nahradit `:137-147` voláním `resolveLook` / `resolveRepresentativeLook`
  s `opts = options.styles ? { styles: options.styles } : undefined`
  a převodem větve `katalog` přes `katalogLookToAppearance`.
- `styles` na `:137` se dál používá pro prefix typu čáry (`:153`) — zachovat
  dnešní hodnotu (`options.styles ?? getStyleTable(dtm.verze)`), chování neměnit.
- Před úpravou uložit DXF z ukázek (viz Verifikace) a po úpravě porovnat.

### C. Viewer — `jvf_viewer/src/map/dialectStyle.ts`, `jvfLayers.ts`
- `dialectStyle.ts`: podle R3 jedna `WeakMap` typ → verze;
  `resolveDialectLook` / `resolveDialectRepresentativeLook` vrací
  `DialectLook` jen pro `source` `dialect` / `extension` (výsledek
  `resolveLook`), jinak `undefined` — signatury pro `jvfLayers.ts` se
  nemění, takže `resolveStyle*` zůstanou beze změny nebo se zjednoduší na
  jedno volání `resolveLook` (pak větev `katalog` bere `look` přímo z výsledku
  místo druhého volání `resolveKatalogLook`).
- Typy bez označené verze (čisté JVF) → `resolveLook` s verzí aktivního
  projektu není potřeba: bez záznamu ve `WeakMap` se volá rovnou Katalog jako
  dnes.

### D. (volitelné) Varianty legendy
- `listLookVariants(version, ot)` v parseru vracející varianty dialektu,
  Katalogu a rozšíření v pořadí dnešního `resolveVariantStyles`
  (`jvfLayers.ts:417-426`); viewer z nich jen staví `ResolvedStyle`.

### E. Dokumentace
- `CLAUDE.md` (sekce Struktura projektu, řádek `src/styles/`): doplnit
  `look.ts` — „pořadí dialekt → rozšíření → Katalog".
- `CHANGELOG.md` a `infoModal.ts` se **nemění** — uživatel nic nového nevidí
  (R4). Do resume to výslovně zapsat.

## Verifikace (end-to-end)

1. **Otisk DXF před změnou** (na čistém `develop`, mimo trackované soubory —
   do `$TMPDIR`): pro `ukazka_ZPS.xml`, `ukazka_DI.xml`,
   `test_katalog_vzhled.xml`, `udm_minimal.xml`, `UDM_ukazka-1.xml`,
   `zxml_vzornik.xml`, `zxml_nadrazi.xml` (vše v
   `jvf_viewer/public/fixtures/`) spustit `parseJvfDtm` + `exportDxf`
   malým skriptem přes `npx tsx` a uložit SHA-256 výstupu.
2. Po úkolu T2 tytéž otisky — **musí být shodné**.
3. `npm run build && npm run typecheck && npm test && npm run lint` zelené.
4. `npm run test:e2e -w jvf-viewer` zelené (zejména testy „Režim ŽXML" a
   „Legenda DTM" ve `smoke.spec.ts`).
5. Ručně ve vieweru (`npm run dev -w jvf-viewer`): `/zxml` + ukázka
   „vzorník znaků SŽ" — objekty SŽ ve znacích SŽ, objekty JVF podle Katalogu,
   kabelová rezerva podle SLD; `/udm` + `udm_minimal.xml`; `/` +
   `ukazka_ZPS.xml`. Legenda a panel vrstev beze změny.
