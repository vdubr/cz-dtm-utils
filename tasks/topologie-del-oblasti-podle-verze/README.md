# Zadání: Kontrola DEL oblastí podle verze datového modelu

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Nález z revize architektury (2026-12-22). Kontrola
`DEL_AREA_CONTAINS_DEFBOD_PLOCHA` upozorňuje, že definiční bod některé ZPS
plochy leží uvnitř oblasti kompletní ZPS označené ke zmenšení (`DEL`).
Seznam typů definičních bodů si bere z tabulky párů DefBod ↔ Plocha — a to
**vždy z tabulky pro JVF 1.4.3**, i když je soubor ve verzi 1.5.x nebo ŽXML
nad 1.5.x.

Tabulka pro 1.5.x má navíc pár `RozestavenaPlochaDefinicniBod` ↔
`RozestavenaPlochaPlocha`. Definiční bod rozestavěné plochy uvnitř DEL oblasti
se proto u souborů 1.5.0.1, 1.5.0.2 a ŽXML 1.5.1.6 potichu nehlásí.
Meziobjektová kontrola „def. bod leží v ploše" přitom tabulku podle verze
vybírá správně — DEL kontrola zůstala při zavádění 1.5.0.1 opomenutá a
žádný test ji nad 1.5.x nespouští.

**Výsledek:** DEL kontrola používá stejnou tabulku párů jako meziobjektová
kontrola pro danou verzi, výběr tabulky je na jednom místě a je pokrytý testy
pro 1.4.3, 1.5.0.1, 1.5.0.2 a ŽXML 1.5.1.6.

> Pozn. k rozsahu: revize uváděla rozdíl „63 vs. 66 párů, 3 typy ploch".
> Ověřením kódu je rozdíl **65 vs. 66 párů, jeden typ**
> (`RozestavenaPlocha`). Číslo 63 je zastaralé v komentářích a dokumentaci
> (viz níže), ne v datech.

## Ověřený předpoklad (load-bearing)

- **DEL kontrola má tabulku natvrdo.**
  `jvf_topology/src/1.4.3/del-areas.ts:17` importuje jen `DEFBOD_PLOCHA_PAIRS`
  a `:36` z ní staví množinu typů definičních bodů. Funkce
  `checkDelAreaContainsDefBodPlocha(dtm)` (`:26`) nemá parametr pro tabulku.
- **Obě tabulky existují.** `jvf_topology/src/1.4.3/constants.ts:58`
  (`DEFBOD_PLOCHA_PAIRS`, 65 položek) a `:152` (`DEFBOD_PLOCHA_PAIRS_1501`,
  66 položek). Tabulka 1.5.x je nadmnožina tabulky 1.4.3; jediný pár navíc je
  `RozestavenaPlochaDefinicniBod` ↔ `RozestavenaPlochaPlocha`.
- **Meziobjektová kontrola už tabulku podle verze vybírá.**
  `jvf_topology/src/1.4.3/index.ts:127-146` (`crossObjectChecksForVersion`):
  chybějící verze → 1.4.3, dialekt `udm` → žádné meziobjektové kontroly,
  jinak podle `baseJvfVersionOf(version)`: `1.4.3` → výchozí tabulky,
  `1.5.0.1` / `1.5.0.2` → `checkDefBodInPlocha(dtm, DEFBOD_PLOCHA_PAIRS_1501)`
  (`:139`), neznámá verze → nic.
- **Vzor pro parametr tabulky.** `jvf_topology/src/1.4.3/relations.ts:49-52`:
  `checkDefBodInPlocha(dtm, pairs = DEFBOD_PLOCHA_PAIRS)`.
- **DEL kontrola běží ve všech režimech.** Je v `BASE_CHECKS`
  (`index.ts:163-175`, položka `:174`), které `runAllChecks` (`:212-224`)
  spouští pro `complete` i `changeset`. `runAllChecks` už verzi zná
  (`:219`, `options.version ?? dtm.verze`).
