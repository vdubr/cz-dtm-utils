# Zadání: Jedno místo, které propisuje stav do 2D i 3D (viditelnost, filtry, výběr)

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Stav „co se má kreslit" je ve vieweru vedený dobře — tři malé stavové moduly
(`state/layerVisibility.ts`, `state/featureFilter.ts`,
`state/changesetToggle.ts`). Slabé místo je, **kdo jejich změny propisuje do
2D mapy a 3D scény**. Revize architektury (2026-12-22) zjistila, že to dělají
tři různá místa a jedno z nich je panel:

- viditelnost vrstev propisuje `main.ts`,
- filtr prvků propisuje **panel Přehled prvků** — mapa se tedy přefiltruje
  jen proto, že panel při startu zaregistroval svůj odběr,
- změnové věty propisuje UI modul karty „Změny".

K tomu má 3D scéna **vlastní kopii** skrytých vrstev, pravidlo „je záznam
vidět" je napsané dvakrát (zvlášť pro 2D a 3D) a větvení „jsem ve 3D →
zvýrazni ve scéně, jinak v mapě" se opakuje na sedmi místech. Přidat nový
rozměr filtru dnes znamená upravit 4–5 souborů a nic nehlídá, že se na
některé zobrazení nezapomene.

**Výsledek:** jeden modul odebírá stavové moduly a propisuje změny do obou
zobrazení; jedna čistá funkce rozhoduje o viditelnosti záznamu; 3D scéna
nemá vlastní kopii stavu; výběr prvku je jeden stav a zvýraznění jedna
funkce. **Chování aplikace se nemění.**

