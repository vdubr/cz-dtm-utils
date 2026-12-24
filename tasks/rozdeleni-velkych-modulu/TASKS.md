# Úkoly: Rozdělení velkých modulů vieweru

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (rozhodnutí R1–R9, tabulky cílových modulů v R6).
Po dokončení úkolu: zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

**Společná akceptace každého úkolu (R1, R2):** `npm run typecheck`,
`npm run lint`, `npm test` v kořeni a `npx playwright test` ve `jvf_viewer`
zelené; `npx vite build` projde; žádný nový cyklus závislostí; těla
přesunutých funkcí beze změny (v `git diff` jen přesun, importy a vývozy);
veřejné funkce původního modulu jsou dál dostupné ze stejné cesty (R3).

---

- [x] **T0 — Kontrola předpokladů**
  - Ověřit v `tasks/order.md`, že zadání #20 (unit testy vieweru), #21 (stav
    zobrazení a směr závislostí) a #22 (synchronizace zobrazení) jsou DONE.
    Zapsat aktuální počty řádků čtyř modulů a aktuální polohy bloků
    (README „Ověřený předpoklad" vznikl před těmito zadáními).
  - **Závislosti:** #20, #21, #22.
  - **Akceptace:** v resume je tabulka „funkce → aktuální řádky" pro všechny
    čtyři moduly a seznam funkcí, které #22 už přesunulo jinam; pokud některé
    ze tří zadání hotové není, práce se zde zastaví a zadání zůstane TODO.

- [x] **T1 — `viewer3d/sceneState.ts`** — R4
  - Přesunout `SceneState`, proměnnou stavu, značky objektů a předvolby;
    ostatní kód v `threeScene.ts` čte stav přes `getSceneState()`.
  - **Závislosti:** T0.
  - **Akceptace:** společná; v `threeScene.ts` nezůstala žádná proměnná
    `let` na úrovni modulu kromě těch, které patří jen k životnímu cyklu.

- [x] **T2 — `viewer3d/zapisHalo3d.ts` a `viewer3d/sprites3d.ts`** — R6
  - **Závislosti:** T1.
  - **Akceptace:** společná; lemy změnových vět a značky ve 3D vypadají
    stejně (e2e testy změnových vět a značek zelené, ručně `zxml_nadrazi.xml`
    ve 3D se zapnutými SVG symboly).

- [x] **T3 — `viewer3d/visibility3d.ts`** — R6
  - Přesunout to, co po #22 z viditelnosti ve `threeScene.ts` zbylo.
  - **Závislosti:** T1, T2.
  - **Akceptace:** společná; e2e testy filtrů (kontrola přes
    `__jvfDebug.visibleRecords3d`) zelené.

- [x] **T4 — `viewer3d/sceneBuilder.ts`** — R6
  - `buildSceneObjects` s pomocnými funkcemi, `clearSceneObjects`,
    `collectGeomCoords`, `computeObjektyBbox`.
  - **Závislosti:** T2, T3.
  - **Akceptace:** společná; `__jvfDebug.scene3dStats()` vrací po načtení
    `ukazka_ZPS.xml` stejný počet objektů a značek jako před úkolem (hodnoty
    zapsat do resume).

- [x] **T5 — `viewer3d/camera3d.ts`** — R6
  - Ovládání kamery, bod otáčení, navigace klávesami a tlačítky, animace.
  - **Závislosti:** T1.
  - **Akceptace:** společná; otáčení, posun, zoom kolečkem, nastavení středu
    otáčení a tlačítka navigace fungují (ručně + e2e).

- [x] **T6 — `viewer3d/terrainController.ts`** — R6
  - Terén, podklad na terénu, podrobná textura (`ensureTerrainLoaded`,
    `setBasemap`, `updateTerrainDetail`, …).
  - **Závislosti:** T1.
  - **Akceptace:** společná; zapnutí terénu, přepnutí podkladu, průhlednost
    a převýšení fungují (ručně; e2e síťové služby ČÚZK nevolá).

- [x] **T7 — `viewer3d/picking3d.ts`, `highlight3d.ts`, `sceneCoords.ts`** — R6
  - **Závislosti:** T1, T5.
  - **Akceptace:** společná; výběr prvku klikem ve 3D, karta „Prvky v tomto
    místě", zvýraznění, přiblížení z Přehledu prvků, měření ve 3D a dotaz na
    parcelu fungují; `threeScene.ts` má pod 600 řádků.

- [x] **T8 — `style/resolveStyle.ts`** — R5, R6
  - Přesunout řešení vzhledu z `map/jvfLayers.ts`; `jvfLayers.ts` ho dál
    vyváží (R3). 3D moduly (`threeScene.ts` / `sceneBuilder.ts`,
    `lineSymbols3d.ts`) přepnout na import ze `style/`.
  - Doplnit složku `style/` do pravidla směru závislostí (R7).
  - **Závislosti:** T0 (a ohled na zadání #23, viz R5).
  - **Akceptace:** společná; `grep -rn "map/jvfLayers" jvf_viewer/src/viewer3d`
    nevrátí nic; `style/resolveStyle.ts` neimportuje nic z `ol`.

- [x] **T9 — `map/olStyles.ts`** — R6
  - Stavba stylů OpenLayers ven z `jvfLayers.ts`.
  - **Závislosti:** T8.
  - **Akceptace:** společná; `npx playwright test e2e/line-symbols.spec.ts`
    zelený; `jvfLayers.ts` má pod 350 řádků.

- [x] **T10 — `ui/featureRecordDetail.ts` a `ui/featureFilterChips.ts`** — R6, R8
  - **Závislosti:** T0.
  - **Akceptace:** společná; tabulka atributů (včetně popisků číselníků
    a výšek) a čipy filtrů se chovají stejně; nové moduly nečtou stránku
    při importu (R8).

- [x] **T11 — `ui/featureList.ts`** — R6, R8
  - **Závislosti:** T10.
  - **Akceptace:** společná; rozbalování skupin, hledání, výběr řádku, výběr
    z mapy (odscrollování a rozbalení atributů), oko u kategorie fungují;
    `featuresPanel.ts` má pod 350 řádků.

- [x] **T12 — `app/projectsController.ts`** — R6
  - `rebuildAll`, `onJvfLoaded`, `zoomToProjectExtent`, odvozený stav.
  - **Závislosti:** T0.
  - **Akceptace:** společná; načtení souboru, přidání a nahrazení projektu,
    odebrání projektu a přepnutí nástroje fungují.

- [x] **T13 — `app/pickInteraction.ts` a `app/headerActions.ts`** — R6
  - Klíče objektu `window.__jvfDebug` beze změny.
  - **Závislosti:** T12.
  - **Akceptace:** společná; kurzor „ruka", stavový řádek „Pod kurzorem",
    karta s více prvky a výběr ve 2D i 3D fungují; `main.ts` má pod
    300 řádků.

- [ ] **T14 — (volitelné) Přepnout importy na nové moduly** — R3
  - Nahradit importy přes původní vstupní body přímými importy z nových
    modulů a odstranit zpětné vývozy, kde už je nikdo nepoužívá. Lze
    přeskočit.
  - **Závislosti:** T7, T9, T11, T13.
  - **Akceptace:** společná; `threeScene.ts`, `jvfLayers.ts`
    a `featuresPanel.ts` nevyvážejí nic, co samy nedefinují.

- [ ] **T15 — Dokumentace struktury** — R9
  - Aktualizovat strom `jvf_viewer/` v `CLAUDE.md`.
  - **Závislosti:** poslední provedený z T7–T14.
  - **Akceptace:** `CLAUDE.md` uvádí nové složky `style/` a `app/` a nové
    moduly ve `viewer3d/`; `CHANGELOG.md` se nemění.

---

## Poznámky pro `/make-tasks`
- **Je to čistý přesun kódu (R1).** Žádné opravy, žádné přejmenování veřejných
  funkcí, žádné „když už jsem tady". Nalezené chyby zapsat do resume.
- **Čísla řádků v README jsou ze stavu před zadáními #20–#22.** Řiď se názvy
  funkcí a tabulkou z T0.
- **Jeden úkol = jeden commit**, po každém celá e2e sada (R2). Nestabilní
  test pustit samostatně třikrát, než ho označíš za nesouvisející.
- **Pořadí T1 → T7 je závazné** (stav scény musí být venku jako první).
  T8–T9, T10–T11 a T12–T13 jsou tři nezávislé větve.
- Pokud #22 přesunulo viditelnost, výběr nebo zvýraznění jinam, odpovídající
  řádky tabulky R6 vynech a zapiš to do resume.
- `ui/toggle3d.ts`, `analytics-page/app.ts` a `ui/infoModal.ts` jsou mimo
  rozsah.
- Po každém úkolu: review → build/test → oprava → memory → resume do
  `../finished/T<N>.md` → commit (konvence `CLAUDE.md`). Nikdy nezasahovat
  do `main`.
