# Úkoly: Chyby při načtení a vykreslení

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–F, rozhodnutí R1–R9). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [x] **T1 — Fáze načtení a tři hlášky (`fileUpload.ts`)** — README §A, R1/R2/R3
  - `LoadError` se `stage`, obalení `parseJvfDtm` a `onLoad` v `ingestXml`,
    společná `reportLoadError` pro soubor, čtení i ukázku; hlášky přes
    `showConfirm` s `escapeHtml`; overlay skrýt před hláškou.
  - `JvfLoadCallback` zatím **beze změny podpisu** (to je T2) —
    `clearProjects()` zůstává na místě.
  - **Závislosti:** žádné.
  - **Akceptace:** `npm run typecheck` a `npm run lint` zelené; ve
    `fileUpload.ts` nezbyl žádný `alert(`; e2e test „neplatný XML" (README
    Verifikace 1) zelený; načtení `ukazka_ZPS.xml` funguje jako dřív.

- [ ] **T2 — Vratné „Nahradit" a úklid po neúspěšném „Přidat"** — README §B, R4/R5
  - `restoreProjects` v `state/projects.ts`; `onJvfLoaded(data, fileName, mode)`
    se snapshotem a obnovou; `clearProjects()` pryč z `fileUpload.ts`;
    podpis `JvfLoadCallback` + obě registrace v `main.ts` + `dragDrop.ts`.
  - Do `__jvfDebug` jednorázový háček `failNextRebuild()` (jen `DEV`).
  - **Závislosti:** T1.
  - **Akceptace:** e2e test „chyba zobrazení při Nahradit" (README
    Verifikace 2) zelený — po chybě je v panelu Projekty původní projekt
    a `getJvfLayers().length > 0`; stejný test s volbou „Přidat" nechá jen
    původní projekt; `grep -n clearProjects jvf_viewer/src/ui/fileUpload.ts`
    nic nevrátí.

- [ ] **T3 — Analytika: `stage: 'render'` a chyby ukázek** — README §C, R6
  - Rozšířit typ `file_error`, posílat událost i z `loadSample`
    (`size: 'sample'`), popisek v `analytics-page/app.ts:286`.
  - **Závislosti:** T1.
  - **Akceptace:** `npm run typecheck` zelený; existující e2e měření
    (`e2e/measurement.spec.ts`) zelené; nový e2e krok ověří, že při chybě
    zobrazení odešla událost `file_error` se `stage: 'render'` a **bez**
    názvu souboru.

- [ ] **T4 — Generace scény a souběh terénu** — README §D, R7
  - Počitadlo generace, kontrola po každém `await`, které následně zapisuje
    do `state` (audit celého `threeScene.ts`, seznam zkontrolovaných funkcí
    uvést v resume).
  - **Závislosti:** žádné.
  - **Akceptace:** e2e test „souběh terénu" (README Verifikace 4) zelený;
    `page.on('pageerror')` během testu prázdné; existující 3D testy zelené.

- [ ] **T5 — Selhání automatického načtení terénu** — README §D, R8
  - `.catch` v `initThreeScene`, `onTerrainLoadFailed`, napojení v
    `toggle3d.ts` (tlačítko Terén + hláška jako u ručního zapnutí).
  - **Závislosti:** T4.
  - **Akceptace:** e2e: terén zapnout, DMR zablokovat (`page.route` → 500),
    načíst další soubor ve 3D → objeví se hláška o terénu, tlačítko Terén
    není aktivní, `pageerror` prázdné, scéna dál kreslí data
    (`scene3dStats()` nenulové).

- [ ] **T6 — Ztráta a obnova WebGL kontextu** — README §E, R9
  - Posluchače na plátně s `controlsAbort.signal`, `onContextLost`, dialog
    se dvěma akcemi, háčky `loseContext3d` / `restoreContext3d` v `__jvfDebug`.
  - **Závislosti:** žádné (doporučeno po T4).
  - **Akceptace:** e2e test „ztráta kontextu" (README Verifikace 3) zelený
    pro obě tlačítka; po „Obnovit 3D" funguje klik na prvek (`pick3d`).

- [ ] **T7 — O aplikaci + changelog** — README §F (pravidlo `CLAUDE.md`)
  - `ui/infoModal.ts` a `CHANGELOG.md` `[Unreleased]` → `Opraveno`.
  - **Závislosti:** T1–T6.
  - **Akceptace:** texty odpovídají skutečnému chování; e2e test stránky
    `/about` (pokud existuje) zelený; `npm run build` zelený.

---

## Poznámky pro `/make-tasks`
- **Název souboru nesmí do analytiky** — ani v nové události, ani ve zprávě
  chyby posílané do PostHogu (zpráva parseru se do analytiky neposílá vůbec).
- **`bodyHtml` je surové HTML** — název souboru i `err.message` vždy přes
  `escapeHtml`. Zpráva parseru obsahuje úryvky z uživatelova souboru.
- Hranici parse / render drž podle R1: kontroly režimu a verze nejsou chyba.
- Dávka souborů (`loadJvfFiles`) běží sekvenčně; hláška musí být zavřená,
  než začne další soubor.
- T4: nehledej jen `if (!state)` — problém je, že `state` po `await` může být
  **jiná** scéna. Kontroluj generaci.
- T6: `preventDefault()` v `webglcontextlost` je nutný, jinak prohlížeč
  kontext nikdy neobnoví.
- Ostatní `alert()` v aplikaci neměň (mimo scope, R3).
- Po každém úkolu: review → typecheck / lint / testy / e2e → oprava →
  CHANGELOG + memory → resume do `../finished/T<N>.md` → commit (konvence
  `CLAUDE.md`). Nikdy nezasahovat do `main`.
