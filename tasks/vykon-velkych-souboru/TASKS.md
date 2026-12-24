# Úkoly: Výkon u velkých souborů

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–C, rozhodnutí R1–R9). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo · `[-]` přeskočeno
(práh nepřekročen — důvod zapsat do README „Výsledky měření").

---

- [x] **T1 — Měření a rozhodnutí** — README §A, R1–R6
  - Přidat značky `performance.mark/measure` (`jvf:parse`, `jvf:layers2d`,
    `jvf:render2d`, `jvf:scene3d`, `jvf:topology`) do `ui/fileUpload.ts:139`,
    `main.ts` (`rebuildAll` `:416-427`, `:435`, kontrola `:315-319`) a
    `viewer3d/threeScene.ts` (`initThreeScene`).
  - `main.ts:138`: `__jvfDebug` i při `VITE_PERF=1`; přidat `perfMeasures`.
  - Nový `jvf_viewer/e2e/perf.spec.ts`, přeskočený bez `PERF=1`.
  - Změřit všech devět hodnot z tabulky R6 na `zxml_ukazkova_data.xml`
    (medián ze tří), druhý projekt pro poměr u T9, velikost balíku z
    `vite build`.
  - Zapsat do README „Výsledky měření" a u T2–T9 rozhodnout dělat / přeskočit.
  - **Závislosti:** žádné.
  - **Akceptace:** `PERF=1 npx playwright test e2e/perf.spec.ts` proti
    `vite preview` buildu s `VITE_PERF=1` projde a vypíše tabulku;
    `test-results/perf.json` obsahuje všech devět hodnot; README má vyplněné
    „Výsledky měření" s rozhodnutím u každého z T2–T9; běžná sada
    `npx playwright test` měřicí test přeskočí a zůstane zelená; produkční
    build bez `VITE_PERF` neobsahuje `__jvfDebug`
    (`grep -c __jvfDebug dist/assets/*.js` = 0).

- [-] **T2 — Parsování ve Web Workeru** — README §B, práh R6 ř. 1
  - **Přeskočeno (T1):** nejdelší blok při načtení 536 ms, práh > 1 000 ms.
  - `src/workers/parse.worker.ts`; `ui/fileUpload.ts:139` čeká na Worker;
    chyba parsování se vrátí s textem chyby.
  - **Závislosti:** T1 (práh překročen).
  - **Akceptace:** nejdelší blok hlavního vlákna při načtení referenčního
    souboru klesne aspoň o 20 % (R7) a pod práh, nebo je v README vysvětleno,
    co zbývá (stavba vrstev); načtení všech ukázek z nabídky funguje
    v produkčním buildu (`vite preview`); neplatný soubor dál ukáže chybovou
    hlášku; e2e zelené.

- [-] **T3 — Kontrola topologie ve Web Workeru** — README §B, práh R6 ř. 2
  - **Přeskočeno (T1):** kontrola topologie 40 ms, práh > 1 000 ms.
  - `src/workers/topology.worker.ts`; tlačítko „Kontrola" ukazuje průběh
    a je po dobu běhu zablokované.
  - **Závislosti:** T1 (práh překročen); vzor z T2, pokud se dělal.
  - **Akceptace:** během kontroly referenčního souboru jde posouvat mapu;
    počet a obsah nálezů je stejný jako před změnou (porovnat na
    `ukazka_ZPS.xml` a `zxml_ukazkova_data.xml`); e2e zelené.

- [-] **T4 — Mezipaměť 2D stylů** — README §B, práh R6 ř. 3
  - **Přeskočeno (T1):** p95 snímku při posunu 25,1 ms, práh > 33 ms.
  - Mezipaměť objektů stylu OL podle vzhledu, typu geometrie a rozlišení
    v `map/jvfLayers.ts` (`createStyleForGeom` `:521-601`).
  - **Závislosti:** T1 (práh překročen).
  - **Akceptace:** 95. percentil doby snímku při posunu klesne aspoň o 20 %;
    vzhled mapy se nezmění — `npx playwright test e2e/line-symbols.spec.ts`
    a celá sada zelené; ručně: zoom plynule mění velikost značek
    a čárkování jako dřív.

- [x] **T5 — 3D vykreslovat jen při změně** — README §B, práh R6 ř. 4
  - `requestRender()` + příznak ve smyčce (`threeScene.ts:1083-1086`);
    volat ze všech míst, která mění scénu nebo kameru.
  - **Závislosti:** T1 (práh překročen).
  - **Akceptace:** za 5 s bez vstupu se vykreslí nejvýše 5 snímků; otáčení,
    posun, zoom, animace přiblížení, zvýraznění, zapnutí terénu a podkladu,
    měření ve 3D i dotaz na parcelu se překreslují hned (ručně + e2e zelené).

- [-] **T6 — Slučování 3D geometrie po vrstvách** — README §B, práh R6 ř. 5
  - **Přeskočeno (měření po T5):** draw calls 10 196 (> 3 000), ale p95 snímku
    při otáčení 17,1 ms (práh > 33 ms) — obě podmínky musí platit zároveň.
  - **Závislosti:** T1 a T5; měřit znovu po T5 — dělat jen pokud práh trvá.
  - **Akceptace:** draw calls na snímek klesnou aspoň 5×; výběr prvku,
    zvýraznění, filtry, viditelnost vrstev, změnové věty a měření ve 3D
    fungují jako dřív (e2e zelené, včetně testů filtrů přes
    `visibleRecords3d`).

- [x] **T7 — Přehled prvků: líné detaily, prodleva hledání, případně
  virtualizace** — README §B, práh R6 ř. 6–7
  - (a) tabulka atributů až při rozbalení záznamu (`featuresPanel.ts:633-639`),
    (b) prodleva hledání 150 ms (`:858-861`), (c) virtualizace jen pokud
    (a) + (b) nestačí.
  - **Závislosti:** T1 (práh překročen).
  - **Akceptace:** rozbalení největší skupiny pod 200 ms a překreslení na
    stisk klávesy pod 100 ms; výběr prvku klikem v mapě dál odscrolluje na
    řádek a rozbalí atributy; ovládání klávesnicí (je-li hotové zadání
    `pristupnost-panelu`) funguje; e2e zelené.

- [-] **T8 — Líné načtení 3D (three.js)** — README §B, práh R6 ř. 8
  - **Přeskočeno (T1):** úvodní JS 463,7 kB gzip (práh > 500 kB), three.js
    v něm 143,8 kB (práh > 100 kB) — obě podmínky musí platit zároveň.
  - `import()` při prvním přepnutí do 3D; fasáda pro moduly, které dnes
    importují `threeScene.ts` staticky.
  - **Závislosti:** T1 (práh překročen); výhodné po zadání #22.
  - **Akceptace:** úvodní balík po gzipu menší aspoň o velikost three.js
    (z `vite build`); první přepnutí do 3D funguje i při pomalé síti (ukazatel
    načítání); filtry a viditelnost vrstev nastavené ve 2D před prvním
    přepnutím platí i ve 3D; e2e zelené.

- [x] **T9 — Přestavba jen změněného projektu** — README §B, práh R6 ř. 9
  - **Závislosti:** T1 (práh překročen).
  - **Akceptace:** přidání třetího projektu nepřestavuje vrstvy prvních dvou
    (čas ≤ 1,2× načtení jednoho projektu); odebrání projektu, zoom na
    projekt, filtr podle projektu a kontrola topologie fungují; e2e zelené.

- [x] **T10 — CHANGELOG a O aplikaci** — README §C (pravidlo `CLAUDE.md`)
  - `CHANGELOG.md` `[Unreleased]` → `Změněno`: zrychlení s čísly z měření.
  - `jvf_viewer/src/ui/infoModal.ts`: ověřit a případně upravit texty.
  - **Závislosti:** poslední provedený z T2–T9.
  - **Akceptace:** `CHANGELOG.md` má položku (nebo je v resume uvedeno, že se
    žádný úkol neprováděl a položka není třeba); O aplikaci odpovídá stavu.

---

## Poznámky pro `/make-tasks`
- **T1 je brána.** Po T1 se zastav u každého úkolu nad tabulkou prahů (R6);
  úkol pod prahem označ `[-]` a pokračuj dalším. Pokud jsou pod prahem
  všechny, zadání je hotové po T1 a T10.
- **Měř produkční build** (`VITE_PERF=1 npm run build`, `vite preview`), ne
  vývojový server (R2). Každou hodnotu třikrát, medián.
- **R7:** po každém úkolu znovu změřit; bez 20% zlepšení změnu vrátit
  a zapsat důvod.
- **R8:** žádná změna toho, co uživatel vidí. Ověřovat v prohlížeči, ne jen
  typecheckem.
- T6 je největší a nejrizikovější — bez jasného překročení prahu po T5 ho
  nedělat.
- Pokud už je hotové zadání #26 (`rozdeleni-velkych-modulu`), odkazy na řádky
  v tomto zadání neplatí — hledat podle názvů funkcí.
- Po každém úkolu: review → build/test → oprava → CHANGELOG + memory → resume
  do `../finished/T<N>.md` → commit (konvence `CLAUDE.md`). Nikdy nezasahovat
  do `main`.
