# Zadání: Stav zobrazení (2D / 3D, motiv) do `state/` a hlídaný směr závislostí

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Viewer má čisté stavové moduly ve `state/` (viditelnost vrstev, filtr prvků,
změnové věty), ale dva základní stavy do nich nepatří: **„je aktivní 2D,
nebo 3D"** a **motiv (světlý / tmavý)** žijí v UI modulu `ui/toggle3d.ts`.
Důsledky, které našla revize architektury (2026-12-22):

- moduly v `map/` importují z `ui/` (špatný směr),
- `ui/toggle3d.ts` je v importním cyklu s `ui/errorPanel.ts` i
  `ui/featuresPanel.ts`,
- motiv se čte z atributu `data-theme` na `<html>` a změna se sleduje přes
  `MutationObserver`,
- směr závislostí nic nehlídá, takže se podobné vazby přidávají dál.

**Výsledek:** stav 2D / 3D a motiv jsou ve `state/`, mezi moduly `ui/` není
cyklus, `map/` neimportuje z `ui/`, `state/` neimportuje z `map/` a pravidlo
v ESLintu další porušení směru nepustí. **Chování aplikace se nemění.**

Zadání je přípravou pro `synchronizace-zobrazeni` (#22) a
`rozdeleni-velkych-modulu` (#26); má mu předcházet `unit-testy-vieweru` (#20).

## Ověřený předpoklad (load-bearing)

Cesty relativní k `jvf_viewer/src/`, řádky platí pro `develop` `f6a3c5b`.

**Stav 2D / 3D**
- `ui/toggle3d.ts:37` — `let is3dActive = false;` Posluchači:
  `viewModeListeners` (`:122`), `onViewModeChange` (`:124-127`),
  `notifyViewMode` (`:129-131`), `getIs3dActive` (`:133-135`).
- Přepnutí: `switchTo3d` (`:508-558`) nastaví příznak a **hned** oznámí
  (`:513-514`), teprve potom staví scénu (`initThreeScene`, `:537`) a na
  konci volá `reapplyActiveHighlight()` a `reapplyActiveFeatureHighlight()`
  (`:547-548`). `switchTo2d` (`:560-594`) oznámí na `:565-566` a zvýraznění
  obnoví až v `setTimeout(…, 50)` po `olMap.updateSize()` (`:589-593`).
  **Existují tedy dva okamžiky:** „příznak se změnil" a „nové zobrazení je
  připravené".
- Kdo stav čte (`getIs3dActive` / `onViewModeChange`): `main.ts:34,112,293,296,475,669,688,695`;
  `map/measure.ts:61,485,605`; `map/parcelQuery.ts:29,222,224,249,323,327,334`;
  `ui/featuresPanel.ts:9,285,313`; `ui/errorPanel.ts:7,94`;
  `ui/attributeFilter.ts:6,192`; `ui/feedbackModal.ts:11,123`.

**Cykly**
- `ui/toggle3d.ts:29-30` importuje `reapplyActiveHighlight` z `errorPanel`
  a `reapplyActiveFeatureHighlight` z `featuresPanel`.
- `ui/errorPanel.ts:7` a `ui/featuresPanel.ts:9` importují z `toggle3d`
  `getIs3dActive` a `notifyMapAreaResized`.
- `notifyMapAreaResized` (`ui/toggle3d.ts:155-171`) jen přepočítá velikost
  3D plátna podle `#map-area` (volá `resizeThreeScene`); volají ji
  `errorPanel.ts:227,238` a `featuresPanel.ts:726,736`.
- Pořadí inicializace panelů: `main.ts:159` (`initErrorPanel`) před
  `main.ts:162` (`initFeaturesPanel`), `setup3dToggle` až `main.ts:216`.

**Motiv**
- `ui/toggle3d.ts:259-293` — `applyTheme` zapíše `data-theme` na `<html>`
  (`:268`), barvu `theme-color`, pozadí 3D scény (`setThreeBackground`,
  `:273`) a `#map-area` (`:274`) a ikonu tlačítka. „Stav" je uložený
  v `themeBtn.dataset['theme']` (`:276,287,293`); výchozí hodnota je
  v `index.html:146` (`data-theme="light"`). Motiv se neukládá mezi
  návštěvami.
- Čtení motivu mimo toggle3d: `map/overlayCatalog.ts:103-105`
  (`isDarkTheme()` čte `document.documentElement.dataset['theme']`),
  `map/overlayLayers.ts:126` (`MutationObserver` na `data-theme`).
  CSS (`m3.css`, `app-m3.css`, `app-themes.css`) se řídí atributem
  `data-theme` — ten **zůstává**.

**Směr závislostí dnes** (počty souborů, zjištěno hledáním importů)
- `map → ui`: `map/cuzk.ts:6-7` (`ui/mapCard`, `ui/m3Slider`),
  `map/measure.ts:61`, `map/parcelQuery.ts:29` (obojí `ui/toggle3d`).
- `state → map`: `state/overlays.ts:7` importuje `OVERLAYS`, `OverlayDef`
  z `map/overlayCatalog.ts`. Ten importuje jen `map/dtmCatalog.ts` (`:7`),
  který nemá žádné importy (čistá data).
- `map → viewer3d`: `map/measure.ts:71` (`viewer3d/measure3d`),
  `map/parcelQuery.ts:30-32` (`quickClick`, `threeScene`, `parcel3d`).
- `viewer3d → map`: `viewer3d/threeScene.ts:12,51` (`map/jvfLayers`,
  `map/overlayCatalog`), `viewer3d/lineSymbols3d.ts:16-17`,
  `viewer3d/basemapTexture.ts:24` (`map/cuzk` — konstanty dlaždic),
  `viewer3d/measure3d.ts:42` (`map/measureMath`).
- `state`, `util` neimportují z `ui/` ani `viewer3d/`. `analytics.ts`
  importuje jen `state/measureConsent` a `feedbackSurvey` (`analytics.ts:31-33`)
  a je importována z `map/` i `viewer3d/` (`map/cuzk.ts:5`, `map/olMap.ts:6`,
  `map/parcelQuery.ts:33`, `viewer3d/threeScene.ts:53`).
- `map/cuzk.ts` míchá vrstvy (`createZmLayer` `:55`, `createOrtofotoLayer`
  `:69`, konstanty `CUZK_TILE_ORIGIN`, `CUZK_RESOLUTIONS`) s UI přepínačem
  podkladu (`setupBaseLayerSwitcher`, `:83`), který jediný potřebuje `ui/`.

**ESLint**
- Kořenový `eslint.config.mjs` (flat config) má jen `@eslint/js`,
  `typescript-eslint`, `eslint-config-prettier`; ESLint `^10.7.0`
  (`package.json:33-39`). Žádný plugin pro importy.

## Architektonické rozhodnutí

- **R1 — `state/viewMode.ts`.** Exporty: `getIs3dActive()`,
  `setIs3dActive(on)` (volá jen `toggle3d`), `onViewModeChange(listener)`
  (okamžik „příznak se změnil" — přesně jako dnes) a nově
  `onViewModeApplied(listener)` + `notifyViewModeApplied()` (okamžik „nové
  zobrazení je připravené"). Názvy `getIs3dActive` / `onViewModeChange` se
  zachovají, mění se jen cesta importu.
- **R2 — Obnovení výběru přes `onViewModeApplied`.** `errorPanel` a
  `featuresPanel` se přihlásí samy (v `initErrorPanel` / `initFeaturesPanel`)
  a `toggle3d` už je neimportuje. `notifyViewModeApplied()` se volá přesně
  tam, kde dnes stojí dvojice `reapply…` (`toggle3d.ts:547-548` a
  `:591-592`). Pořadí zůstává: nejdřív chyby, pak prvky (dané pořadím
  inicializace v `main.ts:159,162`) — zapsat komentářem.
- **R3 — `notifyMapAreaResized` do `viewer3d/canvasResize.ts`** (čte
  `state/viewMode`, volá `resizeThreeScene`). `ui → viewer3d` je povolený směr.
- **R4 — `state/theme.ts`.** `type Theme = 'light' | 'dark'`, `getTheme()`,
  `setTheme(theme)`, `subscribeTheme(listener)`. Výchozí `'light'`.
  Promítnutí do DOM (atribut `data-theme`, `theme-color`, pozadí, ikona)
  zůstává v `toggle3d.ts` jako posluchač. `map/overlayCatalog.isDarkTheme`
  a `MutationObserver` v `map/overlayLayers.ts:126` se nahradí čtením /
  odběrem `state/theme`. Ukládání motivu mezi návštěvami se **nepřidává**.
- **R5 — Katalog překryvů jako data do `state/`.** `map/dtmCatalog.ts` a
  datová část `map/overlayCatalog.ts` (typy, `DTM_OVERLAY`, `KN_OVERLAY`,
  `OVERLAYS`) se přesunou do `state/dtmCatalog.ts` a
  `state/overlayCatalog.ts`. `isDarkTheme` zanikne (nahradí ji `getTheme`),
  `themedLayerNames` se přesune tamtéž (čte `state/theme`). Tím zmizí
  `state → map`.
- **R6 — `map/cuzk.ts` bez UI.** `setupBaseLayerSwitcher` se přesune do
  `ui/baseLayerSwitcher.ts`; v `map/cuzk.ts` zůstanou vrstvy a konstanty.
- **R7 — Cílový směr:** `util` a `state` jsou spodek (`state` smí importovat
  `util` a `jvf-*`), nad nimi `map` a `viewer3d`, nad nimi `ui`, nahoře
  `main.ts`. `analytics.ts` a `feedbackSurvey.ts` jsou průřezové a smí je
  importovat kdokoli; samy smí importovat jen `state/`.
- **R8 — Vazby `map ↔ viewer3d` se v tomto zadání neřeší**, jen zmrazí.
  Sdílený vzhled a matematika (`jvfLayers`, `lineSymbols.generated`,
  `measureMath`, konstanty z `cuzk`) patří do neutrálního modulu — to dělá
  `vzhled-prvku-jedno-misto` (#23) a `rozdeleni-velkych-modulu` (#26).
  Nástroje „měření" a „dotaz na parcelu" (`map/measure.ts`,
  `map/parcelQuery.ts`) obsluhují obě zobrazení a zůstávají, kde jsou.
  Pravidlo ESLintu dnešní páry z „Ověřeného předpokladu" vyjmenuje jako
  výjimky; **nové** se nepovolí.
- **R9 — Hlídání bez nové závislosti, kde to jde.** Směr hlídá vestavěné
  pravidlo `no-restricted-imports` (`patterns`) v blocích `files:` pro
  jednotlivé složky. Cykly hlídá skript `lint:cycles` (`madge --circular
  --extensions ts jvf_viewer/src`, `madge` jako dev závislost v kořeni),
  spouštěný z `npm run lint`. Pokud `madge` nezvládne ESM importy s příponou
  `.js`, použít `dpdm`; volbu zapsat do resume.
- **R10 — Žádná změna chování.** Stejné pořadí oznámení, stejné okamžiky,
  stejné texty. Žádný řádek do `CHANGELOG.md` ani `infoModal.ts`.

## Implementace

### A. `state/viewMode.ts` (R1–R3)
1. Nový modul; `toggle3d.ts:37,122-135` smazat a nahradit importy.
   `switchTo3d` / `switchTo2d` volají `setIs3dActive` (oznámí změnu) a na
   místech `:547-548`, `:591-592` `notifyViewModeApplied()`.
2. Všechny čtenáře (seznam v „Ověřeném předpokladu") přepnout na
   `../state/viewMode.js`. `main.ts:34` si z `toggle3d` nechá jen
   `setup3dToggle`, `reloadThreeSceneData`.
3. `errorPanel.ts` a `featuresPanel.ts`: odběr `onViewModeApplied` v `init*`;
   exporty `reapplyActiveHighlight` / `reapplyActiveFeatureHighlight`
   přestanou být potřeba zvenku (ponechat jako neexportované).
4. `viewer3d/canvasResize.ts` s `notifyMapAreaResized`; čtyři volání přepnout.

### B. `state/theme.ts` (R4)
1. Nový modul. `toggle3d.ts:259-293`: `applyTheme` se stane posluchačem
   `subscribeTheme`; klik na tlačítko volá `setTheme(next)`; úvodní
   aplikace zůstává (`:293`) — z `getTheme()`.
2. `map/overlayLayers.ts:126` → `subscribeTheme(sync)`.

### C. Katalog překryvů a `cuzk` (R5, R6)
1. Přesun `dtmCatalog.ts`, datové části `overlayCatalog.ts` a
   `themedLayerNames` do `state/`; upravit importy v `state/overlays.ts:7`,
   `ui/overlayPanel.ts:8`, `viewer3d/threeScene.ts:51`,
   `map/overlayLayers.ts:21-22`, `map/parcelQuery.ts:26`.
2. `ui/baseLayerSwitcher.ts` ← `setupBaseLayerSwitcher`; `main.ts:16`.

### D. Hlídání (R7–R9)
1. `eslint.config.mjs`: bloky `files: ['jvf_viewer/src/state/**']` (zákaz
   `../ui/*`, `../map/*`, `../viewer3d/*`, `../main*`), `util/**` (totéž +
   `../state/*`), `map/**` a `viewer3d/**` (zákaz `../ui/*`, `../main*`;
   výjimky R8 přes `eslint-disable-next-line` s odkazem na toto zadání
   u vyjmenovaných řádků, nebo přesnějším vzorem), `ui/**` (zákaz `../main*`).
2. `lint:cycles` v kořenovém `package.json`, zapojit do `lint`.
3. `CLAUDE.md`: krátký odstavec „Směr závislostí ve vieweru".

## Verifikace (end-to-end)

- `npm run typecheck && npm run lint && npm test` zelené; `lint` hlásí
  0 cyklů v `jvf_viewer/src`.
- Hledání v `jvf_viewer/src`:
  - `grep -rnE "from '\.\./ui/" map viewer3d state util` → nic,
  - `grep -rnE "from '\.\./(map|viewer3d|ui)/" state util` → nic,
  - `grep -n "toggle3d" ui/errorPanel.ts ui/featuresPanel.ts` → nic,
  - `grep -rn "MutationObserver" .` → žádný výskyt kvůli `data-theme`.
- Zkouška pravidla: dočasně přidat do `state/layerVisibility.ts` import
  z `../ui/toggle3d.js` → `npm run lint` skončí chybou; vrátit.
- **Celá e2e sada zelená** (`cd jvf_viewer && npx playwright test`). Zvlášť:
  přepnutí 2D ↔ 3D s vybraným prvkem a s vybranou chybou (výběr se přenese
  oběma směry), měření a dotaz na parcelu se při přepnutí ukončí, tmavý
  motiv přepne podvrstvy překryvů, otevření / zavření postranního panelu ve
  3D přepočítá plátno.
- Ručně (`npm run dev`, `ukazka_ZPS.xml`): vybrat prvek, přepnout do 3D
  a zpět; přepnout motiv ve 2D i ve 3D se zapnutým překryvem DTM.