Závisí na `unit-testy-vieweru` (#20) a `stav-zobrazeni-a-smer-zavislosti`
(#21, zavádí `state/viewMode.ts` a pravidla směru závislostí).

## Ověřený předpoklad (load-bearing)

Cesty relativní k `jvf_viewer/src/`, řádky platí pro `develop` `f6a3c5b`
(po zadání #21 se některé posunou — hledej podle názvů funkcí).

**Kdo dnes propisuje stav**
- **Viditelnost vrstev:** `main.ts:169-177` — odběr
  `subscribeLayerVisibility`: pro každou vrstvu `olLayer.setVisible(…)`
  (`:173`), `setThreeLayerVisible(key, visible)` (`:174`) a
  `refreshMeasureSnap()` (`:176`).
- **Filtr prvků:** `ui/featuresPanel.ts:875-889` — odběr
  `subscribeFeatureFilter` uvnitř inicializace panelu: překreslí panel
  a potom `olLayer.changed()` pro všechny vrstvy (`:885-887`) a
  `applyFeatureFilter()` na 3D scéně (`:888`). Přichytávání měření zvlášť:
  `main.ts:189` (`subscribeFeatureFilter(refreshMeasureSnap)`).
- **Změnové věty:** `ui/changesetToggle.ts:97-101` — odběr
  `subscribeChangesetToggle`: `syncUi()`, `refreshAllLayers()` (`:179-183`,
  `olLayer.changed()` pro všechny vrstvy) a `applyChangesetHighlight()` ve
  3D (`:100`). Přichytávání měření zvlášť: `main.ts:190`.
- Lemy změn ve 2D se obnovují samy: `map/jvfLayers.ts:795`
  (`olLayer.on('change', () => haloLayer.changed())`) a `:814`
  (viditelnost lemu kopíruje viditelnost vrstvy).

**Pravidlo viditelnosti záznamu je dvakrát**
- 3D: `viewer3d/threeScene.ts:263-275` `computeObjectVisibility(obj)` —
  vrstva (`hiddenLayers`), změnové věty (`isShowZapis`), úroveň
  (`isLevelVisible`), projekt (`isProjectVisible`), obsahová část
  (`isContentPartVisible`), atribut (`isAttributeVisible`); čte z
  `obj.userData` (`LAYER_KEY_TAG`, `jvfZapisObjektu`, `jvfLevel`,
  `jvfProjectId`, `jvfPart`, `jvfAttrs`).
- 2D: `map/jvfLayers.ts:631-638` `isJvfFeatureDisplayed(feature)` — tytéž
  dimenze **kromě vrstvy** (tu ve 2D nese vrstva sama — komentář `:629`);
  čte z vlastností prvku stejných názvů. Používá ji stylová funkce dat
  (`:769`) i lemů (`:791`) a `displayedJvfFeatures` (`:641-646`).
- Třetí, příbuzná funkce pro tabulku: `state/featureFilter.ts:198-204`
  `matchesFeatureFilter(zaznam)` (úroveň, projekt, atribut — bez obsahové
  části a změnových vět).

**Značky záznamu se zapisují na třech místech**
- 2D: `map/jvfLayers.ts:710-719` (části MultiCurve) a `:728-738`.
- 3D: `viewer3d/threeScene.ts:832-840` (čáry MultiCurve), `:851-860`
  a kopie na „puntík" `:866-871`.

**Kopie skrytých vrstev ve 3D**
- `viewer3d/threeScene.ts:244` `const hiddenLayers = new Set<string>()`
  s komentářem, že stav musí přežít zánik scény (`:239-243`). Zapisuje
  `setThreeLayerVisible` (`:1166-1179`), maže `resetThreeLayerVisibility`
  (`:1185-1187`), kterou volá `main.ts:400`.
- Zdroj pravdy přitom existuje a zánik scény přežije sám:
  `state/layerVisibility.ts:12` (modulová množina), `isLayerVisible(key)`
  (`:20-22`); `rebuildAll` ji nuluje hned vedle (`main.ts:403`). Klíč je
  v obou případech `resolveLayerKey(ot)` (`threeScene.ts:697`, `main.ts:171`).

**Funkce 3D scény pro přepočet viditelnosti** — všechny procházejí scénu
a volají totéž: `setThreeLayerVisible` (`:1170-1178`),
`applyChangesetHighlight` (`:1203-1217`, navíc zapíná / vypíná lem),
`applyFeatureFilter` (`:1228-1236`).

**Výběr a zvýraznění**
- Výběr prvku: `ui/featuresPanel.ts:65` `activeTarget`; výběr chyby:
  `ui/errorPanel.ts:23` `activeError`.
- Větvení 2D / 3D pro zvýraznění a přiblížení:
  `ui/featuresPanel.ts:282-296` (`applyHighlight`), `:312-323`
  (`restoreActiveHighlight`, bez přiblížení); `ui/errorPanel.ts:91-105`;
  `main.ts:578-582` (výběr klikem, bez přiblížení) a `:599-603` (náhled
  z výběrové karty); přiblížení na rozsah `main.ts:109-120` a
  `ui/attributeFilter.ts:192`.
- Zrušení zvýraznění vždy v obou zobrazeních najednou:
  `ui/featuresPanel.ts:256-257,731-732`, `ui/errorPanel.ts:76-77,232-233`,
  `main.ts:398-399`.
- Stavební kameny: 2D `map/highlight.ts:50,59,66` (`highlightFeature`,
  `clearHighlight`, `zoomToFeature`) + `findFeature(layers, elementName,
  objectId)`; 3D `viewer3d/threeScene.ts:1777,1801,1976`
  (`clearThreeHighlight`, `highlightThreeFeature`, `zoomToThreeFeature`).

**Odvozená data**
- `main.ts:105-106` `currentJvfLayers` / `currentObjekty` — přepočítává je
  `rebuildAll` (`main.ts:395-…`); panely je dostávají jako funkci
  (`main.ts:159-164`).

## Architektonické rozhodnutí

- **R1 — Nová vrstva `view/`** mezi zobrazeními a UI: smí importovat
  `state/`, `util/`, `map/`, `viewer3d/`; nesmí `ui/` ani `main`. `ui/` a
  `main.ts` smí importovat `view/`. Pravidla ESLintu ze zadání #21 se o tento
  blok rozšíří.
- **R2 — `view/viewSync.ts`** je **jediné** místo, které odebírá
  `subscribeLayerVisibility`, `subscribeFeatureFilter` a
  `subscribeChangesetToggle` **kvůli zobrazení** a propisuje je do 2D, 3D
  a přichytávání měření. Inicializuje se jednou z `main.ts`
  (`initViewSync({ getLayers })`). Panely si nechají jen odběry, kterými
  překreslují **samy sebe**.
- **R3 — Jedna čistá funkce viditelnosti** `isRecordVisible(tags, opts)`
  ve `state/recordVisibility.ts`. `RecordTags = { layerKey?, zapis?, level?,
  projectId?, part?, attrs? }`; `opts.includeLayer` (3D `true`, 2D `false` —
  ve 2D vrstvu dál nese `olLayer`). Pořadí kontrol jako dnes ve 3D.
  `computeObjectVisibility` a `isJvfFeatureDisplayed` zůstanou jako tenké
  obálky, které jen přečtou značky a zavolají `isRecordVisible`.
  `matchesFeatureFilter` se **nemění** (tabulka má záměrně jiný rozsah).
- **R4 — Značky záznamu jako jeden objekt.** `buildRecordTags(ot, zaznam,
  …)` ve `state/recordVisibility.ts` vrátí `RecordTags`; 2D i 3D ho uloží
  pod **jednou** vlastností (`jvfTags`). Dosavadní jednotlivé vlastnosti,
  které čte jiný kód (`jvfObjectId`, `jvfDtmId`, `jvfElementName`,
  `jvfGeomType`, `jvfResolvedStyle`, `jvfZapisObjektu` pro lemy, e2e háčky
  `__jvfDebug`), **zůstávají**, dokud je někdo čte — běžec před odstraněním
  každé vlastnosti ověří hledáním, že nemá čtenáře (včetně `e2e/`).
- **R5 — 3D scéna bez kopie stavu.** `hiddenLayers` v `threeScene.ts`
  zanikne; viditelnost vrstvy se čte z `isLayerVisible(layerKey)`.
  `setThreeLayerVisible`, `applyChangesetHighlight` a `applyFeatureFilter`
  nahradí jedna `refreshThreeVisibility(scope?)` (volitelně jen jedna
  vrstva; lemy změn přepočítá vždy). `resetThreeLayerVisibility` a její
  volání v `main.ts:400` zaniknou.
- **R6 — `state/selection.ts`.** Jeden stav výběru:
  `{ elementName, objectId, source: 'features' | 'errors' } | null`,
  `getSelection()`, `setSelection()`, `clearSelection(source?)`,
  `subscribeSelection()`. Panely si dál drží, co k výběru potřebují samy
  (`activeRow`, celý objekt chyby), ale „co je vybráno v mapě" je jen tady.
- **R7 — `view/highlight.ts`.** `highlightRef(ref, { zoom })`,
  `clearAllHighlights()`, `zoomToExtentInView(extent)`. Uvnitř jediné
  větvení podle `state/viewMode`. Všech sedm míst z „Ověřeného předpokladu"
  ho použije. Po přepnutí zobrazení (`onViewModeApplied` ze zadání #21)
  `viewSync` zvýraznění obnoví z `state/selection` — panely už odběr
  `onViewModeApplied` nepotřebují.
- **R8 — Žádná změna chování.** Zvlášť: (a) klik v mapě zvýrazní **bez**
  přiblížení, výběr řádku v panelu **s** přiblížením; (b) po přepnutí
  2D ↔ 3D se výběr obnoví **s** přiblížením (jako dnes `reapply…`);
  (c) zavření panelu zruší zvýraznění v obou zobrazeních; (d) když je
  vybraná chyba i prvek, po přepnutí vyhrává prvek (dnešní pořadí chyby →
  prvky). Pokud některé z pravidel nejde s jedním stavem výběru zachovat,
  **zastavit úkol T5 a nahlásit** — neměnit chování potichu.
- **R9 — Výkon se nezhorší.** Jedna změna stavu = nejvýše jeden průchod 3D
  scénou a jedno `olLayer.changed()` na vrstvu (dnes platí; hlídat, aby
  sloučení odběrů nezavedlo dvojí průchod).
- **Mimo scope:** dávkování / instancování 3D geometrie, vykreslování na
  vyžádání (zadání `vykon-velkych-souboru`), rozdělení `threeScene.ts`
  a `featuresPanel.ts` (zadání `rozdeleni-velkych-modulu`), stabilní klíče
  záznamů nezávislé na počtu projektů.

## Implementace

### A. `state/recordVisibility.ts` (R3, R4)
- `RecordTags`, `buildRecordTags`, `isRecordVisible` + testy (Vitest):
  každá dimenze zvlášť, průnik, `includeLayer` zap / vyp, záznam bez
  značek (vše viditelné), změnová věta vypnutá.
- `threeScene.ts:263-275` a `jvfLayers.ts:631-638` → obálky.
- Zápis značek: `jvfLayers.ts:710-719,728-738`, `threeScene.ts:832-840,
  851-860,866-871` → `buildRecordTags` + jedna vlastnost.

### B. 3D bez kopie stavu (R5)
- `threeScene.ts:244` pryč; `refreshThreeVisibility`; úprava exportů
  a jejich volajících (`main.ts:84-85,174,400`, `featuresPanel.ts:8,888`,
  `changesetToggle.ts:12,100`).

### C. `view/viewSync.ts` (R1, R2, R9)
- Přesun odběrů z `main.ts:169-177,189-190`, `featuresPanel.ts:885-888`
  (jen část pro zobrazení — překreslení panelu zůstává), `changesetToggle.ts:99-100`
  (`syncUi()` zůstává v kartě Změny).
- `eslint.config.mjs`: blok pro `view/**`.

### D. Výběr a zvýraznění (R6–R8)
- `state/selection.ts` + testy; `view/highlight.ts`.
- Nahradit větvení na místech z „Ověřeného předpokladu"; obnova po přepnutí
  zobrazení ve `viewSync`.

### E. Dokumentace
- `CLAUDE.md`: odstavec „Jak se stav dostává do 2D a 3D" (kam přidat nový
  rozměr filtru: `state/featureFilter` → `RecordTags` → `isRecordVisible`,
  nic dalšího).
- `CHANGELOG.md` a `infoModal.ts` se nemění (R8).

## Verifikace (end-to-end)

- `npm run typecheck && npm run lint && npm test` zelené.
- Hledání v `jvf_viewer/src`:
  - `grep -rn "subscribeFeatureFilter\|subscribeLayerVisibility\|subscribeChangesetToggle" .`
    — odběry kvůli zobrazení jsou jen ve `view/viewSync.ts`; ostatní odběry
    jen překreslují vlastní panel (vyjmenovat v resume),
  - `grep -n "hiddenLayers" viewer3d/threeScene.ts` → nic,
  - `grep -rn "getIs3dActive()" ui main.ts | grep -i "highlight\|zoom"` → nic.
- **Celá e2e sada zelená.** Zvlášť testy: filtr podle atributu (tabulka, 2D,
  3D i export), filtr obsahových částí, úrovně umístění, skrytí vrstvy okem
  ve 2D i ve 3D a po přepnutí zobrazení, karta Změny (typy změn, lemy),
  výběr prvku klikem ve 2D a 3D, výběrová karta „Prvky v tomto místě"
  (náhled a návrat zvýraznění), výběr chyby topologie, měření s přichytáváním.
- Nový e2e test „filtr se propíše i bez otevření Přehledu prvků": načíst
  ukázku, **neotevřít** panel, nastavit filtr přes `__jvfDebug`
  (nebo kartu Změny / panel vrstev) → počet kreslených prvků ve 2D
  i `visibleRecords3d` ve 3D odpovídá filtru.
- Ručně (`npm run dev`): `zxml_nadrazi.xml` — skrýt vrstvu, přepnout do 3D
  (zůstane skrytá), zapnout filtr úrovně, vybrat prvek, přepnout zpět.
- Výkon: na `zxml_ukazkova_data.xml` (9 915 záznamů) změřit v konzoli čas
  přepnutí filtru před a po (`performance.now()` kolem změny stavu) — po
  refaktoru nesmí být horší o více než 10 %; čísla do resume.
