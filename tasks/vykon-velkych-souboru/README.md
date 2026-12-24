# Zadání: Výkon u velkých souborů — nejdřív změřit, pak opravit jen to, co měření ukáže

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Revize architektury (2026-12-22) vytipovala u vieweru několik míst, která
mohou u velkých souborů (desítky tisíc záznamů) brzdit: parsování a kontrola
topologie v hlavním vlákně, 2D styly vytvářené pro každý prvek v každém
snímku, 3D scéna s jedním objektem na geometrii a s nepřetržitým
překreslováním, nevirtualizovaný seznam v Přehledu prvků, three.js načítané
hned při startu a přestavba všech projektů při přidání jednoho.

**Nic z toho není změřené.** Revize jen četla kód. Proto je první úkol
měření a teprve jeho výsledek rozhodne, které z dalších úkolů se udělají.
Úkol, jehož práh měření nepřekročí, se **nedělá** — zapíše se jako
„přeskočeno, důvod: naměřeno X, práh Y".

Referenční data:
- `jvf_viewer/public/fixtures/zxml_ukazkova_data.xml` — 15 MB, 9 915 záznamů,
  98 typů objektů (největší ukázka v repu).
- `jvf_viewer/public/fixtures/ukazka_ZPS.xml` — 1,9 MB (malé srovnání).
- Větší soubor: stejný soubor načtený vícekrát jako další projekt (aplikace
  umí víc projektů, limit `MAX_PROJECTS`) — ukáže, jak čas roste s daty.

## Ověřený předpoklad (load-bearing)

Všechny odkazy jsou do `jvf_viewer/src/` ve stavu `develop` `f6a3c5b`.

**Parsování a topologie**
- Parsování běží v hlavním vlákně: `ui/fileUpload.ts:139`
  (`const data = parseJvfDtm(xml)`), voláno z `reader.onload`
  (`ui/fileUpload.ts:169`), soubor se čte přes `readAsText` (`:198`).
- Kontrola topologie běží synchronně v obsluze kliknutí:
  `main.ts:316` (`runAllChecks(p.dtm)` pro každý projekt).
- V kódu vieweru není žádný `new Worker` (hledání nic nenašlo).

**2D mapa**
- Stylová funkce vrstvy volá pro každý prvek `createStyleForGeom`
  (`map/jvfLayers.ts:764-773`), která pokaždé vytváří nové objekty
  `Style` / `Stroke` / `Fill` / `Icon` (`map/jvfLayers.ts:521-601`).
- Vrstvy mají `updateWhileInteracting: true` a `updateWhileAnimating: true`
  (`map/jvfLayers.ts:762-763`, lemy `:783-784`), takže stylová funkce běží
  i během posunu a zoomu. Komentář nad tím (`:753-759`) kompromis přiznává:
  plynulé škálování značek za cenu vyšší zátěže CPU.
- Výsledek stylu závisí na rozlišení mapy (čárkování `dashMmToPx`,
  měřítko značek `adaptiveIconScale`, strop `MAX_SYMBOL_PX`), takže
  mezipaměť musí mít v klíči i rozlišení.
- Mezipaměti už existují jen pro vyřešený vzhled, ne pro objekty stylu OL:
  `variantStyleCache` (`:441`), `dialectVariantStyleCache` (`:452`),
  `dataStyleCache` (`:477`), odvozené geometrie `derivedGeometry` (`:267`).

**3D scéna**
- Smyčka překresluje každý snímek bez ohledu na změnu:
  `viewer3d/threeScene.ts:1083-1086` (`requestAnimationFrame` +
  `renderer.render`).
- Každá geometrie záznamu je samostatný objekt (`new THREE.Line` `:636`,
  `:667`, `new THREE.Points` `:739`, `new THREE.Sprite` `:763`); slučování
  geometrie ani `InstancedMesh` se nepoužívá (hledání nic nenašlo).
- Změna viditelnosti prochází celou scénu přes `scene.traverse`:
  `setThreeLayerVisible` (`:1170`), `applyChangesetHighlight` (`:1205`),
  `applyFeatureFilter` (`:1230`).
- Značky (sprity) už optimalizované jsou: `updateSpriteVisibility` prochází
  jen seznam `spriteObjects`, ne celou scénu (`:471-499`, komentář `:226-233`).
