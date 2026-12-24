# Zadání: Drobné opravy nalezené při odbavení revize architektury

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/drobne-opravy-po-revizi/`.

## Kontext

Při odbavení zadání #19–#27 (revize architektury, 2026-12-22 až 24) narazily
testy a refaktory na řadu drobných chyb. Refaktory je podle svých pravidel
neopravovaly („beze změny chování") — v unit testech jsou označené komentářem
`// dnešní chování — viz …`. Uživatel 2026-12-24 řekl: „volně pokračuj tam,
kde mě nepotřebuješ" — jednoznačné chyby se tedy opraví.

**Výsledek:** každá níže popsaná chyba je opravená, test, který dnes zachycuje
chybné chování, je přepsaný na správné chování (komentář „dnešní chování"
zmizí) a CHANGELOG `[Unreleased]` → Opraveno má řádek u změn viditelných
uživateli.

## Ověřený předpoklad (load-bearing)

Řádky platí ke stavu po #27; rozhodují názvy funkcí.

1. **Úroveň „−1" se spojovníkem.** `jvf_viewer/src/state/featureFilter.ts:92`
   `levelKeyLabel` — komentář slibuje typografické minus („−1"), vrací klíč
   se spojovníkem (`-1`). Test `state/featureFilter.test.ts:53`.
2. **PSPI bez českého názvu.** `contentPartTitle('PSPI')` vrací `'PSPI'`
   (test `state/contentParts.test.ts:34`). Ostatní části mají celý název.
   Název podle `jvf-dtm-types` (obsahová část PSPI = „Plánované stavební práce
   infrastruktury" — ověřit v `jvf_dtm_types/src` a v XSD 1.5.0.1, převzít
   přesné znění).
3. **Délka 999,999 m.** `jvf_viewer/src/map/measureMath.ts:70` `formatLength`
   volí jednotku před zaokrouhlením → „1 000,00 m" místo „1,000 km". Test
   `map/measureMath.test.ts:110`.
4. **Parser changelogu.** `jvf_viewer/src/util/changelogParse.ts`
   - citace `>` (např. poznámka „Nevydané — UDM" v `[Unreleased]`) se vypíše
     jako odstavec s viditelným `&gt;` (test `util/changelogParse.test.ts:76`);
   - vnořené odrážky (`  - …`) se zploští do jednoho seznamu (test `:50`);
   - `formatInline('`**x**`')` převede tučné i uvnitř kódu (test `:91`).
   Produkční build sekci `[Unreleased]` nezobrazuje, citace se ale dnes
   ukazuje ve vývojové verzi a mohla by se objevit ve vydané sekci.
5. **Převýšení 0.** `jvf_viewer/src/viewer3d/sceneCoords.ts` — při převýšení
   0 ztratí `toScene` → `toSjtsk` výšku (test `viewer3d/sceneCoords.test.ts:57`).
   V aplikaci dnes nenastane: převýšení se volí tlačítky 1×, 2×, …
   (`jvf_viewer/index.html`, `#z-exag-toolbar`). Oprava = ochrana (převýšení
   ≤ 0 se nepřijme / zdokumentuje), ne změna výpočtu.
6. **`flatCoordsToRing` s rozměrem ≤ 0** by se zacyklila (zjištění z #20 T8);
   dnes ji všichni volající chrání. Přidat ochranu.
7. **Zvýraznění vybraného nálezu po zavření výběrové karty** (zjištění z #22
   T5, `tasks/finished/synchronizace-zobrazeni/T5.md`): otevřený panel kontroly
   s vybraným nálezem → klik do mapy na víc prvků → výběrová karta zavřená bez
   výběru → zvýraznění nálezu zmizí, i když nález zůstane v panelu označený.
   `restoreActiveHighlight` (`ui/featuresPanel.ts:123`, volá ji
   `app/pickInteraction.ts:106`) obnovuje jen vybraný prvek. Se společným
   stavem výběru (`state/selection.ts`) jde vrátit i nález — v T5.md je
   popsaná jednořádková změna.
8. **`/analytics` a fáze chyby `data`.** Zadání #24 přidalo do události
   `file_error` fázi `data` (nepodařilo se stáhnout data verze).
   `jvf_viewer/src/analytics-page/app.ts:286` zná jen `read` a `render`,
   ostatní (i `data`) vypisuje jako „chyba zpracování".
9. **Nestabilní e2e test** `jvf_viewer/e2e/smoke.spec.ts:905` „vybraný
   prvek / nález kontroly se přenese do 3D a zpět do 2D": doběhnutí animace
   přiblížení pozná podle dvou stejných vzorků středu 150 ms od sebe, což
   projde i před začátkem animace; střed pak vyjde o desítky metrů vedle
   (zjištění z #26, 2 selhání z 25 běhů). Čekat na `!view.getAnimating()`
   (přes `__jvfDebug.olMap`) nebo na změnu středu.
10. **CAD: prefix typů čar u ŽXML.** `jvf_cad/src/export.ts:162`
    `linetypeName(dashMm, styles ? 'UDM_' : 'DTM_')` — soubory ŽXML dostávají
    v DXF typy čar s prefixem `UDM_`. Prefix má odpovídat dialektu (`ZXML_`
    pro ŽXML, `UDM_` pro UDM, `DTM_` pro čisté JVF).

## Architektonické rozhodnutí

- **R1 — Testy napřed.** U každé opravy nejdřív přepsat test na správné
  chování (selže), pak opravit kód (projde). Komentář „dnešní chování" zmizí.
- **R2 — Malé, samostatné opravy.** Každá položka = jeden úkol a jeden commit;
  žádné přidružené refaktory.
- **R3 — Vnořené odrážky v parseru changelogu:** stačí jedna úroveň vnoření
  (CHANGELOG ji používá); hlubší vnoření mimo rozsah. Citace `>` →
  `<blockquote>`. Tučné uvnitř `` `kódu` `` se nepřevádí.
- **R4 — Prefix typů čar v DXF** podle dialektu verze souboru (`dialectOf`
  z `jvf-dtm-types`), ne podle toho, zda existují styly. Otisky DXF ŽXML se
  tím změní (jen názvy typů čar); UDM a JVF musí zůstat bajtově shodné.
- **R5 — Mimo rozsah:** kreslení značek vložených do linie (`lineSvg`)
  a příček (`ticksMm`) Katalogu v DXF (větší funkce — samostatné zadání),
  fronta dialogů v `confirmModal.ts`, 3D scéna stavěná celá při přidání
  projektu ve 3D, přechod Vercelu na `npm ci`.

## Implementace

Viz `TASKS.md` — úkol na každou položku 1–10, pak dokumentace.

## Verifikace (end-to-end)

1. `npm test` — žádný test s komentářem „dnešní chování" pro položky 1–5
   (`grep -rn "dnešní chování" jvf_viewer/src` vrátí jen záměrné, např. klíče
   záznamů při dvou projektech).
2. Nestabilní test z položky 9: `CI=1 npx playwright test -g "přenese do 3D a
   zpět" --repeat-each=20` ve `jvf_viewer` — 40/40.
3. DXF: otisky ukázek UDM a JVF beze změny, u ŽXML se liší jen názvy typů čar.
4. Celé `npm run build`, `typecheck`, `test`, `lint`, `check:release`, e2e
   zelené.