- **Parser 1.5.x DEL oblasti plní.**
  `jvf_parser/src/1.5.0.1/doprovodne-informace.ts:39` rozpozná typ `DEL`,
  `:133` staví `oblastiKompletniZPS` — kontrola se tedy 1.5.x souborů týká.
- **Základní verze dialektu.** `jvf_dtm_types/src/versions.ts:56-60`
  (`baseJvfVersionOf`): `zxml-1.5.1.6` → `1.5.0.2`, `udm-2.1.1` → `1.5.0.2`,
  neznámé id → `undefined`.
- **Testy.** `jvf_topology/tests/1.4.3/topology/del-areas.test.ts` má 11
  případů, všechny s `verze: '1.4.3'` (`makeDtm`, `:22`) a volají funkci
  přímo. `tests/1.4.3/topology/pairs-integrity.test.ts:59-60` hlídá 66 párů
  1.5.0.1 proti katalogu. `tests/zxml/runall-zxml.test.ts` ukazuje vzor testu
  `runAllChecks` nad ukázkou ŽXML.
- **Viewer bere `jvf-topology` ze složky `dist/`, která je v gitu.**
  `jvf_topology/package.json:14-20` (`main`/`exports` → `./dist/1.4.3/…`),
  `.gitignore:3-7`. Dokud není hotové zadání `dist-mimo-git`, musí se po
  změně zdroje knihovna znovu sestavit a `dist/` commitnout, jinak viewer
  opravu neuvidí.