- Přepnutí do 3D scénu vždy postaví znovu a přepnutí zpět ji zruší:
  `ui/toggle3d.ts:537` (`initThreeScene`) a `:574` (`disposeThreeScene`);
  nová data ve 3D = zrušit a postavit (`ui/toggle3d.ts:188-194`).
- Počet objektů a draw calls už jde přečíst: `getScene3dStats()`
  (`viewer3d/threeScene.ts:1933-1960`, pole `drawCalls` z
  `renderer.info.render.calls`). Vystavené je jen na vývojovém serveru přes
  `window.__jvfDebug.scene3dStats()` (`main.ts:138-157`).

**Přehled prvků**
- Seznam se při každém vykreslení celý smaže a postaví znovu:
  `ui/featuresPanel.ts:488` (`list.innerHTML = ''`).
- U rozbalené skupiny se pro **každý** záznam vytvoří i tabulka atributů,
  jen se skryje: `ui/featuresPanel.ts:633-639` (`renderAttributes(z)`,
  `display: none`).
- Hledání překresluje seznam při každém stisku klávesy, bez prodlevy:
  `ui/featuresPanel.ts:858-861`.
- Změna filtru prvků překreslí seznam, všechny 2D vrstvy i 3D scénu
  (`ui/featuresPanel.ts:875-889`).

**Načítání kódu**
- three.js importuje šest modulů ve `viewer3d/` a `threeScene.ts` staticky
  importuje devět modulů včetně `main.ts` (`main.ts:96`) a `ui/toggle3d.ts`
  (`:26`) — three.js je tedy v úvodním balíku.
- Líně se načítá jen `posthog-js` (`analytics.ts:411`), `jvf-cad`
  (`ui/exportCad.ts:102`) a `geotiff` (`viewer3d/terrain.ts:34`).

**Přestavba po změně projektů**
- `rebuildAll` (`main.ts:395-487`) při přidání nebo odebrání projektu zahodí
  vrstvy všech projektů a postaví je znovu (`removeJvfLayersFromMap` `:397`,
  smyčka přes `getProjects()` `:416-427`), překreslí panely a ve 3D celou
  scénu (`:475-477`). Zároveň resetuje viditelnost vrstev a filtr prvků
  (`:403`, `:406`).

**Co ověřené není** (zůstává na měření): skutečné časy, plynulost posunu,
velikost úvodního balíku a podíl three.js v něm. Údaj revize „hlavní balík
3,0 MB" pochází ze starého `dist/` a do zadání se nepřebírá.

## Architektonické rozhodnutí

- **R1 — Měření je první a je závazné.** T1 naměří hodnoty z tabulky níže,
  zapíše je do sekce „Výsledky měření" tohoto README (datum, stroj, prohlížeč,
  build) a u každého dalšího úkolu rozhodne „dělat / přeskočit" podle prahu.
  Bez T1 se nezačíná žádný jiný úkol.
- **R2 — Měří se produkční build, ne vývojový server.** `npm run build` a
  `npx vite preview` ve `jvf_viewer`; vývojový server zkresluje (nemini-
  fikovaný kód, moduly po jednom). Měří se v Chromiu z Playwrightu, každá
  hodnota třikrát, bere se medián.
- **R3 — Trvalé značky `performance.mark` / `performance.measure`** v kódu
  (parsování, stavba 2D vrstev, první vykreslení 2D, stavba 3D scény,
  kontrola topologie). Jsou levné, zůstanou v kódu a slouží i pro pozdější
  měření. Jména s předponou `jvf:` (`jvf:parse`, `jvf:layers2d`,
  `jvf:scene3d`, `jvf:topology`).
- **R4 — Ladicí údaje pro měření za přepínačem buildu.** `__jvfDebug` je dnes
  jen ve vývojovém serveru (`main.ts:138`). Pro měření se podmínka rozšíří na
  `import.meta.env.DEV || import.meta.env.VITE_PERF === '1'`; produkce na
  Vercelu přepínač nemá, takže se tam nic nedostane.
