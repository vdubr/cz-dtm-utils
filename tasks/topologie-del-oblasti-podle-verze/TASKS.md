# Úkoly: Kontrola DEL oblastí podle verze datového modelu

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–C, rozhodnutí R1–R5). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [ ] **T1 — Test, který chybu ukáže** — README §B
  - `jvf_topology/tests/1.4.3/topology/del-areas.test.ts`: přidat případ
    `runAllChecks` nad syntetickým DTM s `verze: '1.5.0.2'`, DEL oblastí
    a záznamem `RozestavenaPlochaDefinicniBod` (`zapisObjektu: 'u'`) uvnitř;
    očekává jedno hlášení `DEL_AREA_CONTAINS_DEFBOD_PLOCHA`. Použít stávající
    pomocné funkce souboru (`makeObjTyp`, `makeZaznam`, `makeOblastZaznam`,
    `makeGmlPolygon`); `makeDtm` rozšířit o volitelnou verzi.
  - **Závislosti:** žádné.
  - **Akceptace:** `npm run test -w jvf-topology` — nový test **selže**
    (0 hlášení místo 1), ostatní testy projdou. Commit se selhávajícím testem
    se nedělá samostatně — T1 a T2 jdou do jednoho commitu; stav po T1 jen
    zaznamenat do resume.

- [ ] **T2 — Tabulka párů podle verze** — README §A, R1–R4
  - `jvf_topology/src/1.4.3/index.ts`: `defBodPlochaPairsForVersion` (R1),
    použití v `crossObjectChecksForVersion` a v `runAllChecks` (R3), export.
  - `jvf_topology/src/1.4.3/del-areas.ts`: druhý parametr `pairs` s výchozí
    hodnotou (R2), komentář hlavičky.
  - `jvf_topology/src/1.4.3/constants.ts:148`: počet párů v komentáři.
  - **Závislosti:** T1.
  - **Akceptace:** `npm run test -w jvf-topology` celé zelené včetně testu
    z T1; `npm run typecheck -w jvf-topology` bez chyb; volání
    `checkDelAreaContainsDefBodPlocha(dtm)` s jedním argumentem se dál
    přeloží a stávajících 11 testů DEL projde beze změny.

- [ ] **T3 — Doplnit testy verzí** — README §B
  - Zbylé případy: přímé volání s `DEFBOD_PLOCHA_PAIRS_1501` vs. výchozí
    tabulkou; `runAllChecks` pro `'1.5.0.1'`, `'zxml-1.5.1.6'`, `'udm-2.1.1'`
    a `'1.4.3'` (regrese `BudovaDefinicniBod`); změnové věty i kompletní
    zápis; `defBodPlochaPairsForVersion` pro všechny verze z README §B.
  - **Závislosti:** T2.
  - **Akceptace:** `npm run test -w jvf-topology` zelené; v souboru
    `del-areas.test.ts` je aspoň 6 nových případů; `npm run lint` bez chyb.

- [ ] **T4 — Sestavení knihovny, CHANGELOG, texty** — README §C
  - `npm run build -w jvf-topology`; commitnout změny v
    `jvf_topology/dist/` (přeskočit, pokud už `dist/` v gitu není — ověřit
    `git ls-files jvf_topology/dist | head -1`).
  - `CHANGELOG.md` `[Unreleased]` → `### Opraveno` (sekci založit, pokud
    v `[Unreleased]` není).
  - `jvf_viewer/src/ui/infoModal.ts:425` — počet párů; `CLAUDE.md:302`,
    `:364` — počet párů a věta o tabulce podle verze u DEL kontroly.
  - **Závislosti:** T2.
  - **Akceptace:** `npm run typecheck && npm test && npm run build` z kořene
    bez chyb; `grep -rn "63 párů" CLAUDE.md jvf_viewer/src` nic nenajde;
    ve vieweru (postup README, Verifikace bod 4) se u souboru 1.5.x objeví
    varování DEL pro definiční bod rozestavěné plochy.

---

## Poznámky pro `/make-tasks`
- **Scope = `jvf_topology` + texty.** Parser, viewer (mimo `infoModal.ts`)
  ani tabulky párů se nemění.
- **Nic nevypínat:** DEL kontrola musí dál běžet pro všechny verze i režimy
  (R3). Pravidlo „UDM bez meziobjektových kontrol" se DEL kontroly netýká.
- **Rozdíl tabulek je jeden pár** (`RozestavenaPlocha`), ne tři typy — testy
  stavět na něm.
- **`dist/` v gitu:** viewer čte sestavenou knihovnu. Bez sestavení a commitu
  `jvf_topology/dist/` se oprava ve vieweru neprojeví (platí do odbavení
  zadání `dist-mimo-git`).
- Po každém úkolu: review → build/test → oprava → CHANGELOG + memory →
  resume do `../finished/T<N>.md` → commit (konvence `CLAUDE.md`). Nikdy
  nezasahovat do `main`.
