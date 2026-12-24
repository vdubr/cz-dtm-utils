# Úkoly: Vzhled prvku rozhodovat na jednom místě

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–E, rozhodnutí R1–R6). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [x] **T1 — `resolveLook` v parseru + testy shody** — README §A, R1/R2
  - Nový `jvf_parser/src/styles/look.ts` (`resolveLook`,
    `resolveRepresentativeLook`, `lookSourceOf`, typy `ResolvedLook`,
    `LookOptions`), export `katalogLookToAppearance` z
    `katalog/appearance.ts`, exporty v `src/index.ts`.
  - Testy `jvf_parser/tests/styles/look.test.ts` podle README §A (zdroj
    vzhledu pro UDM / ŽXML / JVF, shoda se starým složením pro každý záznam
    ukázek, `opts.styles`).
  - **Závislosti:** žádné.
  - **Akceptace:** `npm run build -w jvf-parser && npm test -w jvf-parser`
    zelené; nový soubor testů obsahuje test shody přes **všechny záznamy**
    aspoň tří ukázek (JVF, UDM, ŽXML); stávající chování ani exporty parseru
    se nemění (žádný existující test neupraven).

- [x] **T2 — Export do CAD volá `resolveLook`** — README §B, R4
  - Před úpravou uložit otisky DXF z ukázek (README, Verifikace bod 1).
  - `jvf_cad/src/export.ts:137-147` nahradit voláním sdílených funkcí;
    `options.styles` → `opts.styles`.
  - **Závislosti:** T1.
  - **Akceptace:** otisky SHA-256 DXF všech sedmi ukázek jsou **shodné**
    před a po (zapsat do resume tabulku soubor → otisk); `npm test -w jvf-cad`
    zelené; v `export.ts` už není přímé volání `usesDialectStyle`,
    `resolveExtensionAppearance` ani `resolveKatalogAppearance`.

- [x] **T3 — Viewer volá `resolveLook`** — README §C, R3
  - `jvf_viewer/src/map/dialectStyle.ts`: jedna `WeakMap` typ → verze,
    rozhodnutí o zdroji přes `resolveLook` / `lookSourceOf`;
    `jvfLayers.ts` upravit jen tolik, kolik je nutné.
  - **Závislosti:** T1.
  - **Akceptace:** `npm run typecheck && npm run lint` zelené;
    `npm run test:e2e -w jvf-viewer` zelené; ve vieweru vizuální kontrola tří
    ukázek podle README (Verifikace bod 5) bez rozdílu; v `dialectStyle.ts`
    už není `extensionBindings` ani přímé volání `usesDialectStyle`.

- [ ] **T4 — (volitelné) Varianty legendy z jedné funkce** — README §D, R6
  - `listLookVariants` v parseru + úprava `resolveVariantStyles`
    (`jvfLayers.ts:417-426`) a `resolveDialectVariantLooks`.
  - **Závislosti:** T3. Lze přeskočit.
  - **Akceptace:** e2e testy „Legenda DTM …" ve `smoke.spec.ts` zelené;
    počet a pořadí dlaždic legendy u `zxml_vzornik.xml`, `udm_minimal.xml`
    a čistého JVF beze změny (porovnat výpis popisků dlaždic před a po).

- [ ] **T5 — Dokumentace** — README §E
  - `CLAUDE.md`: doplnit `look.ts` do popisu `jvf_parser/src/styles/`.
  - **Závislosti:** T2, T3.
  - **Akceptace:** `CLAUDE.md` popisuje sdílené pořadí; `CHANGELOG.md`
    a `infoModal.ts` beze změny (uživatel nic nového nevidí) — uvedeno v resume.

---

## Poznámky pro `/make-tasks`
- **R4 je load-bearing:** jde o refaktor bez změny vzhledu. Když se otisk DXF
  nebo e2e test změní, je to chyba refaktoru, ne důvod upravit test.
- **Neopravovat cestou známé rozdíly** (README R5): `lineSvg` / `ticksMm`
  Katalogu v CAD, prefix `UDM_` u ŽXML. Jen zapsat do resume.
- Otisky DXF ukládat mimo repozitář (`$TMPDIR`), necommitovat.
- `jvf_cad` a viewer berou `jvf-parser` z `dist/` — po T1 nejdřív
  `npm run build -w jvf-parser`, jinak T2/T3 nové exporty neuvidí.
- Po každém úkolu: review → build/test → oprava → resume do
  `../finished/T<N>.md` → commit (konvence `CLAUDE.md`). Nikdy nezasahovat do
  `main`.
