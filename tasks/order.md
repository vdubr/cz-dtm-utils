# Fronta zadání (task specs)

Pořadí zpracování zadání. Skill **`/make-tasks`** bere první nedokončené
zadání shora, vžije se do role senior programátora a **bez interakce** odbaví
všechny jeho úkoly (viz `TASKS.md` daného zadání). Po každém úkolu reviduje,
testuje, opraví, zapíše changes + knowledge, uloží resume do `finished/` a
commitne. Po dokončení celého zadání pushne do `develop`.

## Pořadí

| # | Zadání | Stav | Spec |
|---|--------|------|------|
| 1 | **jvf version** — podpora JVF DTM 1.5.0.1 souběžně s 1.4.3 (parser + topologie + viewer) | ✅ DONE | [`jvf version/README.md`](./jvf%20version/README.md) · [úkoly](./jvf%20version/TASKS.md) |
| 2 | **ciselnik-popisky** — textové popisky číselníkových atributů v panelu prvku (kód → význam dle číselníku DTM) | ✅ DONE | [`ciselnik-popisky/README.md`](./ciselnik-popisky/README.md) · [úkoly](./ciselnik-popisky/TASKS.md) |
| 3 | **pripnuta-hlavicka-kategorie** — přišpendlená (sticky) hlavička kategorie v panelu „Přehled prvků" při scrollování | ✅ DONE | [`pripnuta-hlavicka-kategorie/README.md`](./pripnuta-hlavicka-kategorie/README.md) · [úkoly](./pripnuta-hlavicka-kategorie/TASKS.md) |
| 4 | **klik-v-mape-otevre-panel** — klik na prvek v mapě (2D i 3D) automaticky otevře „Přehled prvků" a prvek vybere (dnes funguje jen při už otevřeném panelu) | ✅ DONE | [`klik-v-mape-otevre-panel/README.md`](./klik-v-mape-otevre-panel/README.md) · [úkoly](./klik-v-mape-otevre-panel/TASKS.md) |
| 5 | **barvy-siti-legenda** — soulad barev sítí v legendě/panelu s mapou (reprezentativní barva z variant), oprava 27 poškozených výplní (RGB→fillColor), audit vs. Katalog DTM (kanalizace vs. teplovod) | ✅ DONE | [README](./barvy-siti-legenda/README.md) · [úkoly](./barvy-siti-legenda/TASKS.md) |
| 6 | **ux-redesign-panelu** — poznámky k UX: redesign tabulky a rozbalování kategorií, levý panel rozdělený na Vrstvy / Data, výraznější rozlišení režimů JVF / UDM / JŽM, minimalizace přepínačů a posuvníků (před implementací upřesnit) | ⬜ TODO | [README](./ux-redesign-panelu/README.md) · [úkoly](./ux-redesign-panelu/TASKS.md) |
| 7 | **logovani-uzivatelskeho-pruchodu** — měření použití funkcí a délky práce s aplikací (cookieless, bez dat ze souborů; nástroj a rozsah před implementací upřesnit) | ✅ DONE | [README](./logovani-uzivatelskeho-pruchodu/README.md) · [úkoly](./logovani-uzivatelskeho-pruchodu/TASKS.md) |
| 8 | **skolici-rezim** — průvodce aplikací (školicí režim) nad ukázkovými daty; až po #6, podobu před implementací upřesnit | ⬜ TODO | [README](./skolici-rezim/README.md) · [úkoly](./skolici-rezim/TASKS.md) |
| 9 | **formular-zpetne-vazby** — formulář pro zpětnou vazbu v aplikaci (cíl odesílání před implementací upřesnit) | ⬜ TODO | [README](./formular-zpetne-vazby/README.md) · [úkoly](./formular-zpetne-vazby/TASKS.md) |
| 10 | **pripominky-2026-11-06** — list připomínek po zavedení symbologie SŽ (vyhledávání ve vrstvách, legendy dialektů se všemi geometriemi, přidat / nahradit projekt, změny v datech, terén a nástroje 3D, tečky bez značky, tisk); lehké položky hotové, zbytek T5–T12 a otázky v README | 🔄 IN PROGRESS | [README](./pripominky-2026-11-06/README.md) · [úkoly](./pripominky-2026-11-06/TASKS.md) |
| 11 | **vydani-udm-jzm** — vydat do produkce nástroje UDM a JŽM (ve verzi 2026.11.11 vypnuté přepínačem buildu `RELEASED_APP_MODES`; texty O aplikaci a CHANGELOG uložené, vrátí se zapnutím); JŽM zpřístupněné ve větvi `feat/dtmz`, čeká na vydání — vydání až na pokyn uživatele | 🔄 IN PROGRESS | [README](./vydani-udm-jzm/README.md) · [úkoly](./vydani-udm-jzm/TASKS.md) |
| 14 | **vracejici-se-uzivatel** — rozpoznat vracejícího se uživatele (trvalé anonymní ID přes cookies / úložiště, případně cookieless režim PostHogu) a ukázat noví vs. vracející se v `/analytics`; hotovo: opt-in lišta, ID `HK-3` a filtr v `/analytics`, navíc zpětná vazba přes PostHog Surveys (větev `feat/vracejici-uzivatel`) | ✅ DONE | [README](./vracejici-se-uzivatel/README.md) · [úkoly](./vracejici-se-uzivatel/TASKS.md) |
| 16 | **topologie-del-oblasti-podle-verze** — kontrola DEL oblastí bere tabulku párů DefBod ↔ Plocha podle verze (u JVF 1.5.x, ŽXML 1.5 a UDM tabulka 1.5.x — dnes vždy 1.4.3, takže se nehlásí definiční bod rozestavěné plochy); testy pro všechny verze, oprava počtu párů v textech (revize architektury 2026-12-22) | ✅ DONE | [README](./topologie-del-oblasti-podle-verze/README.md) · [úkoly](./topologie-del-oblasti-podle-verze/TASKS.md) |
| 17 | **ci-pred-nasazenim** — CI na pull requestech a při pushi do `develop` / `main` (sestavení, typecheck, testy, lint, generované typy, e2e, kontrola konzistence vydání); zrušit nasazení na GitHub Pages a vnořené lockfily; připnout verzi Node; ruční kroky v GitHubu a Vercelu v TASKS | ✅ DONE | [README](./ci-pred-nasazenim/README.md) · [úkoly](./ci-pred-nasazenim/TASKS.md) |
| 18 | **dist-mimo-git** — sestavené knihovny (`dist/`) pryč z gitu; sestavení při instalaci a před `typecheck` / `test` / `dev`; ověření čistým klonem včetně simulace Vercelu a e2e (po #17) | ✅ DONE | [README](./dist-mimo-git/README.md) · [úkoly](./dist-mimo-git/TASKS.md) |
| 19 | **chyby-nacteni-a-vykresleni** — rozlišit neplatný soubor od chyby zobrazení (hláška se zprávou parseru, událost `stage: 'render'`), „Nahradit" při chybě ponechá původní data, ohlásit selhání načtení terénu a ošetřit souběh při nové 3D scéně, obnovení po ztrátě WebGL kontextu | ✅ DONE | [README](./chyby-nacteni-a-vykresleni/README.md) · [úkoly](./chyby-nacteni-a-vykresleni/TASKS.md) |
| 20 | **unit-testy-vieweru** — Vitest ve vieweru zapojený do kořenového `npm test`, testy stavových modulů a vytažení čisté logiky (výpočty stylů, logika Přehledu prvků, parser changelogu, převody souřadnic) beze změny chování; má předcházet #21, #22, #26 | ✅ DONE | [README](./unit-testy-vieweru/README.md) · [úkoly](./unit-testy-vieweru/TASKS.md) |
| 21 | **stav-zobrazeni-a-smer-zavislosti** — stav 2D / 3D a motiv do `state/viewMode.ts` a `state/theme.ts`, zrušit cykly `toggle3d` ↔ panely a importy `map/` → `ui/`, pravidla ESLintu pro směr závislostí a kontrola cyklů; beze změny chování (po #20) | ✅ DONE | [README](./stav-zobrazeni-a-smer-zavislosti/README.md) · [úkoly](./stav-zobrazeni-a-smer-zavislosti/TASKS.md) |
| 22 | **synchronizace-zobrazeni** — jeden modul propisuje viditelnost vrstev, filtr prvků a změnové věty do 2D i 3D, jedna čistá funkce viditelnosti záznamu, 3D scéna bez kopie skrytých vrstev, jeden stav výběru a jedno zvýraznění; beze změny chování (po #20 a #21) | ✅ DONE | [README](./synchronizace-zobrazeni/README.md) · [úkoly](./synchronizace-zobrazeni/TASKS.md) |
| 23 | **vzhled-prvku-jedno-misto** — pořadí rozhodování o vzhledu prvku (styl dialektu → rozšíření číselníků SŽ → Katalog DTM ČR) zapsat jednou v `jvf-parser` a volat z vieweru (2D, 3D, legenda) i z exportu do CAD; beze změny vzhledu, hlídané testy shody a otisky DXF | ✅ DONE | [README](./vzhled-prvku-jedno-misto/README.md) · [úkoly](./vzhled-prvku-jedno-misto/TASKS.md) |
| 24 | **parser-nacitani-dat-verzi** — data verze (katalog, číselníky, styly) načítat až podle verze souboru, jeden popis verze místo podmínek natvrdo, testy integrity katalogu pro 1.5.0.2 a ŽXML, kontrola mapy variant Katalogu proti číselníkům všech verzí; nejdřív změřit bundle (brána v T1) | ✅ DONE | [README](./parser-nacitani-dat-verzi/README.md) · [úkoly](./parser-nacitani-dat-verzi/TASKS.md) |
| 25 | **vykon-velkych-souboru** — nejdřív změřit na `zxml_ukazkova_data.xml` (parsování, topologie, 2D, 3D, seznam, velikost balíku), podle prahů pak jen to, co měření ukáže (Web Worker, mezipaměť 2D stylů, 3D vykreslovat jen při změně, slučování 3D geometrie, líné detaily v Přehledu prvků, líné načtení three.js) | ✅ DONE | [README](./vykon-velkych-souboru/README.md) · [úkoly](./vykon-velkych-souboru/TASKS.md) |
| 26 | **rozdeleni-velkych-modulu** — rozdělit `threeScene.ts`, `featuresPanel.ts`, `jvfLayers.ts` a `main.ts` na menší moduly podle odpovědností, čistý přesun beze změny chování, po každém kroku zelené e2e (po #20, #21 a #22) | ✅ DONE | [README](./rozdeleni-velkych-modulu/README.md) · [úkoly](./rozdeleni-velkych-modulu/TASKS.md) |
| 27 | **provozni-drobnosti** — [hotovo kromě T3 — smazání přesměrování náhledu feat/dtmz čeká na pokyn uživatele]; hlavičky mezipaměti ve `vercel.json`, proxy terénu bez CORS `*`, jednotný kód přesměrování, společný `tsconfig.base.json` a typecheck souborů mimo `src`, ukázkové soubory jen jednou, `requirements.txt` pro Python generátory; odstranění přesměrování náhledu `feat/dtmz` až na pokyn | 🔄 IN PROGRESS | [README](./provozni-drobnosti/README.md) · [úkoly](./provozni-drobnosti/TASKS.md) |
| 28 | **pristupnost-panelu** — ovládání klávesnicí v Přehledu prvků, panelu vrstev a panelu kontroly, jednotné zachycení a návrat fokusu v modálních oknech, viditelný fokus; ověření klávesnicí v e2e | ✅ DONE | [README](./pristupnost-panelu/README.md) · [úkoly](./pristupnost-panelu/TASKS.md) |
| 29 | **drobne-opravy-po-revizi** — drobné chyby nalezené při odbavení #19–#28: minus u úrovně, název PSPI, jednotka délky, citace a vnořené odrážky v O aplikaci, zvýraznění nálezu po výběrové kartě, popisek chyby dat na `/analytics`, nestabilní e2e test, prefix typů čar ŽXML v DXF, karty nad mapou a pole hledání z klávesnice | ⬜ TODO | [README](./drobne-opravy-po-revizi/README.md) · [úkoly](./drobne-opravy-po-revizi/TASKS.md) |

## Ruční úkoly

Úkoly mimo kód (článek, komunikace s kraji) jsou v
[`rucni-ukoly.md`](./rucni-ukoly.md) — `/make-tasks` je nezpracovává.

## Legenda stavů
- ⬜ **TODO** — nezačato
- 🔄 **IN PROGRESS** — rozpracováno (běží některý úkol)
- ✅ **DONE** — všechny úkoly odbaveny, resume v `finished/`, pushnuto do `develop`

## Jak přidat nové zadání
1. Vytvoř `tasks/<název zadání>/README.md` (specifikace + kontext + rozhodnutí).
2. Vytvoř `tasks/<název zadání>/TASKS.md` (checklist úkolů s akceptačními kritérii).
3. Přidej řádek do tabulky **Pořadí** výše (na správné místo dle priority).
