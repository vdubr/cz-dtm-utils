# Úkoly: Jedno místo, které propisuje stav do 2D i 3D

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–E, rozhodnutí R1–R9). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

**Předpoklad:** hotová zadání `unit-testy-vieweru` (#20) a
`stav-zobrazeni-a-smer-zavislosti` (#21). Pokud `state/viewMode.ts` nebo
Vitest ve vieweru neexistují, zadání **nespouštět** a nahlásit.

---

- [x] **T1 — Čistá funkce viditelnosti záznamu** — README §A, R3
  - `state/recordVisibility.ts` (`RecordTags`, `isRecordVisible`) + testy.
    `computeObjectVisibility` a `isJvfFeatureDisplayed` jako obálky, které
    dál čtou dnešní jednotlivé vlastnosti (značky se sjednotí v T2).
    3D zatím dál používá `hiddenLayers` (předá výsledek jako `layerVisible`).
  - **Závislosti:** žádné.
  - **Akceptace:** testy `recordVisibility.test.ts` zelené (každá dimenze,
    průnik, `includeLayer`); pravidlo viditelnosti není v `threeScene.ts`
    ani `jvfLayers.ts` rozepsané po dimenzích; e2e testy filtrů a karty
    Změny zelené.

- [ ] **T2 — Značky záznamu jedním objektem** — README §A, R4
  - `buildRecordTags`; zápis na pěti místech (2D 2×, 3D 3×) přes ni;
    obálky čtou `jvfTags`. Staré vlastnosti odstranit jen tam, kde nemají
    čtenáře (ověřit hledáním v `src/` i `e2e/`, seznam do resume).
  - **Závislosti:** T1.
  - **Akceptace:** `grep -n "set('jvfLevel'\|userData\['jvfLevel'\]"
    jvf_viewer/src -r` nic nevrátí (totéž pro `jvfProjectId`, `jvfPart`,
    `jvfAttrs`); celá e2e sada zelená (výběr klikem, filtry, export do CAD
    podle filtru, `__jvfDebug`).

- [ ] **T3 — 3D scéna bez kopie skrytých vrstev** — README §B, R5
  - Odstranit `hiddenLayers`, číst `isLayerVisible`; jedna
    `refreshThreeVisibility(scope?)` místo tří funkcí; zrušit
    `resetThreeLayerVisibility`.
  - **Závislosti:** T1.
  - **Akceptace:** `grep -n "hiddenLayers\|resetThreeLayerVisibility"
    jvf_viewer/src -r` ukazuje jen `state/layerVisibility.ts`; e2e: vrstva
    skrytá ve 2D zůstane skrytá po přepnutí do 3D a po přestavbě scény
    (změna převýšení); po načtení nového souboru jsou všechny vrstvy vidět.

- [ ] **T4 — `view/viewSync.ts`: jediný odběr kvůli zobrazení** — README §C, R1/R2/R9
  - Přesun odběrů z `main.ts`, `featuresPanel.ts`, `changesetToggle.ts`;
    přichytávání měření; pravidlo ESLintu pro `view/**`.
  - **Závislosti:** T3.
  - **Akceptace:** nový e2e test „filtr se propíše i bez otevření Přehledu
    prvků" zelený; `featuresPanel.ts` neimportuje `applyFeatureFilter` /
    `refreshThreeVisibility` a nevolá `olLayer.changed()`;
    `ui/changesetToggle.ts` neimportuje z `viewer3d/`; při jedné změně
    filtru proběhne jeden průchod 3D scénou (ověřit dočasným počitadlem,
    výsledek do resume); `npm run lint` zelený.

- [ ] **T5 — Stav výběru a jedno zvýraznění** — README §D, R6/R7/R8
  - `state/selection.ts` + testy; `view/highlight.ts`; nahradit sedm míst
    s větvením 2D / 3D; obnova po přepnutí zobrazení ve `viewSync`
    (panely přestanou odebírat `onViewModeApplied`).
  - **Závislosti:** T4.
  - **Akceptace:** `grep -rn "highlightThreeFeature\|zoomToThreeFeature\|highlightFeature("
    jvf_viewer/src/ui jvf_viewer/src/main.ts` nic nevrátí (volá je jen
    `view/highlight.ts`); pravidla (a)–(d) z R8 ověřená e2e testy (stávající
    + doplněné, kde chybí — vyjmenovat v resume); výběrová karta: náhled
    řádku a návrat zvýraznění na původní výběr fungují ve 2D i 3D.

- [ ] **T6 — Dokumentace, výkon, závěrečné ověření** — README §E + Verifikace
  - Odstavec v `CLAUDE.md`; měření času přepnutí filtru před / po na
    `zxml_ukazkova_data.xml`; celá e2e sada; ruční průchod.
  - **Závislosti:** T1–T5.
  - **Akceptace:** všechny body „Verifikace" splněné; rozdíl času do 10 %
    (čísla v resume); `git diff --stat` proti začátku zadání neobsahuje
    `CHANGELOG.md` ani `ui/infoModal.ts`.

---

## Poznámky pro `/make-tasks`
- **Žádná změna chování (R8).** Když jedno z pravidel (a)–(d) nejde
  zachovat, zastav T5 a nahlas to — rozhodnutí patří uživateli.
- **Ve 2D vrstvu skrývá `olLayer`, ne stylová funkce** (`includeLayer:
  false`). Nepřesouvej skrývání vrstev do stylu — rozbilo by to
  `displayedJvfFeatures` i výkon.
- Lemy změn ve 2D se obnovují přes událost `change` datové vrstvy
  (`jvfLayers.ts:795,814`) — stačí `olLayer.changed()`, lemy neřeš zvlášť.
- `matchesFeatureFilter` (tabulka Přehledu prvků) neměň — má jiný rozsah
  než viditelnost v mapě.
- Odběry, kterými panel překresluje **sám sebe** (seznam, čipy, odznak
  filtru, panel vrstev, panel projektů), zůstávají v panelech.
- T2: značky čte i e2e přes `__jvfDebug` a export do CAD přes filtr — před
  odstraněním vlastnosti hledej i v `jvf_viewer/e2e/`.
- Řádky v README platí pro `f6a3c5b`; po zadání #21 se posunou — orientuj se
  podle názvů funkcí.
- Po každém úkolu: review → typecheck / lint / `npm test` / e2e → oprava →
  resume do `../finished/T<N>.md` → commit. Nikdy nezasahovat do `main`.