- **R5 — Měřicí test se nespouští v běžné sadě.** `e2e/perf.spec.ts` se
  přeskočí, pokud není `PERF=1` (`test.skip(!process.env.PERF, …)`), aby
  nezdržoval a nedělal běžnou sadu nestabilní.
- **R6 — Prahy rozhodovací brány** (referenční soubor
  `zxml_ukazkova_data.xml`, medián ze tří měření):

  | Měřená hodnota | Práh | Úkol, který práh spouští |
  |---|---|---|
  | Nejdelší blok hlavního vlákna při načtení souboru (parsování + stavba vrstev) | > 1 000 ms | T2 (parsování ve Workeru) |
  | Doba kontroly topologie | > 1 000 ms | T3 (topologie ve Workeru) |
  | Posun 2D mapy: 95. percentil doby snímku | > 33 ms (pod 30 fps) | T4 (mezipaměť 2D stylů) |
  | 3D v klidu: snímků vykreslených za 5 s bez vstupu | > 5 | T5 (vykreslovat jen při změně) |
  | 3D: draw calls na snímek **a zároveň** 95. percentil doby snímku při otáčení | > 3 000 a > 33 ms | T6 (slučování geometrie) |
  | Rozbalení největší skupiny v Přehledu prvků | > 200 ms | T7 (líné detaily, virtualizace) |
  | Překreslení seznamu na jeden stisk klávesy v hledání | > 100 ms | T7 (prodleva hledání) |
  | Úvodní balík JS po gzipu **a zároveň** podíl three.js v něm | > 500 kB a > 100 kB | T8 (líné načtení 3D) |
  | Přidání druhého stejného projektu oproti načtení prvního | > 1,5× | T9 (přestavba jen změněného projektu) |

  Prahy jsou návrh; pokud T1 ukáže, že jsou zjevně mimo (například všechno
  hluboko pod prahem, a přitom je aplikace na pohled trhaná), běžec to zapíše
  do „Výsledků měření" a zadání označí jako čekající na rozhodnutí uživatele.
- **R7 — Po každém provedeném úkolu se měření zopakuje** a zapíše se řádek
  „před / po". Úkol, který nepřinese aspoň 20 % zlepšení své hodnoty, se
  vrátí (revert) a zapíše se proč.
- **R8 — Chování aplikace se nemění.** Žádný úkol nesmí změnit, co uživatel
  vidí (výjimka: ukazatel průběhu u Workeru v T2/T3). E2E sada musí zůstat
  zelená po každém úkolu.
