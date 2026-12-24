# Úkoly: Drobné opravy nalezené při odbavení revize architektury

Odbavuje `/make-tasks` v pořadí. Detaily v [`README.md`](./README.md)
(položky 1–10, rozhodnutí R1–R5). Po dokončení úkolu: zaškrtnout zde,
resume do `../finished/drobne-opravy-po-revizi/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [ ] **T1 — Úroveň se znaménkem minus** — README položka 1, R1
  - `levelKeyLabel('-1')` → „−1" (U+2212); ověřit, kde se popisek zobrazuje
    (čipy úrovní v Přehledu prvků, stavový řádek), že se klíč (`-1`) nemění.
  - **Akceptace:** test bez komentáře „dnešní chování"; e2e zelené.

- [ ] **T2 — Český název obsahové části PSPI** — položka 2
  - Přesné znění z `jvf_dtm_types` / XSD 1.5.0.1; `contentPartTitle('PSPI')`.
  - **Akceptace:** test upravený; `CHANGELOG` → Opraveno.

- [ ] **T3 — Jednotka délky po zaokrouhlení** — položka 3
  - `formatLength(999.999)` → „1,000 km"; hranice 999,994 m zůstane v metrech.
  - **Akceptace:** testy hranice obě strany; `CHANGELOG` → Opraveno.

- [ ] **T4 — Parser changelogu: citace, vnoření, kód** — položka 4, R3
  - `>` → `<blockquote>` (víceřádková citace = jeden blok), jedna úroveň
    vnořených odrážek → vnořený `<ul>`, uvnitř `` `kódu` `` se `**` nepřevádí.
  - Ověřit vzhled citace a vnořeného seznamu v O aplikaci (dev server, sekce
    „Historie verzí") — přidat styl pro `blockquote`, pokud chybí.
  - **Akceptace:** testy `util/changelogParse.test.ts` na správné chování;
    test nad skutečným `CHANGELOG.md` zelený; snímek O aplikaci v resume.

- [ ] **T5 — Ochrana převýšení ≤ 0 a `flatCoordsToRing`** — položky 5, 6
  - `toScene`/`toSjtsk` s převýšením ≤ 0 → chyba nebo `1` (zvolit a zdůvodnit);
    `flatCoordsToRing` s rozměrem ≤ 0 → prázdný výsledek nebo chyba.
  - **Akceptace:** unit testy; žádný volající se nemění.

- [ ] **T6 — Vrátit zvýraznění vybraného nálezu** — položka 7
  - Podle `tasks/finished/synchronizace-zobrazeni/T5.md`; e2e test scénáře
    (panel kontroly, vybraný nález, výběrová karta zavřená bez výběru →
    nález zvýrazněný ve 2D i 3D).
  - **Akceptace:** nový e2e test na starém kódu selže, na novém projde;
    `CHANGELOG` → Opraveno.

- [ ] **T7 — `/analytics`: popisek fáze `data`** — položka 8
  - „chyba stažení dat verze"; ostatní neznámé fáze dál „chyba zpracování".
  - **Akceptace:** unit/e2e test popisku, pokud existuje vzor; jinak ruční
    ověření v resume.

- [ ] **T8 — Stabilní test přenosu výběru 2D ↔ 3D** — položka 9
  - Čekat na skutečný konec animace (`view.getAnimating()` nebo změna středu).
  - **Akceptace:** `--repeat-each=20` pro oba případy (prvek, nález) 40/40;
    test nijak neoslaben.

- [ ] **T9 — Prefix typů čar v DXF podle dialektu** — položka 10, R4
  - `ZXML_` / `UDM_` / `DTM_`; otisky DXF před/po (UDM a JVF shodné).
  - **Akceptace:** test v `jvf_cad/tests`; `CHANGELOG` → Opraveno.

- [ ] **T10 — Karty nad mapou z klávesnice** — zjištění z #28
  - Karty „Podkladová mapa" a „DTM": po otevření Enterem zůstane fokus na
    tlačítku a další Tab kartu přeskočí — obsah karty je z klávesnice
    nedosažitelný. Po otevření přesunout fokus do karty (první ovládací
    prvek), Esc zavře a vrátí fokus na tlačítko (vracení už funguje).
    Použít pomocníky z #28 (`ui/modalFocus.ts`, vzor karty „Prvky v tomto
    místě"), resume `tasks/finished/pristupnost-panelu/T1.md`.
  - **Akceptace:** e2e test v `e2e/keyboard.spec.ts`; ovládání myší beze změny.

- [ ] **T11 — Přístupný název polí hledání** — zjištění z #28
  - Pole hledání v Přehledu prvků a v Legendě mají jen zástupný text →
    `aria-label` (česky, např. „Hledat v Přehledu prvků", „Hledat v legendě").
    Zkontrolovat i ostatní pole hledání (panel vrstev).
  - **Akceptace:** e2e test (`getByRole('searchbox' | 'textbox', { name })`).

- [ ] **T12 — Dokumentace a závěrečné ověření** — README Verifikace
  - `infoModal.ts` jen pokud se mění popsané chování; `CHANGELOG` zkontrolovat.
  - **Akceptace:** body 1–4 Verifikace.

---

## Poznámky pro `/make-tasks`
- Testy napřed (R1), malé commity (R2), mimo rozsah viz R5.
- Nesahat na `tasks/order.md` mimo vlastní řádek, ani na necommitnuté úpravy
  uživatele v `tasks/`.
