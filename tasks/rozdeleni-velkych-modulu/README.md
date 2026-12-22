# Zadání: Rozdělení velkých modulů vieweru podle odpovědností

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Revize architektury (2026-12-22) označila čtyři moduly vieweru, které
míchají víc odpovědností v jednom souboru:

| Soubor (`jvf_viewer/src/`) | Řádků | Co v něm je |
|---|---|---|
| `viewer3d/threeScene.ts` | 2 145 | vykreslování a smyčka, ovládání kamery, stavba objektů scény, lemy změnových vět, značky (sprity), viditelnost, terén a podklad, výběr prvku, zvýraznění a přiblížení, podpora měření |
| `ui/featuresPanel.ts` | 917 | filtry (čipy), seznam skupin a řádků, tabulka atributů, zvýraznění a zoom, změna šířky panelu, propisování filtru do mapy |
| `map/jvfLayers.ts` | 874 | řešení vzhledu (Katalog / dialekt / varianty), stavba stylů OpenLayers, stavba vrstev a prvků, hledání prvku |
| `main.ts` | 698 | propojení aplikace, odvozený stav, výběr a najetí kurzorem ve 2D i 3D, tlačítka v hlavičce, přestavba po změně projektů |

Cíl: rozdělit je na menší moduly s jednou odpovědností, **beze změny
chování**. Je to čistý přesun kódu — žádné nové funkce, žádné opravy.
Menší moduly se pak dají samostatně testovat a měnit (viz zadání o výkonu
a o přístupnosti, která do těchto souborů sahají).

**Závislosti na jiných zadáních z revize:** toto zadání se dělá až po
- **#20 unit testy vieweru** — čistá logika vytažená z těchto modulů má testy,
  které přesun hlídají;
- **#21 stav zobrazení a směr závislostí** — stav „2D / 3D" a motiv jsou ve
  `state/`, cykly kolem `ui/toggle3d.ts` jsou pryč a směr závislostí hlídá
  ESLint;
- **#22 synchronizace zobrazení** — propisování filtrů a viditelnosti do 2D
  a 3D je na jednom místě, takže se z `featuresPanel.ts`, `main.ts`
  a `threeScene.ts` už nepřesouvá.

Přesné názvy složek těchto zadání jsou v `tasks/order.md`. Pokud některé
z nich hotové není, běžec se zastaví a zadání nechá ve stavu TODO.

## Ověřený předpoklad (load-bearing)

Odkazy jsou do `jvf_viewer/src/` ve stavu `develop` `f6a3c5b`. **Po
zadáních #20–#22 se čísla řádků posunou — rozhodují názvy funkcí.**

### `viewer3d/threeScene.ts`
- Sdílený stav je jedna proměnná modulu `let state: SceneState | null`
  (`:236`, rozhraní `:195-234`); slovo `state` je v souboru 156×. Vedle ní
  žijí předvolby, které přežívají zrušení scény: `hiddenLayers` (`:244`),
  `currentBackground` (`:281`), `useSvgSymbols` (`:285`), `terrainVisible`
  (`:288`), `currentBasemap` (`:291`), `basemapOpacity` (`:294`),
  `lastZExaggeration` (`:434`). **Tohle je hlavní překážka dělení** — nové
  moduly potřebují ke stavu společný přístup.
- Značky objektů (`DATA_TAG`, `LAYER_KEY_TAG`, `HIGHLIGHT_TAG`,
  `TERRAIN_TAG`, `:57-66`) používá většina částí.