- **R9 — Návaznost na ostatní zadání z revize.** T2 se týká stejného místa
  jako zadání o chybách načtení (`ui/fileUpload.ts`); pokud už je hotové,
  stavět na něm. T4–T6 a T9 sahají do `map/jvfLayers.ts`,
  `viewer3d/threeScene.ts` a `main.ts` — je-li hotové zadání
  `rozdeleni-velkych-modulu` (#26), platí nové cesty souborů. T7 a zadání
  `pristupnost-panelu` (#28) sahají do stejného seznamu; virtualizace musí
  zachovat ovládání klávesnicí.
- **Mimo rozsah:** změny v knihovnách `jvf-parser` a `jvf-topology` (kromě
  toho, co je nutné pro běh ve Workeru), prostorový index v topologii, změna
  vzhledu.

## Implementace

### A. Měření (T1)
- Značky podle R3: `ui/fileUpload.ts` kolem `parseJvfDtm` (`:139`);
  `main.ts` kolem `buildJvfLayers` ve smyčce `rebuildAll` (`:416-427`) a
  kolem `runAllChecks` (`:315-319`); `viewer3d/threeScene.ts` v
  `initThreeScene` kolem `buildSceneObjects`.
- První vykreslení 2D: jednorázový posluchač `olMap.once('rendercomplete')`
  po `addJvfLayersToMap` (`main.ts:435`) → `performance.measure`.
- `main.ts:138`: podmínka podle R4; do `__jvfDebug` přidat
  `perfMeasures: () => performance.getEntriesByType('measure')`.
- `e2e/perf.spec.ts` (R5): načte ukázku přes existující `loadSample`
  (`e2e/helpers.ts:19`), přečte značky, změří posun mapy (smyčka
  `requestAnimationFrame` v `page.evaluate`, sbírá rozdíly časů snímků
  během `page.mouse` tažení), ve 3D přečte `scene3dStats()` a počet snímků
  v klidu (čítač přes `requestAnimationFrame` nestačí — počítat volání
  `renderer.render` přes `renderer.info.render.frame`), změří rozbalení
  největší skupiny a psaní do hledání. Výsledek vypíše jako tabulku do
  konzole a do `test-results/perf.json`.
- Velikost balíku: z výpisu `npx vite build` (sloupec gzip u `main-*.js`);
  podíl three.js zjistit dočasným `build.rollupOptions.output.manualChunks`
  jen pro měření (necommitovat), nebo ze source mapy.

### B. Kandidáti (T2–T9) — každý jen po překročení prahu
- **T2 Parsování ve Workeru.** Nový `src/workers/parse.worker.ts`
  (`new Worker(new URL(…, import.meta.url), { type: 'module' })`, Vite to
  umí bez nastavení). Worker dostane text XML, vrátí `JvfDtm` (strukturované
  klonování — ověřit, že `JvfDtm` neobsahuje funkce ani třídy; pokud ano,
  převést). `ui/fileUpload.ts:139` volá Worker přes `await`; chyba parsování
  se vrací jako zpráva s textem chyby. Pozor na `optimizeDeps.exclude:
  ['jvf-parser']` ve `vite.config.ts` — Worker musí jít sestavit i v
  produkčním buildu.
- **T3 Topologie ve Workeru.** Stejný vzor, `src/workers/topology.worker.ts`;
  `main.ts:315-319` čeká na výsledek, tlačítko po dobu běhu ukazuje průběh
  a je zablokované.
- **T4 Mezipaměť 2D stylů.** `WeakMap<ResolvedStyle, Map<string, Style |
  Style[]>>` s klíčem `geomType` + zaokrouhlené rozlišení (stejný krok, jaký
  používá `adaptiveIconScale`); invalidace není potřeba (`ResolvedStyle` je
  neměnný objekt sdílený záznamy téhož vzhledu — ověřit v
  `resolveStyleForZaznam`, `map/jvfLayers.ts:506-515`, že se pro stejný vzhled
  vrací tentýž objekt; pokud ne, klíčovat obsahem). Styly závislé na
  geometrii prvku (`derived`, `:267-284`) do mezipaměti nepatří.
- **T5 Vykreslování 3D jen při změně.** Příznak `needsRender` + funkce
  `requestRender()`; smyčka (`threeScene.ts:1083-1086`) kreslí jen při
  příznaku. `requestRender()` volat z ovládání kamery, animací kamery
  (`animateCameraTo` `:1997`), změn viditelnosti, zvýraznění, načtení
  textury nebo terénu, změny velikosti a z měření ve 3D
  (`viewer3d/measure3d.ts`, `parcel3d.ts`).
- **T6 Slučování geometrie.** Linie jedné vrstvy a jednoho materiálu do
  jednoho `LineSegments` s rozsahy indexů na záznam; viditelnost a zvýraznění
  přes rozsahy / atribut vrcholů; výběr (`pickFeaturesFromClient`
  `:1666`) mapuje zásah zpět na záznam. Největší zásah ze všech — dělat až
  po T5 a jen pokud práh trvá i po něm.
- **T7 Přehled prvků.** (a) tabulku atributů stavět až při rozbalení záznamu
  (`ui/featuresPanel.ts:633-639`); (b) prodleva hledání 150 ms (`:858-861`);
  (c) virtualizace řádků rozbalené skupiny jen pokud (a) a (b) nestačí.
- **T8 Líné načtení 3D.** `ui/toggle3d.ts` načte `viewer3d/threeScene.js`
  přes `import()` při prvním přepnutí do 3D; ostatní moduly, které dnes
  importují `threeScene.ts` staticky (`main.ts`, `map/parcelQuery.ts`,
  `ui/attributeFilter.ts`, `ui/changesetToggle.ts`, `ui/errorPanel.ts`,
  `ui/featuresPanel.ts`), musí volat přes tenkou fasádu, která před načtením
  nedělá nic. Je-li hotové zadání o synchronizaci zobrazení (#22), je
  fasádou jeho adaptér pro 3D.
- **T9 Přestavba jen změněného projektu.** `rebuildAll` (`main.ts:395`)
  ponechá vrstvy projektů, které se nezměnily; pozor na klíče záznamů závislé
  na počtu projektů (`isMultiProject()` v `state/projects.ts` /
  `state/zaznamId.ts`) — při přechodu z jednoho projektu na dva se klíče
  mění, takže první projekt se v tu chvíli přestavět musí.

### C. Dokumentace (T10)
- `CHANGELOG.md` `[Unreleased]` → `Změněno`: jedna položka o zrychlení
  s konkrétními čísly z měření (jen pokud se něco udělalo).
- `jvf_viewer/src/ui/infoModal.ts`: zkontrolovat, zda text o načítání
  souborů nebo o 3D odpovídá (například zmínka o průběhu při načítání).

## Výsledky měření

**T1 — 2026-12-24**, MacBook Pro Apple M1 Pro (8 jader, macOS 27.2),
Chromium 149.0.7827.55 z Playwrightu 1.61.1 v novém headless režimu
(`channel: 'chromium'` — hardwarové WebGL přes Metal; výchozí
`chromium-headless-shell` kreslí 3D softwarově přes SwiftShader a běh se
ve 3D zasekával na desítky minut), produkční build `VITE_PERF=1` nad
`f7d0cab` + značky T1, `vite preview` na portu 4173, okno 1400 × 900.
Vnější zdroje (dlaždice ČÚZK, fonty, PostHog) blokované, terén 3D vypnutý.
Referenční soubor `zxml_ukazkova_data.xml` (9 915 záznamů, 98 typů),
medián ze tří běhů (každý v nové stránce), `test-results/perf.json`.

| Měřená hodnota | Naměřeno (medián; běhy) | Práh | Úkol | Rozhodnutí |
|---|---|---|---|---|
| Nejdelší blok hlavního vlákna při načtení | **536 ms** (551 / 536 / 529) | > 1 000 ms | T2 | přeskočit |
| Kontrola topologie (`jvf:topology`) | **40 ms** (43 / 40 / 39) | > 1 000 ms | T3 | přeskočit |
| Posun 2D mapy, p95 doby snímku | **25,1 ms** (25,1 / 25,1 / 25,3) | > 33 ms | T4 | přeskočit |
| 3D v klidu, vykreslené snímky za 5 s | **224** (184 / 224 / 232) | > 5 | T5 | **dělat** |
| 3D draw calls / p95 snímku při otáčení | **10 196 / 25,4 ms** | > 3 000 **a** > 33 ms | T6 | přeskočit (snímek pod prahem) |
| Rozbalení největší skupiny (5 062 řádků) | **399 ms** (399 / 400 / 338) | > 200 ms | T7 | **dělat** |
| Překreslení seznamu na stisk klávesy | **358 ms** (358 / 348 / 373) | > 100 ms | T7 | **dělat** |
| Úvodní JS po gzipu / z toho three.js | **463,7 kB / 143,8 kB** | > 500 kB **a** > 100 kB | T8 | přeskočit (balík pod prahem) |
| Přidání druhého stejného projektu (`jvf:rebuild` 2. / 1.) | **1,8×** (121 / 67 ms) | > 1,5× | T9 | **dělat** |

Doplňkové hodnoty (medián): parsování `jvf:parse` 515 ms (= nejdelší blok
— stavba 2D vrstev `jvf:layers2d` je jen 59 ms, celá přestavba `jvf:rebuild`
67 ms), první snímek mapy s daty `jvf:render2d` 10 ms (načtení po první
snímek celkem 658 ms), stavba 3D scény `jvf:scene3d` 50 ms (10 799 objektů),
po přidání druhého projektu `jvf:layers2d` 107 ms a první snímek 99 ms.
Úvodní JS = `main-*.js` + `modulepreload` z `dist/index.html` (2 soubory);
podíl three.js je odhad ze zdrojové mapy (`scripts/measure-bundle.mjs
--modules`).

Malé srovnání `ukazka_ZPS.xml` (1 běh): nejdelší blok 129 ms, topologie
11 ms, posun p95 9,2 ms, 3D v klidu 602 snímků za 5 s (120 Hz), draw calls
1 412, rozbalení skupiny (893 řádků) 236 ms, stisk klávesy 20 ms, druhý
projekt 1,1×.

**Odchylky od zadání v měření:**
- `jvf:render2d` končí prvním snímkem mapy s novými vrstvami
  (`postrender`), ne `rendercomplete`: ta čeká i na dlaždice podkladu
  a obrázky značek a s blokovanou sítí občas nepřišla vůbec (test pak visel).
- Poměr u T9 je poměr přestavby (`jvf:rebuild`), ne celého načtení —
  parsování nového souboru a vykreslení dvojnásobku prvků přestavba
  neovlivní.
- Stisk klávesy se měří s rozbalenou největší skupinou a znakem z jejího
  názvu (skupina zůstane celá) — nejhorší běžný případ.

**Před / po (R7, stejná metodika, medián ze tří):**

| Úkol | Hodnota | Před | Po | Zlepšení |
|---|---|---|---|---|
| T5 | 3D v klidu, snímky za 5 s | 224 | **0** (0 / 0 / 0) | 100 % |
| T5 | (vedlejší) p95 snímku při otáčení | 25,4 ms | 17,1 ms | 33 % |
| T6 | brána po T5: draw calls / p95 otáčení | — | 10 196 / **17,1 ms** | práh 33 ms nepřekročen → T6 přeskočen |
| T7 (a)+(b) | rozbalení skupiny (5 062 řádků) | 399 ms | 217 ms (217 / 225 / 214) | 46 %, pořád nad prahem → (c) |
| T7 (a)+(b)+(c) | rozbalení skupiny | 399 ms | **127 ms** (141 / 127 / 125) | 68 % |
| T7 | stisk klávesy v hledání (do příštího snímku) | 358 ms | **7,6 ms** (7,1 / 7,6 / 7,8) | 98 % |
| T7 | (doplňkově) stisk → překreslený seznam, vč. prodlevy 150 ms | 358 ms | 305 ms | překreslení samo ~155 ms, jednou po dopsání |
| T9 | přidání **třetího** projektu, `jvf:rebuild` | 157,7 ms | **66,4 ms** (66 / 69 / 66) | 58 % |
| T9 | poměr 3. přestavba / načtení jednoho (akceptace ≤ 1,2×) | 2,3× | **1,0×** | — |
| T9 | poměr 2. přestavba / 1. (metrika brány R6) | 1,8× | 1,6× | beze změny záměrně — přechod 1 → 2 projekty mění klíče záznamů, první projekt se přestavět musí |

T7 (c) není virtualizace v JS, ale `content-visibility: auto` na řádcích
(prohlížeč řádky mimo pohled nestyluje ani nerozvrhuje): rozbor ukázal, že
po (a) zbývá hlavně vynucený layout ~26 000 uzlů (`list.scrollTop` po
překreslení, ~170 ms), ne JS (~30 ms). DOM zůstává celý — hledání v
prohlížeči, odrolování na vybraný řádek i budoucí ovládání klávesnicí (#28)
fungují beze změny. Zástupná výška řádku je hlídaná e2e testem.

**Rozhodnutí:** dělat T5, T7, T9; T6 se po T5 změří znovu (R6), T2, T3,
T4 a T8 se přeskakují. Prahy nejsou zjevně mimo — aplikace se na tomto
stroji chová plynule, měření potvrzuje jen to, co je zbytečná práce
(3D bez změny, seznam o tisících řádků, přestavba nezměněného projektu).

## Verifikace (end-to-end)

1. `cd jvf_viewer && VITE_PERF=1 npm run build && npx vite preview --port 4173`
2. `PERF=1 npx playwright test e2e/perf.spec.ts` → tabulka hodnot,
   `test-results/perf.json`.
3. Po každém úkolu: `npm run typecheck`, `npm test`, `npm run lint` (kořen)
   a `npx playwright test` ve `jvf_viewer` — vše zelené; pak znovu krok 2
   a zápis „před / po".
4. Ručně v prohlížeči: načíst `zxml_ukazkova_data.xml`, posouvat mapu,
   přepnout do 3D, otočit scénu, rozbalit největší skupinu v Přehledu prvků,
   spustit kontrolu topologie — aplikace se chová stejně jako před změnami.