- **Zastaralé počty párů v textech.** `constants.ts:148` („Oproti 1.4.3
  (63)"), `jvf_viewer/src/ui/infoModal.ts:425` („63 párů DefBod ↔ Plocha"),
  `CLAUDE.md:302` a `:364` („63 párů"). Skutečnost: 65 (1.4.3) a 66 (1.5.x).

## Architektonické rozhodnutí

- **R1 — Jedno místo pro výběr tabulky.** Přidat do
  `jvf_topology/src/1.4.3/index.ts` funkci
  `defBodPlochaPairsForVersion(version: string | undefined)`, která vrací
  tabulku párů: chybějící verze nebo základní verze `1.4.3` →
  `DEFBOD_PLOCHA_PAIRS`; základní verze `1.5.0.1` / `1.5.0.2` →
  `DEFBOD_PLOCHA_PAIRS_1501`; neznámá verze → `DEFBOD_PLOCHA_PAIRS`
  (zachování dnešního chování DEL kontroly). `crossObjectChecksForVersion`
  ji použije pro `checkDefBodInPlocha`, aby tabulku nevybírala dvě místa.
  Pravidla „UDM bez meziobjektových kontrol" a „neznámá verze bez
  meziobjektových kontrol" v `crossObjectChecksForVersion` zůstávají beze
  změny — týkají se jen Vrstvy 3.
- **R2 — DEL kontrola dostane tabulku parametrem.**
  `checkDelAreaContainsDefBodPlocha(dtm, pairs = DEFBOD_PLOCHA_PAIRS)` —
  stejný tvar jako `checkDefBodInPlocha`. Volání s jedním argumentem funguje
  dál (veřejné API se neláme).
- **R3 — `runAllChecks` předá tabulku podle verze.** Položka v `BASE_CHECKS`
  se nahradí voláním s tabulkou z R1 (např. `BASE_CHECKS` bez DEL kontroly +
  `(dtm) => checkDelAreaContainsDefBodPlocha(dtm, pairs)` sestavené
  v `runAllChecks`). DEL kontrola dál běží v obou režimech a pro všechny
  verze včetně UDM a neznámých — **nic se nevypíná**; u UDM se nově použije
  tabulka 1.5.x (základní verze UDM je 1.5.0.2), což je nadmnožina dnešní.
- **R4 — Žádná změna hlášení.** Kód, závažnost (`warning`), text zprávy,
  přeskakování záznamů `zapisObjektu='i'` a „jedno hlášení na def. bod"
  zůstávají.
- **R5 — Mimo rozsah.** Přesun tabulek do deskriptoru verze, přejmenování
  složky `src/1.4.3`, prostorový index — to řeší jiná zadání z revize.

## Implementace

### A. Knihovna (`jvf_topology/src/1.4.3/`)

- `del-areas.ts:26` — přidat druhý parametr `pairs` (R2), `:36` stavět
  množinu z `pairs`. Aktualizovat komentář hlavičky (`:7`).
- `index.ts` — přidat `defBodPlochaPairsForVersion` (R1), použít ji
  v `crossObjectChecksForVersion` (`:136-142`) a v `runAllChecks`
  (`:212-224`) pro DEL kontrolu (R3). Funkci exportovat (vedle ostatních
  exportů tabulek, `:50-51`), aby ji mohly použít vlastní sestavy kontrol.
- `constants.ts:148` — opravit počet v komentáři (65, ne 63).

### B. Testy (`jvf_topology/tests/`)

- `1.4.3/topology/del-areas.test.ts` — nová skupina „tabulka podle verze":
  - `RozestavenaPlochaDefinicniBod` uvnitř DEL + `DEFBOD_PLOCHA_PAIRS_1501`
    → 1 varování; s výchozí tabulkou → 0 (dokumentuje rozdíl tabulek).
  - `runAllChecks` nad syntetickým DTM s `verze` `'1.5.0.1'`, `'1.5.0.2'`
    a `'zxml-1.5.1.6'` (změnové věty i kompletní zápis) → varování pro
    `RozestavenaPlochaDefinicniBod`.
  - `runAllChecks` s `verze: '1.4.3'` → pro `BudovaDefinicniBod` varování
    dál vzniká (regrese).
  - `defBodPlochaPairsForVersion`: `undefined`, `'1.4.3'`, `'zxml-1.4.2.1'`
    → 65 párů; `'1.5.0.1'`, `'1.5.0.2'`, `'zxml-1.5.1.6'`, `'udm-2.1.1'` →
    66 párů; `'9.9.9'` → 65 párů.
- Test, který před opravou selže a po ní projde, je podmínkou (viz
  akceptace T1).

### C. Sestavení a dokumentace

- `npm run build -w jvf-topology` a commit změněných souborů
  `jvf_topology/dist/` (jen dokud je `dist/` v gitu — viz Ověřený předpoklad).
- `CHANGELOG.md` → `[Unreleased]` → `### Opraveno`: řádek o DEL kontrole
  u souborů JVF 1.5.x a ŽXML 1.5.
- `jvf_viewer/src/ui/infoModal.ts:425` — opravit počet párů (65 pro
  JVF 1.4.3, 66 pro 1.5.x). Popis DEL kontroly (`:429-431`) zůstává.
- `CLAUDE.md:302`, `:364` — opravit počet párů a doplnit, že DEL kontrola
  bere tabulku podle verze.

## Verifikace (end-to-end)

1. `npm run test -w jvf-topology` — všechny testy zelené, nové případy
   pro 1.5.x a ŽXML projdou.
2. Důkaz, že test chybu chytá: dočasně vrátit `del-areas.ts` na pevnou
   tabulku → nové testy pro 1.5.x selžou (ověřit jednou, nezanechat).
3. `npm run typecheck && npm test && npm run lint` z kořene — bez chyb.
4. Viewer: `npm run build -w jvf-topology`, `npm run dev` v `jvf_viewer`,
   načíst změnový soubor JVF 1.5.x s DEL oblastí a definičním bodem
   rozestavěné plochy uvnitř (připravit úpravou ukázky
   `jvf_parser/samples/1.5.0.1/ukazkaZPS.jvf.xml` do dočasného souboru mimo
   repozitář), spustit kontrolu topologie → v panelu chyb je varování
   „Definiční bod leží uvnitř oblasti DEL…".