- Bloky podle odpovědností (ověřeno výpisem deklarací):
  - lemy změnových vět: `:74-170` (`zapisHaloLineMaterial`,
    `zapisHaloPointMaterial`, `updateZapisHaloResolution`, `addZapisHalo`);
  - textury a velikost značek: `:301-379` (`svgTextureCache`,
    `spritesByTexture`, `setSpriteRealSize`, `svgSizeOf`, `getSvgTexture`),
    viditelnost značek podle vzdálenosti: `:441`, `:473-499`
    (`updateSpriteVisibility`, `lodVisible`);
  - pozadí a mřížka: `:381-432`;
  - kamera a ovládání: `:186-193` (`OrbitState`), `:443-470`
    (`updateCamera`), `:501-586` (`createPivotMarker`, `panSceneByScreen`,
    `attachOrbitControls`), navigace `:1539-1594` (`walk3d`, `setPivot`),
    `:1697-1733` (`zoom3d`, `rotate3d`, `resetThreeCamera`,
    `resizeThreeScene`), `:1997-2014` (`animateCameraTo`);
  - stavba objektů scény: `:588-885` (`layerKey`, `getOrCreateMaterial`,
    `buildLine3d`, `buildOffsetLine3d`, `buildSceneObjects`), úklid
    `:887-913` (`clearSceneObjects`), rozsah dat `:915-969`
    (`collectGeomCoords`, `computeObjektyBbox`);
  - životní cyklus: `:971-1145` (`initThreeScene`), `:1147-1158`
    (`rebuildSceneGeometry`), `:1238-1257` (`disposeThreeScene`);
  - viditelnost: `:263-275` (`computeObjectVisibility`), `:1166-1236`
    (`setThreeLayerVisible`, `resetThreeLayerVisibility`,
    `applyChangesetHighlight`, `applyFeatureFilter`);
  - terén, podklad a podrobná textura: `:1259-1535`;
  - výběr prvku: `:1596-1695` (`raycastDataObjectsFromClient`,
    `raycasterFromClient`, `pickPointFromClient`, `pickFeatureFromClient`,
    `isShown`, `pickFeaturesFromClient`);
  - zvýraznění a přiblížení: `:1735-1923` (`findSceneObjects`,
    `computeObjectsBox`, `clearThreeHighlight`, `highlightThreeFeature`,
    `createRingMarker`, `zoomToThreeExtent`), `:1976-1995`
    (`zoomToThreeFeature`);
  - ladicí statistiky: `:1925-1974`;
  - podpora měření a překryvů: `:2016-2145` (`sceneToSjtsk`, `sjtskToScene`,
    `projectSceneToClient`, `raycastForMeasure`, `rayPlaneFromClient`,
    `addSceneOverlay`, `removeSceneOverlay`, `drapeOnTerrain`, …).
- `threeScene.ts` importuje devět modulů (`main.ts`, `map/parcelQuery.ts`,
  `ui/attributeFilter.ts`, `ui/changesetToggle.ts`, `ui/errorPanel.ts`,
  `ui/featuresPanel.ts`, `ui/toggle3d.ts`, `viewer3d/measure3d.ts`,
  `viewer3d/parcel3d.ts`). Aby se dělení nedotklo jich všech najednou,
  zůstane `threeScene.ts` jako vstupní bod, který veřejné funkce dál
  vyváží.
- 3D bere vzhled z 2D modulu: `threeScene.ts:6-12` a
  `viewer3d/lineSymbols3d.ts` importují z `map/jvfLayers.js`.

### `map/jvfLayers.ts`
- Řešení vzhledu (`:168-199` typy `ResolvedStyle`, `ResolvedLineStroke`;
  `:330-519` `buildKatalogResolvedStyle`, `buildDialectResolvedStyle`,
  `resolveStyle`, `resolveRepresentativeStyle`, `resolveVariantStyles`,
  `resolveDataStyle`, `resolveStyleForZaznam` a tři mezipaměti) **nepoužívá
  OpenLayers** — jen typy a funkce z `jvf-parser` a z `./dialectStyle.js`.
  Dá se tedy přesunout do modulu nezávislého na 2D.
- Stavba stylů OpenLayers: `:82-165` (konstanty měřítka,
  `adaptiveIconScale`, `flatCoordsToRing`, `buildPolygonRings`, `mmToPx`,
  `dashMmToPx`), `:200-328` (`tickWidthPx`, `createTickStyle`,
  `createLineSymbolStyle`, `derived`, `createLineStrokeStyles`,
  `createRepeatStyle`), `:521-612` (`createStyleForGeom`,
  `createZapisHaloStyle`).
- Vrstvy: `:614-874` (`JvfVectorLayer`, `isJvfFeatureDisplayed`,
  `displayedJvfFeatures`, `buildJvfLayers`, `addJvfLayersToMap`,
  `removeJvfLayersFromMap`, `findFeature`).
- Modul importuje jedenáct modulů (mimo jiné `ui/layerPanel.ts`,
  `ui/legendModal.ts`, `ui/symbolSwatch.ts`, `ui/partLabel.ts` a 3D) —
  většina z nich chce jen řešení vzhledu, ne vrstvy.

### `ui/featuresPanel.ts`
- Odkazy na prvky stránky se berou při načtení modulu (`:51-59`).
- Bloky: klíče a pomocné funkce `:73-136` (`recordKey`, `groupKey`,
  `zapisLabel`, `matchesFilter`, `searchMatcher`,
  `collectPresentLevelKeys`); čipy filtrů `:138-212` (`renderLevelChips`,
  `renderProjectChips`) a `:652-710` (`setFilter`,
  `renderContentFilterChips`); souhrn `:214-238`; zvýraznění a zoom
  `:250-330` (`handleRowClick`, `applyHighlight`,
  `reapplyActiveFeatureHighlight`, `restoreActiveHighlight`); detail záznamu
  `:332-479` (`extractElevations`, `fmtElevation`, `renderAttributes`,
  `buildKVTable`); seznam `:481-650` (`renderRows`, `renderRowsContent`,
  `toggleGroup` `:240`); veřejné funkce panelu `:712-839` (`showFeatures`,
  `hideFeatures`, `isFeaturesPanelVisible`, `selectFeatureInPanel`);
  inicializace `:841-917` (hledání, odběry stavu, změna šířky panelu).
- Modul importují jen `main.ts` a `ui/toggle3d.ts`.

### `main.ts`
- Odvozený stav: `currentJvfLayers`, `currentObjekty` (`:105-106`),
  `zoomToProjectExtent` (`:109`), `rebuildAll` (`:395-487`), `onJvfLoaded`
  (`:493-504`).
- Tlačítka: zpětná vazba nad mapou (`:285-303`), kontrola topologie
  (`:305-327`), Přehled prvků (`:330-351`), mobilní panel (`:353-365`),
  export do CAD (`:367-393`).
- Výběr a najetí kurzorem pro 2D i 3D: `:506-698` (`ensureFeaturesPanelOpen`,
  `typeNameOf`, `findFeaturesAt`, `toPickItems`, `selectPickedFeature`,
  `handleMapPick`, `setFeatureHover`, `setThreeHover`).
- Ladicí rozhraní pro e2e: `:138-157` (`window.__jvfDebug`).

## Architektonické rozhodnutí

- **R1 — Jen přesun, žádná změna chování.** Těla funkcí se nemění (kromě
  nutných úprav importů a přístupu ke sdílenému stavu). Žádné přejmenování
  veřejných funkcí, žádné opravy chyb „po cestě" — nalezená chyba se zapíše
  do resume a řeší se zvlášť.
- **R2 — Jeden zdrojový modul na úkol, po kroku zelené testy.** Po každém
  úkolu: `npm run typecheck`, `npm run lint`, `npm test` a celá e2e sada.
  Každý úkol je samostatný commit, který jde vrátit.
- **R3 — Původní soubor zůstává vstupním bodem.** `threeScene.ts`,
  `jvfLayers.ts` a `featuresPanel.ts` po rozdělení dál vyvážejí stejné
  veřejné funkce (`export … from './…'`), takže ostatní moduly se nemění.
  Přepnutí importů na nové moduly je volitelný poslední úkol.
- **R4 — Sdílený stav 3D scény do vlastního modulu.** `viewer3d/sceneState.ts`
  ponese rozhraní `SceneState`, proměnnou stavu s funkcemi
  `getSceneState()` / `setSceneState()`, značky objektů a předvolby, které
  přežívají zrušení scény. Ostatní 3D moduly čtou stav jen přes něj.
  Tento krok je první, protože na něm stojí všechny další.
- **R5 — Řešení vzhledu mimo `map/`.** Blok nezávislý na OpenLayers jde do
  `src/style/resolveStyle.ts`; `map/` i `viewer3d/` z něj importují. Tím
  zmizí závislost 3D na 2D modulu. **Pozor na zadání o jednotném vzhledu
  prvku (#23):** pokud už je hotové a část řešení vzhledu přesunulo do
  knihovny, platí jeho umístění a sem se přesune jen to, co ve vieweru
  zbylo.
- **R6 — Cílové moduly** (názvy jsou závazné, rozsahy řádků orientační):

  **`viewer3d/`**
  | Nový modul | Obsah |
  |---|---|
  | `sceneState.ts` | `SceneState`, stav, značky objektů, předvolby (R4) |
  | `zapisHalo3d.ts` | lemy změnových vět (`:74-170`) |
  | `sprites3d.ts` | textury SVG, velikost a viditelnost značek (`:301-379`, `:441`, `:473-499`) |
  | `camera3d.ts` | `OrbitState`, `updateCamera`, bod otáčení, ovládání myší a dotykem, `walk3d`, `zoom3d`, `rotate3d`, `resetThreeCamera`, `animateCameraTo` |
  | `sceneBuilder.ts` | `buildSceneObjects` a jeho pomocné funkce, `clearSceneObjects`, `collectGeomCoords`, `computeObjektyBbox` |
  | `visibility3d.ts` | `computeObjectVisibility`, `setThreeLayerVisible`, `resetThreeLayerVisibility`, `applyChangesetHighlight`, `applyFeatureFilter` (to, co po #22 zbude) |
  | `terrainController.ts` | terén, podklad, podrobná textura (`:1259-1535`) |
  | `picking3d.ts` | výběr prvku a paprsky pro měření (`:1596-1695`, `raycastForMeasure`, `rayPlaneFromClient`) |
  | `highlight3d.ts` | zvýraznění a přiblížení na prvek / rozsah |
  | `sceneCoords.ts` | `sceneToSjtsk`, `sjtskToScene`, `projectSceneToClient`, `drapeOnTerrain`, `addSceneOverlay`, `removeSceneOverlay` |
  | `threeScene.ts` (zůstává) | `initThreeScene`, `rebuildSceneGeometry`, `disposeThreeScene`, `resizeThreeScene`, pozadí a mřížka, ladicí statistiky, vývoz veřejných funkcí |

  **`map/` a `style/`**
  | Nový modul | Obsah |
  |---|---|
  | `style/resolveStyle.ts` | `ResolvedStyle`, `ResolvedLineStroke`, `VariantStyle`, `DataStyle`, `resolveStyle`, `resolveRepresentativeStyle`, `resolveVariantStyles`, `resolveDataStyle`, `resolveStyleForZaznam`, mezipaměti (R5) |
  | `map/olStyles.ts` | převody mm → px, `adaptiveIconScale`, `MAX_SYMBOL_PX`, `tickWidthPx`, příčky, značky v linii, souběžné čáry, opakované značky, `createStyleForGeom`, `createZapisHaloStyle` |
  | `map/jvfLayers.ts` (zůstává) | `JvfVectorLayer`, `isJvfFeatureDisplayed`, `displayedJvfFeatures`, `buildJvfLayers`, přidání / odebrání vrstev, `findFeature`, vývoz |

  **`ui/`**
  | Nový modul | Obsah |
  |---|---|
  | `featureFilterChips.ts` | čipy úrovní, projektů a obsahových částí, `setFilter`, `matchesFilter` |
  | `featureRecordDetail.ts` | `extractElevations`, `fmtElevation`, `renderAttributes`, `buildKVTable` |
  | `featureList.ts` | `renderRows`, `renderRowsContent`, `toggleGroup`, `searchMatcher`, klíče skupin a záznamů, rozbalené skupiny a záznamy |
  | `featuresPanel.ts` (zůstává) | odkazy na prvky stránky, `showFeatures`, `hideFeatures`, `selectFeatureInPanel`, zvýraznění a zoom (pokud je #22 nepřesunulo do úložiště výběru), `initFeaturesPanel`, změna šířky |

  **`main.ts`**
  | Nový modul | Obsah |
  |---|---|
  | `app/projectsController.ts` | `currentJvfLayers`, `currentObjekty` (s funkcemi pro čtení), `zoomToProjectExtent`, `rebuildAll`, `onJvfLoaded` |
  | `app/pickInteraction.ts` | výběr a najetí kurzorem pro 2D i 3D (`:506-698`) |
  | `app/headerActions.ts` | tlačítka kontroly, Přehledu prvků, exportu, zpětné vazby a mobilního panelu |
  | `main.ts` (zůstává) | vytvoření mapy, propojení modulů, ladicí rozhraní |

- **R7 — Směr závislostí se dodržuje.** Nové moduly ctí pravidlo z #21
  (`state` ← `style` ← `map` / `viewer3d` ← `ui` ← `app` / `main`); pokud
  pravidlo v ESLintu ještě složku `style/` nebo `app/` nezná, doplnit ji.
  Žádný nový cyklus: `npx madge --circular` (nebo pravidlo `import/no-cycle`
  z #21) nesmí hlásit víc cyklů než před úkolem.
- **R8 — Odkazy na prvky stránky při načtení modulu.** `featuresPanel.ts`
  je bere hned při importu (`:51-59`). Nové moduly je dostanou jako
  parametr nebo je vyhledají až ve funkci — nesmí se zavést další čtení
  stránky při importu.
- **R9 — Dokumentace struktury.** Po dokončení aktualizovat strom ve
  `CLAUDE.md` (sekce „Struktura projektu", část `jvf_viewer/`). `CHANGELOG`
  a O aplikaci se nemění — uživatel nic nového nevidí.
- **Mimo rozsah:** `analytics-page/app.ts` (1 044 řádků), `ui/infoModal.ts`
  (text), `viewer3d/terrain.ts`, `ui/toggle3d.ts` (řeší #21), změny
  v knihovnách.

## Implementace

Pořadí je v `TASKS.md`. U každého kroku stejný postup:

1. Vytvořit nový soubor, přesunout funkce a jejich soukromé konstanty.
2. V původním souboru nechat `export { … } from './novy.js'` pro vše, co
   bylo veřejné (R3); soukromé funkce, které teď potřebuje víc modulů,
   vyvézt z nového modulu, ne z původního.
3. Opravit importy (včetně přípony `.js`, jak je v projektu zvykem).
4. Spustit kontroly (R2). Ověřit, že se nezměnil počet řádků kódu víc než
   o importy a vývozy: `git diff --stat` má u původního a nového souboru
   srovnatelný počet odebraných a přidaných řádků.

Zvláštní pozornost:
- **`sceneState.ts` (R4):** `initThreeScene` definuje `animFrameId` přes
  `Object.defineProperty` (`threeScene.ts:1131-1134`) — zachovat beze změny.
  Předvolby (`terrainVisible`, `currentBasemap`, …) se dnes mění přiřazením
  v různých funkcích; v novém modulu pro ně udělat dvojice funkcí pro čtení
  a zápis, ne vyvážet proměnné `let`.
- **`sceneBuilder.ts`:** `buildSceneObjects` plní `spriteObjects` a volá
  `addZapisHalo`, `getSvgTexture`, `computeObjectVisibility` — závisí na
  `zapisHalo3d`, `sprites3d` a `visibility3d`; ty proto musí vzniknout dřív.
- **`style/resolveStyle.ts`:** `jvfLayers.ts:60` vyváží `LAYER_COLORS`
  z `jvf-parser` — nechat, používají ho panely.
- **`app/pickInteraction.ts`:** potřebuje `olMap`, `currentJvfLayers`
  a funkce panelů — předat při inicializaci (`setupPickInteraction({ … })`),
  nedělat z nich globální vývozy.
- **Ladicí rozhraní** (`main.ts:138-157`) používají e2e testy — klíče
  objektu `__jvfDebug` se nesmí změnit.

## Verifikace (end-to-end)

Po každém úkolu a na konci:
1. `npm run typecheck && npm run lint && npm test` (kořen repozitáře) —
   zelené.
2. `cd jvf_viewer && npx playwright test` — všechny testy zelené (stejný
   počet jako před úkolem; test, který padá jen při běhu celé sady, pustit
   samostatně třikrát a zapsat do resume).
3. `cd jvf_viewer && npx vite build` — build projde, velikost úvodního
   balíku se nezměnila o víc než 1 %.
4. Žádný nový cyklus závislostí (R7).
5. Ručně v prohlížeči (`npm run dev`): načíst `ukazka_ZPS.xml`
   a `zxml_nadrazi.xml`; ve 2D i 3D vyzkoušet výběr prvku, zvýraznění,
   filtry, skrytí vrstvy, měření, terén s podkladem a změnové věty — stejné
   chování jako před zadáním.
6. Na konci: žádný z dotčených souborů nemá víc než zhruba 600 řádků
   (`wc -l`); výjimky zdůvodnit v resume.
