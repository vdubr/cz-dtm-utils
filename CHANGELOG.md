# Changelog

Všechny významné změny tohoto projektu jsou dokumentovány v tomto souboru.

Formát vychází z [Keep a Changelog](https://keepachangelog.com/cs/1.1.0/),
verzování používá [CalVer](https://calver.org/) ve tvaru `YYYY.MM.DD`.

## [Unreleased]

### Přidáno
- **Seznamy ovladatelné klávesnicí** — seznam je jedna zastávka
  tabulátoru, šipkami nahoru / dolů (Home / End) se v něm přechází mezi
  položkami a obrys ukazuje, kde je fokus. Panel vrstev: mezerník nebo
  Enter vrstvu skryje / zobrazí (čtečka obrazovky ohlásí přepínací
  tlačítko). Přehled prvků: Enter nebo šipka vpravo / vlevo rozbalí
  a sbalí skupinu (čtečka ohlásí stav), Enter nebo mezerník na řádku
  prvek vybere a přiblíží, šipka vlevo z řádku skočí na hlavičku skupiny,
  oko kategorie je hned za hlavičkou; fokus zůstává na místě i při
  překreslení seznamu (rozbalení, filtr, hledání). Esc panel zavře
  a vrátí fokus na tlačítko „Přehled prvků“. ID záznamu jde dál označit
  myší a zkopírovat. Panel kontroly: stejně — Enter / šipky rozbalí
  skupinu nálezů, Enter na nálezu přiblíží na prvek. Šířku Přehledu prvků
  i panelu kontroly jde měnit i z klávesnice — úchyt na levém okraji
  panelu, šipka vlevo / vpravo po 24 px.
- **Okna ovladatelná klávesnicí** — O aplikaci, Legenda, potvrzovací
  dialogy, protokol chyb a zpětná vazba po otevření převezmou fokus
  (Legenda do hledání, dialog na hlavní tlačítko), tabulátor zůstává
  v okně a po zavření se fokus vrátí na tlačítko, které okno otevřelo.
  Escape zavře jen okno — Přehled prvků ani panel kontroly pod ním už
  nezavře. Křížky oken mají přístupný název pro čtečky obrazovky.

### Změněno
- **Rychlejší načtení aplikace** — katalogy objektů, číselníky a vzhled
  jednotlivých verzí datového modelu (JVF 1.5.x, ŽXML, UDM) se stahují, až
  když jsou potřeba (po načtení souboru dané verze, legenda). Hlavní soubor
  aplikace je o 47 % menší (2,98 → 1,58 MB), stahuje se o 18 % méně dat
  (komprimovaně 523 → 427 kB). Když se data verze nepodaří stáhnout,
  aplikace to ohlásí místo prázdné nebo zaseknuté obrazovky.
- **Rychlejší opakované načtení aplikace** — prohlížeč si soubory aplikace
  (skripty, styly, data verzí) pamatuje a při další návštěvě je znovu
  nestahuje, dokud nevyjde nová verze; značky mapy si pamatuje den, ukázkové
  soubory a náhledy podkladů hodinu.
- **Rychlejší práce s velkými soubory** (změřeno na ukázce ŽXML s 9 915
  záznamy) — 3D scéna se kreslí jen po změně (pohyb kamery, filtr,
  zvýraznění, terén…), v klidu nezatěžuje grafiku ani procesor (dřív se
  kreslila s každým snímkem obrazovky i bez pohybu) a otáčení je plynulejší (nejpomalejší
  snímky 25 → 17 ms). Přehled prvků rozbalí skupinu s 5 000 řádky za
  0,13 s místo 0,4 s (atributy záznamu se sestaví až při jeho rozbalení)
  a hledání nebrzdí psaní — seznam se zúží po krátké pauze (stisk klávesy
  0,36 s → 0,01 s). Přidání dalšího projektu nepřestavuje mapové vrstvy už
  načtených projektů (třetí projekt 0,16 → 0,07 s).
- Interní: značky výkonu `jvf:*` (`performance.measure`) a měřicí test
  `e2e/perf.spec.ts` (`PERF=1`, build `VITE_PERF=1`).
- Interní: kontroly v CI na pull requestech a větvi develop (sestavení,
  testy, lint, klikací testy), připnutá verze Node 24.
- Interní: sestavené knihovny nejsou v repozitáři — vznikají při instalaci
  a před typecheckem, testy a spuštěním vývojového serveru.
- Interní: proxy terénu nevrací hlavičku CORS (slouží jen vlastní stránce),
  trvalá přesměrování starých adres jednotně 308, typová kontrola i konfigurací,
  e2e testů a skriptů, ukázkové soubory v repozitáři jen jednou, připnuté
  závislosti generátorů v Pythonu.

### Opraveno
- **Přiblížení na vybraný prvek hned po načtení souboru** — klik na řádek
  Přehledu prvků během úvodního přiblížení na data (asi 0,6 s po načtení)
  mohl skončit na celém rozsahu dat místo na prvku; přiblížení na výběr
  teď běžící animaci pohledu zruší.
- **Pravdivá hláška při neúspěšném načtení souboru** — aplikace rozlišuje
  neplatný soubor (ukáže i zprávu parseru s řádkem a sloupcem vadného XML)
  od chyby zobrazení, kdy je soubor v pořádku a selhala aplikace. Dřív se
  vždy hlásil neplatný soubor bez podrobností.
- **„Nahradit" při chybě zobrazení nesmaže načtená data** — když se nový
  soubor nepodaří zobrazit, vrátí se původní projekty a mapa je dál kreslí
  (dřív zůstal seznam projektů prázdný, zatímco mapa kreslila staré
  vrstvy). Stejně tak neúspěšné „Přidat" po sobě nový projekt uklidí.
- **Terén ve 3D při rychlém načítání souborů** — terén, který dorazil
  pro předchozí scénu, se už nepřidá do nové scény (dřív v ní mohly zůstat
  díly terénu jiných dat). Když se terén po načtení dalšího souboru ve 3D
  nepodaří stáhnout, aplikace to ohlásí a tlačítko Terén se vypne (dřív
  selhání zůstalo tiché a tlačítko svítilo dál).
- **3D po ztrátě grafického kontextu** — když prohlížeč 3D zobrazení
  přeruší (uspání počítače, přetížená grafika, mnoho záložek), aplikace
  nabídne obnovení 3D nebo návrat do 2D. Dřív zůstalo plátno černé bez
  jakékoli zprávy.
- **Kontrola DEL oblastí u souborů JVF 1.5.x a ŽXML 1.5** — používala
  páry definiční bod ↔ plocha z JVF 1.4.3, takže nehlásila definiční bod
  rozestavěné plochy uvnitř oblasti označené ke zmenšení. Teď bere páry
  podle verze souboru stejně jako kontrola „definiční bod leží v ploše".
- Čipy úrovní umístění v Přehledu prvků píšou záporné úrovně se znaménkem
  minus („−1") místo spojovníku.
- Obsahová část PSPI má v legendě, panelu vrstev a filtru Přehledu prvků
  český název „Plánované stavební práce infrastruktury" (dřív jen kód).
- Měření délky těsně pod 1 km (např. 999,999 m) ukáže „1,000 km" místo
  „1 000,00 m" — jednotka se volí až po zaokrouhlení.
- Historie verzí v O aplikaci: vnořené odrážky se zobrazí jako vnořený
  seznam (dřív splynuly s nadřazenými), poznámky jako odsazený blok bez
  znaku „>" a text v `kódu` se už neformátuje.
- **Zvýraznění nálezu kontroly po kartě „Prvky v tomto místě"** — když
  je v panelu kontroly vybraný nález a karta po kliknutí do mapy se zavře
  bez výběru, zvýraznění se vrátí na nález (ve 2D i 3D). Dřív zmizelo,
  i když nález zůstal v panelu označený.
- **Export do CAD u ŽXML** — typy čar v DXF mají prefix `ZXML_` (dřív
  `UDM_`, jako by šlo o soubor UDM). Prefix se řídí datovým modelem
  souboru: `DTM_` čisté JVF, `UDM_` UDM, `ZXML_` ŽXML.
- **Karty nad mapou z klávesnice** — Podkladová mapa, DTM, Katastr a Změny
  otevřené Enterem převezmou fokus (podklad na zvolené položce), takže jejich
  obsah je dosažitelný tabulátorem; Esc kartu zavře a vrátí fokus na
  tlačítko. Dřív fokus zůstal na tlačítku a další Tab kartu přeskočil.
  Otevření myší beze změny.
- Pole hledání v Přehledu prvků, v hodnotách filtru atributu a v Legendě
  mají přístupný název pro čtečky obrazovky (dřív jen zástupný text).
- Interní: přehled `/analytics` u neúspěšného načtení souboru rozlišuje
  „chybu stažení dat verze" (dřív „chyba zpracování").

### Nevydané — UDM
> Nástroj **UDM** je hotový, ale v produkčním buildu vypnutý
> (`RELEASED_APP_MODES` ve `jvf_viewer/vite.config.ts`, zadání #11
> `tasks/vydani-udm-jzm/`).

- **Nástroj UDM** (`/udm`, zelené schéma) jako třetí nástroj ve spouštěči;
  staré odkazy `?mode=udm` se trvale přesměrují na `/udm`.
- **Podpora UDM 2.1.1 (Univerzální datový model ČKZ)** — otevřeného
  datového modelu České komory zeměměřičů, který rozšiřuje JVF DTM
  (1.5.0.2) o objekty a atributy nad rámec DTM (stromy, mobiliář, svislé
  a vodorovné dopravní značení, popisy, vrstevnice, pasportní údaje, přílohy).
  Soubor UDM se rozpozná automaticky podle `VerzeJVFUDM`. Parser zvládá
  zploštělou strukturu atributů UDM, katalog obsahuje všech 470 objektů
  (393 DTM + 77 UDM s kódem `94…`) včetně českých popisků číselníků
  `ckz_*`. Objekty UDM tvoří obsahové části ZPSUDM / DIUDM / TIUDM / OST.
  Info ikona projektu ukazuje verzi UDM i podkladového JVF.
- **Symbologie UDM** — všechny objekty souboru UDM (i objekty DTM) se ve 2D,
  3D, legendě i panelu vrstev kreslí dle vzhledů UDM: barva, tloušťka čáry,
  SVG symboly z knihovny ČKZ (přebarvené barvou objektu) a vzhled podle
  hodnot číselníků. Barvy upravené pro světlý podklad (bílá → černá, světlé
  odstíny ztmavené). Vzory linií (čárkování 75 typů čar) změřené
  z vektorového vzorníku ČKZ ve skutečné velikosti; značky vložené do čar
  (ploty, sítě TI) se nekreslí.
- **Ukázkové soubory UDM** v nabídce vedle tlačítka „Nahrát soubor":
  reálná ukázka ČKZ, minimální testovací soubor a samostatná ukázka
  **pontonového mostu** (obvod mostu typu „jiný" s upřesněním, komunikace
  s dřevěným povrchem).
- **Legenda a export do CAD i v UDM** — legenda ve vzhledu UDM (dlaždice
  podle hodnot číselníků `ckz_*`), symboly UDM z knihovny ČKZ jako bloky, popisy a názvy jako texty (výšky dle UDM pro 1:500)
  a atributy objektů v XDATA „UDM".
- Meziobjektová topologie se pro soubory UDM nespouští (UDM nepracuje
  s plošnou mapou ani s vazbou definiční bod ↔ plocha); kontrola rozsahu
  výšek ZPS se vztahuje i na objekty ZPSUDM. `JvfDtm.verze` u UDM je
  `udm-2.1.1` (`verzeUdm` zůstává jako zastaralý alias).

## [2026.12.9] - 2026-12-09

### Přidáno
- **Zpětná vazba** — formulář ve spouštěči nástrojů, v O aplikaci, v souhlasové
  liště a první 2 minuty i tlačítkem vpravo dole nad mapou (kdo už odpověděl,
  tomu se tlačítko nad mapou neukazuje): hodnocení hvězdičkami 1–5, slovní
  hodnocení, co vám v aplikaci chybí, kdo jste a k čemu prohlížečku používáte
  a volitelně kontaktní e-mail.
- **Dobrovolné anonymní ID prohlížeče** — lišta při první návštěvě se zeptá
  (**Povolit** / **Pouze anonymně**), zda si aplikace smí pamatovat náhodné
  anonymní ID prohlížeče (na 12 měsíců, bez osobních údajů), abychom věděli,
  kolik lidí se vrací; po volbě nabídne krátkou zpětnou vazbu (vede k ní i
  odkaz v liště) a odkaz **Co měříme?** rozbalí výčet měřených údajů. Bez
  povolení se extent vlastních načtených dat posílá jen **zaokrouhlený na
  1 km**. Volba jde do statistik a v přehledu `/analytics` je u každého
  přístupu (povoleno / anonymně / bez volby). Volbu jde kdykoli změnit
  v O aplikaci.
- **Filtr podle hodnoty atributu** v Přehledu prvků — výběr atributu
  přítomného v datech a zaškrtnutí hodnot (počty záznamů, hledání,
  „jen tato“); platí pro tabulku, 2D mapu i 3D scénu, čip aktivního filtru
  a přiblížení na vybrané prvky. U ŽXML předvolba **Stavba (PS/SO)**
  (`CisStaOb` s názvem z `NazStaOb`) — např. zobrazit jen jedno PS stavby.
  Export do CAD nabízí volbu **jen prvky podle filtru**; souhrn Přehledu
  prvků ukazuje počty „z celkem“ při jakémkoli filtru a tlačítko Přehled
  prvků má při aktivním filtru odznak s ikonou filtru.
- **Testovací ukázková data ŽXML** jako první ukázka nástroje ŽXML
  (`zxml_ukazkova_data.xml`, ŽXML 1.4.2.1, 9 915 záznamů, 98 typů objektů).
- **Rychlá navigace v legendě** (JVF, UDM i ŽXML) — lišta obsahových částí
  s počty typů nad legendou: klik přeskočí na část, aktivní část se při
  scrollování zvýrazní, při hledání zůstanou jen části s výsledky; výběr
  kategorie v nadpisu části a nadpisy části i kategorie přišpendlené
  nahoře; klávesa `/` skočí do hledání.
- **Nástroj ŽXML — data DTMŽ Správy železnic** (`/zxml`) vedle JVF (`/`)
  — vlastní název v hlavičce (ŽXML Prohlížeč), titulek stránky a barevné
  schéma Material 3 (oranžová jako Správa železnic; světlý i tmavý motiv).
  Mezi nástroji se přepíná **spouštěčem** (ikona mřížky v hlavičce, na
  mobilu spodní panel z panelu vrstev); dlaždice jsou odkazy (nová záložka
  prostředním klikem). Přepnutí zavře načtené soubory (s potvrzením);
  soubor ŽXML načtený v JVF (a naopak) nabídne přepnutí nástroje.
  Dřívější název nástroje v náhledové verzi „JŽM" — staré odkazy `/jzm`
  a `?mode=jzm` se přesměrují na `/zxml`.
- **Data ŽXML Správy železnic (DTMŽ)** — podpora ŽXML 1.4.2.1
  (nad JVF 1.4.3) a 1.5.1.6 (nad JVF 1.5.0.2, platí od 23. 11. 2026).
  Soubor se rozpozná podle `VerzeZXML`. Katalog obsahuje všechny objekty
  (1.4.2.1: 357 JVF + 136 SŽ, 1.5.1.6: 372 JVF + 141 SŽ s kódem `999…`)
  včetně českých popisků číselníků SŽ; objekty SŽ tvoří obsahové části
  ZDT / ZDD / H3D / ODSZ / SKLEP. Parser čte i staničení objektů
  (`StaniceniData`). Info ikona projektu ukazuje verzi ŽXML i podkladového JVF.
- **Oficiální symbologie SŽ** — objekty SŽ se kreslí podle stylů SLD
  z exportu datového modelu DTMŽ (portál ISTEM, LDM 1.5.0.2 V23): barvy,
  tloušťky, čárkování a příčky čar, vektorové značky podle hodnot
  číselníků i jejich kombinací (např. využití × typ zařízení EK SŽ),
  natočení podle atributu `Natoceni`. **Liniové znaky kompletně**:
  souběžné čáry s odsazením (MIB, ztužující kolejnice, příkop se
  zpevněným dnem…), linie jen ze souběžných čar (brzda), spojky s osou
  na koncích (izolovaná kolejnice) a značky opakované podél linie
  (zábradlí, ploty) — v mapě 2D i 3D, v legendě, panelech i v exportu
  do CAD (souběžné čáry jako polylinie, značky jako bloky).
- **Rozšíření číselníků SŽ u objektů JVF (jen ŽXML)** — hodnoty, které SŽ
  přidala k číselníkům JVF (kabelová rezerva u zařízení elektrické sítě,
  armatura plynovodu, lapol…), a atributy SŽ u objektů JVF (typ koleje,
  typ plochy železnice, druh plotu…) se kreslí podle SLD; ostatní objekty
  JVF Katalogem DTM ČR (ISTEM pro ně používá tytéž značky ČÚZK). Pravidla
  SLD na neplatné hodnoty číselníků se nepřebírají.
- **Vzorník znaků SŽ** (`zxml_vzornik.xml`, nabídka u „Nahrát soubor"
  v ŽXML) — každý objekt SŽ ve všech vzhledech a objekty JVF s rozšířením
  číselníků SŽ.
- **Jedna legenda ve vzhledu SŽ** — Legenda DTM v ŽXML kreslí objekty SŽ
  přesně jako mapa: dlaždice pro každou hodnotu číselníku s českým popiskem
  (brzda jednostranná / oboustranná souběžnými čarami, izolovaná kolejnice
  se spojkami, balíza podle typu, návěstidla…) a u objektů JVF i hodnoty
  z rozšíření číselníků SŽ (plot, kabelová rezerva…). Tlačítko **Stáhnout
  SVG (ZIP)** v hlavičce legendy zabalí znaky jako SVG do složek podle
  objektů se seznamem `znaky.csv`.
- **Ukázkové soubory ŽXML** — oficiální ukázka SŽ (1.4.2.1), minimální
  změnové věty a schematické nádraží v místě stanice Řevnice (1.5.1.6,
  smyšlená data, validní proti XSD SŽ).
- **Export do CAD i v ŽXML** — výkres ve vzhledu datového modelu: znaky SŽ
  ze stylů SLD jako bloky v jejich barvě, objekty JVF podle Katalogu
  DTM ČR, atributy objektů v XDATA.
- **Kurzor „ruka" nad klikatelným prvkem** ve 2D mapě i ve 3D scéně —
  hned je vidět, že prvek jde kliknutím vybrat. Při měření, dotazu na
  parcelu a nastavování středu otáčení zůstává křížek.
- **Více prvků v jednom místě** (2D i 3D) — klik do místa, kde leží víc
  prvků přes sebe, otevře kartu „Prvky v tomto místě (N)" se značkou, typem,
  ID a popisem každého prvku; najetí na řádek prvek zvýrazní, klik ho vybere
  (Esc, klik mimo nebo posun mapy kartu zavře). Jeden prvek se vybere rovnou.
- **Stavový řádek „Pod kurzorem"** u spodního okraje mapy průběžně vypisuje
  všechny prvky pod kurzorem (stejné typy sloučené, např. „hranice budovy
  ×2"). Ve 3D se nepočítají skryté vrstvy a prvky vyřazené filtrem.

### Změněno
- **Prvek vybraný kliknutím v mapě se v Přehledu prvků posune nahoru**
  (hned pod přišpendlenou hlavičku své kategorie) místo doprostřed
  seznamu — pod ním je místo pro rozbalené atributy.
- **Bodové značky při přiblížení nejvýš 20 px** (2D i 3D) — do 20 px se
  značka zvětšuje se zoomem jako reálný objekt (1:500), pak už ne, aby se
  husté značky nepřekrývaly; při oddálení beze změny (tečka / puntík).
- **Filtr změn i u souborů s jediným typem záznamů** — karta „Změny" nabízí
  zaškrtávátko i tehdy, když jsou všechny záznamy např. editované (dřív jen
  „Obarvit změny"); nápověda řekne, že jsou všechny stejného typu.
- **Dialekty JVF DTM jako registr** — ŽXML (a připravené UDM) jsou
  položky jednoho registru (`DIALECTS` v `jvf-dtm-types`, `PARSER_DIALECTS`
  v parseru); router, topologie, export do CAD i viewer se řídí registrem.
  Generátor typů pracuje s profily verzí.
- `JvfDtm.verze` je vždy vyřešené id datového modelu (`1.5.0.2`,
  `zxml-1.5.1.6`); surová hlavička je ve `verzeJvfDtm`, dialekt v `dialect`.
- Symbologie dialektu se volí podle verze projektu (ne podle režimu);
  popisky číselníků v panelu prvku podle verze projektu, ze kterého prvek je.
- Meziobjektová topologie se pro ŽXML spouští dle podkladové verze JVF
  (objekty SŽ do párů nevstupují); kontrola rozsahu výšek ZPS se vztahuje
  i na objekty H3D.

### Opraveno
- **Křížek kurzoru ve 2D mapě při měření a dotazu na parcelu** — styl
  OpenLayers (`.ol-viewport canvas { all: unset }`) ho přebíjel, takže
  zůstával běžný kurzor.
- **Soubory s tisíci entitami XML se načtou** — parser odmítal soubor, který
  obsahoval víc než 1 000 entit jako `&quot;` nebo `&amp;` (např. JSON
  v atributu SŽ `KonsolidacniText`); limit se už nevztahuje na standardní
  entity, ochrana proti entitám z DTD zůstává. Týká se JVF, UDM i ŽXML.
- **Široké značky SŽ ve 3D** (tabulky návěstidel s ramenem) mají velikost
  podle šířky (`Size type="width"` v SLD), ne 5× větší.
- **ŽXML: objekty JVF podle Katalogu ČÚZK i v exportu do CAD** — DXF ze
  souboru ŽXML kreslil objekty JVF jen barvou obsahové části, viewer je
  přitom kreslil podle Katalogu; teď jedno sdílené pravidlo
  (`usesDialectStyle`).

## [2026.12.6] - 2026-12-06

### Změněno
- **Hlavní adresa superjvf.cz pro vyhledávače** — `cz-dtm-utils.vercel.app`
  a `www.superjvf.cz` se trvale přesměrují na `superjvf.cz`; kanonická
  adresa, sitemap a strukturovaná data míří na `superjvf.cz`; náhledový
  obrázek pro sdílení odkazu; nová stránka **/about** s textem O aplikaci
  pro vyhledávače.

## [2026.11.23] - 2026-11-23

### Změněno
- **Měření používání: nové události** — zapnutí / vypnutí vrstvy (jen typ
  objektu), počet posunů mapy ve 2D a 3D (dávkově, bez polohy) a soubor, který
  se nepodařilo načíst nebo který aplikace odmítla (nevydaný nástroj UDM /
  JŽM, nepodporovaná verze) — bez názvu souboru. Popis v O aplikaci
  aktualizován.

## [2026.11.20-3] - 2026-11-20

### Změněno
- Interní údržba bez změn pro uživatele.

## [2026.11.20-2] - 2026-11-20

### Změněno
- Interní údržba bez změn pro uživatele.

## [2026.11.20] - 2026-11-20

### Změněno
- Interní údržba bez změn pro uživatele.

## [2026.11.19] - 2026-11-19

### Přidáno
- **Měření: extent vlastních dat** — událost `file_load` (ne ukázky)
  nově nese ohraničující obdélník načtených dat v S-JTSK (`min_x`, `min_y`,
  `max_x`, `max_y`, celé metry). Žádné jednotlivé body ani geometrie; popis
  v info modalu aktualizován (dosud platilo „nikdy souřadnice“).

## [2026.11.11] - 2026-11-11

### Přidáno
- **Hledání ve vrstvách výkresu** — pole „Hledat vrstvu" zúží seznam podle
  názvu, elementu nebo kódu objektu (bez diakritiky); viditelnost v mapě
  nemění. Všechna pole hledání (vrstvy, legendy, Přehled prvků) vypadají
  stejně, hledají bez ohledu na diakritiku a velikost písmen a mají křížek
  pro vymazání, vidět vždy, když je pole vyplněné.
- **Přidat, nebo nahradit projekt** — jsou-li načtená data, nahrání souboru
  nebo ukázky se zeptá, zda ho přidat jako další projekt, nebo jím data
  nahradit; stejný soubor se podruhé nepřidá (upozornění).
- **Symboly v liniích v legendě a náhledech** — linie, které Katalog DTM ČR
  prokládá značkou (blesk elektrického vedení NN / VN / VVN / ZVN, třídy
  silnic „D II", „S I", „MK II", plynovod, vodovod, kanalizace, teplovod,
  produktovod, zábradlí…), ji ukazují v legendě, panelu vrstev i Přehledu
  prvků (SVG z kartografického balíčku ČÚZK) a ve 2D mapě do mezer čárkování
  — natočenou podle linie, v nativní velikosti Katalogu (1 jednotka SVG =
  0,01 mm), texty tříd silnic hlavou nahoru; při oddálení se nečitelné
  značky vynechají. Ve 3D scéně stejně: linie čárkovaná v metrech, značka
  ve vodorovné rovině v mezeře, vektorově (čára stejně tenká jako linie
  v každé vzdálenosti). Export do CAD zatím jen čárkování.
- **Export do CAD (AutoCAD DXF)** — tlačítko v hlavičce vyexportuje načtený
  projekt do DXF ve stejném vzhledu jako mapa — podle Katalogu
  kartografických symbolů DTM ČR (ČÚZK): hladiny podle objektových typů
  v barvách a čárkování Katalogu, značky Katalogu jako bloky `DTM_…`
  (převedené z SVG kartografického balíčku, v barvě značky), plochy
  vyplněné barvou Katalogu (HATCH pod obrysy, lze vypnout; ochranná pásma
  a záměry jen obrysem), popisy jako texty a atributy v XDATA. DXF pro
  AutoCAD 2013+ (true color) nebo R2000; volitelně mazané záznamy a 2D.
  DWG se neexportuje — DXF stačí v AutoCADu uložit jako DWG.
- **Vlastník parcely** — se zapnutým překryvem katastru tlačítko vedle
  měření: klik do mapy (2D i 3D) zjistí parcelu (WMS GetFeatureInfo ČÚZK —
  katastrální území, parcelní číslo, výměra, odkaz do VDP), zvýrazní
  hranici parcely (WFS katastrálních parcel INSPIRE ČÚZK, i s otvory; v 2D
  s Přiblížit na parcelu, ve 3D obrys položený na terén) a nabídne odkaz „Vlastník v Nahlížení do
  KN", který otevře parcelu ve veřejném Nahlížení do katastru nemovitostí
  podle souřadnic S-JTSK. Ikona polygonu se špendlíkem; s měřením se
  vylučuje.
- **Překryvná vrstva katastru nemovitostí** — stejně jako DTM ČR: WMS ČÚZK
  s výběrem všech nebo jednotlivých vrstev (hranice parcel, parcelní čísla,
  obrazy parcel, další prvky mapy, KM-D, analogové mapy, orientační mapa
  parcel) a vlastní sytostí; ve světlém motivu černý, v tmavém bílý
  (inverzní vrstvy ČÚZK), nad DTM a pod daty JVF, ve 3D přehoz přes terén.
- **Překryvná vrstva DTM ČR** — tlačítko „DTM" nad mapou:
  Digitální technická mapa ČR ze služeb ČÚZK (IS DMVS, veřejné, bez
  přihlášení) jako volitelný rastrový překryv nad podkladem a pod daty JVF.
  Výběr všech vrstev, celých skupin (ZPS – plochy, DI, TI, přípojky, ZPS –
  linie a body) i jednotlivých podvrstev; vlastní sytost. Celé skupiny přes
  cachované dlaždice WMTS, výběr podvrstev přes WMS. Ve 3D se vybrané
  vrstvy přehodí přes terén. Vektorová služba DTM celostátně neexistuje.
- **Měření vzdálenosti a plochy ve 2D i 3D** — tlačítko s pravítkem vlevo
  dole (inspirace mapy.cz): klikáním se přidávají body, vzdálenost se
  počítá průběžně a od 3 bodů zároveň plocha mnohoúhelníku; klik na první
  bod polygon uzavře. Popisky délek úseků, celkové délky a plochy v mapě,
  souhrn v kartě (Zpět a Nové měření aktivní jen s body). Body se
  přichytávají k bodům měření a k prvkům JVF — k vrcholům, hranám linií
  a obvodů ploch a k průsečíkům, jen k právě viditelným prvkům; kurzor
  a karta ukazují, k čemu je bod přichycený. Dvojklik měření ukončí,
  Backspace vrátí bod, Esc zavře. Ve 2D rovinně v S-JTSK; ve 3D bod
  z místa pod kurzorem (objekt, terén) a navíc šikmá vzdálenost,
  vodorovná vzdálenost a převýšení (skutečné výšky bez převýšení scény).
- **Podpora JVF DTM 1.5.0.2** — opravná verze 1.5.0.1 (ČÚZK 9. 9. 2026),
  produkční verze IS DMVS od 18. 11. 2026. Výchozí verze aplikace; soubory
  1.4.3 a 1.5.0.1 se načtou dál.

### Změněno
- **Licence: proprietární, všechna práva vyhrazena** (dřív MIT) — viz
  `LICENSE`. Používání webové aplikace pro vlastní potřebu je dovoleno;
  kopírování, úpravy a šíření kódu jen se souhlasem autora. Verze do
  2026.8.25 zůstávají pod MIT.
- **Aplikace na kořeni domény** — https://cz-dtm-utils.vercel.app/ (dřív
  `/jvf_viewer/`); staré adresy se trvale přesměrují.
- **Filtr obsahových částí v Přehledu prvků s výběrem více částí** — klik
  na část ji přidá k výběru / odebere (např. ZPS + TI), „Vše" výběr
  zruší; souhrn ukazuje vybrané části a počty „z celkem".
- **Panel vrstev kompaktnější** (nižší řádky — vejde se víc vrstev)
  a hlavičky obsahových částí s celým názvem („DI Dopravní infrastruktura")
  v panelu i Legendě DTM.
- **Přehled prvků** — hlavičky skupin jako ploché řádky bez rámečku
  a zaoblení (jako panel vrstev).
- **Legendy** — stálá výška modálu (při hledání bez výsledků se nezmenší)
  a viditelný posuvník.
- **Tmavý motiv** — tlačítka nad mapou světlejší s obrysem, vidět i na
  černém podkladu.
- **Jednotné zaoblení 10 px** (token `--app-radius`) pro tlačítka, lišty
  a karty nad mapou, modály i karty v seznamech; ikonová tlačítka zůstávají
  kruhová.
- **Přiblížení „+ | −" nad mapou** vpravo od přepínače 2D | 3D (2D mapa
  i 3D scéna); hover tlačítek nad mapou vyplní celou polovinu lišty jako
  na mapy.cz. Řádky vrstev výkresu s hoverem přes celou šířku panelu,
  ikona stylu svisle uprostřed.
- **Obsahové části (ZPS, TI, DI, …) tlustým podtržením** názvu v barvě části
  místo barevné tečky — ve vrstvách výkresu, legendě i čipech filtru
  Přehledu prvků. Řádky vrstev a Přehledu prvků už nemají barevnou tečku
  projektu; projekt záznamu je uvedený v jeho detailu. Barvy projektů
  (sekce Projekty, čipy filtru) se nepletou s barvami obsahových částí.
- **Odebrání projektu ikonou popelnice** místo „×", s potvrzením v dialogu;
  levý panel je o 20 px širší (340 px).
- **Nadpis „Vrstvy výkresu"** v levém panelu místo „JVF vrstvy".
- **Legenda DTM jako dlaždice** — velký náhled ve tvaru geometrie (značka
  bodu, lomená linie, plocha s výplní a obrysem) podle Katalogu DTM ČR,
  pod ním název a typ geometrie s kódem; definiční bod je odlišený od
  plochy stejného jména, velmi světlé plochy mají jemný obrys.
- **Přepínač 2D | 3D nad mapou vpravo nahoře** místo tlačítka „3D"
  v hlavičce.
- **Tlačítko „Terén" nad mapou** (jen ve 3D, vedle Katastru, ikona hory)
  nahrazuje přepínač „Terén (ČÚZK DMR5G)" v levém panelu; se zapnutým
  terénem má aktivní barvu textu.
- **„O aplikaci a historie verzí" a Legenda DTM** se otevírají z nabídky
  (ikona mřížky vlevo v hlavičce) — zdvojená ikona „i" v patičce levého
  panelu odpadla.
- **Karty nad mapou** (Podkladová mapa, DTM, Katastr) se otevírají pod lištou
  přes mapu a neodsouvají sousední skupinu tlačítek.
- **Vodotisk „Přetáhněte data ve formátu JVF"** s ikonou uprostřed levého
  panelu, dokud nejsou načtená data; ikona je tlačítko, které otevře výběr
  souboru. Nahrazuje hlášku „Nahrajte JVF soubor".
- **Výběr podkladové mapy nad mapou** (jako mapy.cz): tlačítko
  „Podkladová mapa" vlevo nahoře otevře kartu se seznamem náhledů — Základní
  mapa, Letecká (ortofoto) a Prázdná; vybraná mapa je podbarvená a pod
  Základní / Leteckou je minimalistický posuvník sytosti. Vedle je rychlé
  přepnutí na leteckou mapu a zpět. Stejně tak překryvy **DTM ČR**
  a **Katastr nemovitostí** — tlačítka „DTM" a „Katastr" nad mapou otevřou
  kartu s přepínačem, sytostí a výběrem vrstev; když je některá vrstva
  překryvu zobrazená, má tlačítko aktivní barvu textu. Sekce „Podkladové
  mapy", „DTM ČR" a „Katastr nemovitostí" z levého panelu odpadly.
- **Sytost podkladu a překryvů od 0** — posuvníky jdou až na nulu, podklad
  lze udělat úplně průhledný (dřív minimum 10 %).
- **Projekt v panelu: oko a zeměkoule** — oko u projektu skryje / zobrazí
  všechny jeho prvky ve 2D, 3D i v Přehledu prvků (skrytý projekt je
  ztlumený); zeměkoule nahradila ikonu „i" a přiblíží pohled na rozsah
  projektu. Verze JVF DTM / dialektu je v tooltipu názvu projektu.
- **Panel vrstev a Přehled prvků sdílejí viditelnost** — kategorie (objektový
  typ) v tabulce má ikonu oka, která ji skryje v mapě (2D i 3D) i v panelu
  vrstev; skrytí vrstvy v panelu se naopak promítne do tabulky (ztlumená
  kategorie s přeškrtnutým okem). Filtr obsahové části z tabulky ztlumí
  odfiltrované části v panelu vrstev.
- **Kategorie v Přehledu prvků ve stylu legendy** — hlavička kategorie má
  náhled symbolu, název a řádek skupina · obsahová část · element jako
  položka legendy DTM (sdílené kreslení symbolu). Seznam při přepnutí oka,
  filtru nebo rozbalení skupiny zůstává na místě.
- **Podklad „Prázdná"** — třetí volba podkladových map vedle Základní mapy
  a Ortofota: bez podkladu, pozadí je ve světlém motivu bílé a v tmavém
  černé (dřív světle / tmavě šedé). Nahrazuje skryté vypnutí podkladu
  druhým klikem na aktivní tlačítko; posuvník sytosti je bez podkladu
  neaktivní.
- **Nový vzhled podle Material Design 3** — jednotná tlačítka (plná,
  tonální, obrysová, ikonová), segmentové přepínače režimu a podkladu,
  přepínače vrstev, filtrační čipy, vyhledávací pole, boční panely
  a dialogy se standardními tvary, typografií Roboto a barevnými rolemi.
- **Světlý / tmavý motiv celé aplikace** — tlačítko motivu dřív měnilo jen
  pozadí mapy, nyní přepíná celé rozhraní; výchozí je světlý motiv.
- **Mobilní rozložení** — panel vrstev je na úzké obrazovce výsuvný
  (ikona nabídky, zavření klepnutím vedle nebo Esc) a obsahuje přepínač
  režimu; popisky tlačítek v liště se na užší obrazovce skryjí do ikon.
- **Zavírací tlačítka** v hlavičce panelů Kontrol a Přehledu prvků.

### Opraveno
- **3D: SVG ikony bodů nemizí při přiblížení** — ikona se skrývala podle
  vzdálenosti kamery od středu otáčení (nad 150 m) a nic ji nenahradilo;
  teď se podle skutečné velikosti na obrazovce střídá ikona a puntík
  (jako 2D), hned po zapnutí i při každém pohybu kamery.
- **3D: SVG značky bodů rychle a bez výpadku scény** — značky se rastrují
  nejvýš na 256 px (fyzická velikost beze změny); dřív v nativní velikosti
  SVG, u velkých souborů WebGL ztratil kontext a scéna po posunu zmizela.
- **Plot jako plná čára s příčkami** (jako mapa ČÚZK) — vzor Katalogu
  „0,15 10,0" se kreslil doslova jako řídké tečky. Teď plná čára 0,18 mm
  s krátkými příčkami po 10 mm v mapě, legendě i panelu vrstev; ve 3D
  a exportu do CAD plná čára.
- **Legenda a panel vrstev u objektů se značkou podle atributu** — legenda
  ukazovala jen první variantu Katalogu (podpěrné zařízení vždy jako
  „stožár příhradový"), takže neodpovídala mapě a varianty jako „nástěnná
  konzola" nešly vyhledat. Legenda má nově dlaždici pro každou hodnotu
  (hledá i v nich), panel vrstev a Přehled prvků značku podle dat.
- **Posuvník sytosti podkladové mapy jde znovu táhnout** — dřív reagoval
  jen na kliknutí, tažení se po prvním kroku přerušilo.
- **Vzhled JVF podle Katalogu DTM ČR** — vzhled se nově řídí i typem
  geometrie (bod / linie / plocha / definiční bod), ne jen kódem objektu:
  - bodové objekty s variantou podle atributu (šachty, stožáry, zařízení
    sítí TI, drobné stavby…) mají svou značku z Katalogu — dřív se
    zobrazovala jen obecná značka objektu (ze 225 SVG se používalo 28),
  - definiční body ploch nesou plošnou značku (les, zahrada, hřbitov,
    jezero, zemědělské plochy, drobné stavby…),
  - ochranná a bezpečnostní pásma a záměry se kreslí obrysem barvou
    Katalogu s průsvitným nádechem — dřív plnou neprůhlednou plochou
    (Katalog u nich uvádí barvu obrysu v poli výplně),
  - trasy vodovodu, stokové a teplovodní sítě, protikorozní ochrana, jiné
    zařízení staveb TI a podzemní objekt ZPS se kreslily náhradní barvou
    (v Katalogu měly kód bez úvodní nuly),
  - opravené odkazy na neexistující SVG (komora a výusť stokové sítě,
    šachta teplovodu, přístavy).
- Swatch plochy v legendě a panelu vrstev zachovává průhlednost výplně
  (plocha jen obrysem už není plný čtverec).
- **Mapa, legenda a 3D z jedné definice stylu** — zvýraznění změnových vět
  (nové / editované / mazané) už prvek nepřebarví celý (osa komunikace
  v legendě černá, v mapě zelená), ale kreslí pod ním průsvitný lem barvy
  změny ve 2D i 3D; prvek si ponechá styl jako v legendě. 3D bere styl po
  záznamech (varianty podle atributu jako ve 2D) a obrys plochy kreslí
  barvou obrysu jako 2D. Záznam, jehož varianta nemá v Katalogu barvu
  (např. OP silnice II. třídy), přebírá barvu z legendy místo náhradní
  barvy obsahové části. Panel vrstev kreslí swatch stejnou funkcí jako
  legenda a Přehled prvků.
- **Rozpixelovaný katastr / DTM / podklad ve 3D** — při přiblížení se
  kolem středu pohledu stáhne podrobný výřez (podklad i překryvy, až
  ~0,1 m/px) a nanese se přes celkovou texturu terénu; stahuje se jen okolí
  pohledu (velikost podle vzdálenosti kamery, po zastavení kamery, drobné
  posuny nic nestahují), při oddálení výřez zmizí. Textury mají anizotropní
  filtrování, takže čáry a popisy zůstávají ostré i při šikmém pohledu.
- **Klik ve 3D při otáčení / posunu scény** — za klik (výběr prvku, bod
  měření, nový střed otáčení) se ve 3D bere jen krátké stisknutí do 200 ms
  bez tažení; dřív se klik zaregistroval i po posunu scény tam a zpět
  nebo po dlouhém stisknutí.
- **Filtr obsahových částí v Přehledu prvků** nabízel pevně všech pět částí
  bez ohledu na data a souhrn ukazoval vždy celkové počty. Tlačítka se nyní
  tvoří podle částí přítomných v datech, souhrn ukazuje počty ve filtru
  a filtr platí i pro 2D a 3D mapu (dřív jen tabulka).
- Filtry obsahové části a úrovní umístění jsou v Přehledu prvků vidět
  vždy, když jsou data — dřív se při jediné části / úrovni (běžné u JVF,
  vše na úrovni 0) skryly, takže u JVF chyběly.
- **Klik do mapy neoznačil nový prvek v Přehledu prvků** — prvky s prázdným
  `<ID/>` (nové záznamy changesetu, ID přiděluje IS DMVS) měly prázdný
  identifikátor a klik je ignoroval. Prvky bez ID a s duplicitním ID nyní
  dostanou interní UUID (jen v aplikaci), takže se klik v 2D i 3D vždy
  spáruje se správným řádkem.
- Parser čte identifikátory (`ID`, `IDZmeny`, `IDObjektu`, …) doslova jako
  text — dřív převod na číslo ztrácel úvodní nuly (`00123` → `123`)
  a `1e5` měnil na `100000`; prázdné `<ID/>` je chybějící ID, ne prázdný text.
- Posun Přehledu prvků na vybraný řádek trvá nejvýš 0,3 s (dřív plynulý
  posun prohlížeče přes sekundu) a klik na prvek, jehož řádek už je
  v seznamu, seznam zbytečně nepřekresluje.
- Uzavřené obvody ploch (`Obvod3D`) se už nehlásí jako křížení linie
  (`LINE_SELF_INTERSECTION`) — dotyk první a poslední úsečky v uzavíracím
  vrcholu je povolený (falešné chyby i v ukázkách JVF 1.4.3 a 1.5.0.1).
- Soubor JVF s neznámou verzí 1.5.x dostával katalog a číselníky 1.4.3;
  nově se použije verze podle struktury souboru.
- Katalog entit obsahuje i atributy, které se vyskytují jen v referenčních
  nebo aktualizačních záznamech (např. `IDRDTI` u O6 v 1.5.0.2).
- Legenda se po načtení souboru jiné verze při dalším otevření překreslí
  (dřív zůstal katalog verze platné při prvním otevření).
- Hláška o nepodporované verzi vypisuje aktuální seznam podporovaných verzí.

## [2026.8.25] - 2026-08-25

### Přidáno

- **Popisky číselníkových atributů** v panelu detailu prvku — u kódovaných
  atributů se vedle číselného kódu zobrazí i český popisek z číselníku DTM
  (např. `2 — dálnice II. třídy`). Mapování `kód → text` se generuje
  build-time z XSD (`ENUM_LABELS`), překlad běží jen pro sekci „Atributy
  objektu"; nekódované atributy zůstávají beze změny. Kromě číselníků se
  překládají i **boolean atributy** (`xs:boolean`, v XML `0`/`1`) na
  `ne`/`ano` — např. `KritickaTI`, `NeuplnaData`, `HraniceJinehoObjektu`,
  `OchrannaFunkce`. Skutečná čísla (počty, rozměry jako `PocetVedeniVTrase`)
  a identifikátory/volný text zůstávají beze změny.
- **Podpora JVF DTM 1.5.0.1 souběžně s 1.4.3** napříč všemi balíčky
  (parser, topologie, viewer). Čtení archivních 1.4.3 souborů zůstává beze
  změny — verze se **detekuje automaticky** podle obsahu souboru a zobrazí
  se u načteného projektu (viz „Změněno" → verze u projektu).
  - **Parser**: verzní router `parseJvfDtm` (1.4.3 i 1.5.0.1), nová struktura
    1.5.0.1 — operace v názvu elementu záznamu (`ZaznamObjektuIns/Upd/Del`,
    referenční `RefV/RefN…` a přeshraniční `Pe…` věty), geometrické wrappery
    (`Bod/Linie/Plocha/Obvod3D`), sdílené atributy PSPI, doprovodné info
    (`…GAD/KAD/DTI/VydejZPS/VydejDTI/VydejPSPI`) a `TypDatoveSady`. Katalog
    1.5.0.1 vygenerován z distribučního XSD (nové objekty, PSPI, bez KI
    a zrušeného objektu).
  - **Protokol chyb**: samostatný parser `parseErrorProtocol`
    (`ServisJVFDTM/ProtokolChyb`) + zobrazení jako report ve vieweru.
  - **Topologie**: páry DefBod↔Plocha pro 1.5.0.1 (66), režim „Výdej PSPI",
    bezpečný default pro neznámou verzi (jen generické kontroly).
  - **Viewer**: nová obsahová část **PSPI** v legendě a mapě (nové/PSPI typy
    mají styl), verzní legenda, auto-detekce verze při načtení.
- **Nová obsahová část PSPI** (plánované stavební práce infrastruktury) —
  vlastní sekce v legendě a barevné odlišení v mapě.
- Sekce **Projekty** v levém panelu je nově **sbalitelná** (klik na
  hlavičku „Projekty") — s více načtenými soubory seznam narůstá a zabíral
  místo; počet projektů zůstává v hlavičce vidět i ve sbaleném stavu.
- Klik na projekt v sekci **Projekty** přiblíží pohled na jeho rozsah —
  ve 2D mapě i ve 3D scéně (animovaný přesun kamery).
- **Více JVF souborů (projektů) naráz** — další výběr souboru nebo drag &
  drop načtená data nenahrazuje, ale **přidává jako samostatný projekt**
  (až 8 projektů; hodí se pro navazující projekty v jedné mapě). Levý panel
  má novou sekci **Projekty** (název souboru, barevná tečka, počet záznamů,
  tlačítko × pro odebrání); odebráním posledního projektu se viewer vrátí
  do prázdného stavu. Při ≥2 projektech přibude v Přehledu prvků filtr
  **Projekt** (chips) promítající se do tabulky i 2D/3D mapy; vrstvy
  a skupiny stejného typu z různých projektů odlišuje tečka projektu.
  Topologická validace běží per projekt a klik na projekt v seznamu
  přiblíží jeho rozsah; **3D terén se při ≥2 projektech stahuje zvlášť
  kolem každého projektu** (okolí 800 m místo společného bboxu), takže
  dva projekty daleko od sebe nestáhnou obří model přes prázdnou plochu
  mezi nimi. Identifikátory záznamů se při více projektech kvalifikují
  projektem, takže stejná DTM ID ve dvou souborech nekolidují.
  S jedním načteným souborem se chování vieweru nemění.
- JVF soubor lze nově načíst **přetažením myší (drag & drop)** kamkoli nad
  okno aplikace — při přetahování se zobrazí vizuální nápověda, upuštění
  souboru ho načte stejně jako výběr přes tlačítko „Nahrát soubor".
- **Filtrování prvků podle úrovně umístění (LEVEL)** v Přehledu prvků —
  pokud data obsahují víc úrovní (−3 až +3 z atributů
  `UrovenUmisteniObjektuZPS/TI/DI`, plus skupina „bez úrovně"), zobrazí se
  v panelu řádek chipů **Úroveň**. Odškrtnuté úrovně se skryjí v tabulce
  i ve **2D a 3D mapě**; filtr se kombinuje (AND) s viditelností vrstev
  a changeset přepínači a resetuje se při načtení nového souboru.
- **Barevné rozlišení changeset záznamů**: kromě mazaných (`ZapisObjektu='d'`,
  červeně) se nyní dají zvýraznit a vypínat/zapínat i **nové** záznamy
  (`'i'`, zeleně) a **editované** záznamy (`'u'`, oranžově) — samostatné
  přepínače pod seznamem vrstev, ve 2D i 3D. Přepínač se zobrazí jen pro
  typy zápisu obsažené v nahraném souboru.
- **Podkladová mapa na 3D terénu** — na povrch DMR (ČÚZK DMR5G) lze ve 3D
  scéně namapovat jako texturu **Základní mapu** nebo **Ortofoto ČÚZK**
  (stejné vrstvy jako ve 2D, dlaždice nativně v S-JTSK / EPSG:5514).
  Ovládání ve spodní liště 3D: volba podkladu (Žádný / Základní mapa /
  Ortofoto) + posuvník průhlednosti, aby vykreslené prvky zůstaly čitelné.
  Volba podkladu automaticky zapne terén; načítání běží asynchronně
  s indikátorem a selhání sítě scénu nerozbije.
- **Klikací (e2e) testy vieweru** — Playwright smoke sada (`jvf_viewer/e2e/`)
  pokrývající načtení JVF souboru, odmítnutí nesprávné verze, panely
  validace a přehledu prvků, přepínání 2D/3D, modály a ovládací prvky.
  Spouští se přes `npm run test:e2e` v `jvf_viewer`.

### Změněno

- **Verze JVF se zobrazuje u projektu, ne v hlavičce.** Za názvem každého
  načteného souboru v panelu „Projekty" je malá info ikona `i` — po najetí
  ukáže „Verze JVF …" daného souboru. Verze se detekuje automaticky z obsahu;
  z hlavičky zmizel dřívější přepínač i potvrzovací dialog o ztrátě dat.
  Při více projektech tak může každý řádek ukazovat jinou verzi.
- **Klik na prvek v mapě (2D i 3D) automaticky otevře „Přehled prvků"**, pokud
  byl zavřený, a rovnou v něm prvek vybere, rozbalí jeho atributy a odscrolluje
  na něj. Dříve klik do mapy fungoval jen při už otevřeném panelu; klik do
  prázdné plochy i nadále nedělá nic.
- **Přehled prvků** — hlavička kategorie zůstává při scrollování
  **přišpendlená nahoře** panelu; v dlouhém seznamu (např. stovky podrobných
  bodů v jedné kategorii) je tak stále vidět, ve které kategorii se nacházíte.
  Jakmile doscrollujete k další kategorii, její hlavička předchozí vystřídá.
- **Sjednocené ovládání podkladové mapy**: volba Základní mapa / Ortofoto
  v levém panelu nově řídí 2D mapu i texturu na 3D terénu (jeden zdroj
  pravdy); separátní panel „Podklad" ze spodní 3D lišty byl odstraněn.
  Pod tlačítky přibyl posuvník **sytosti** (ikona kapky, 10–100 %, výchozí
  100 %) — průhlednost podkladu platí shodně pro 2D i 3D. Aktivní volba
  podkladu během 3D automaticky zapne terén; samotné přepnutí do 3D ale
  terén nevnucuje — textura se nanese, až když je (nebo se stane) terén
  zapnutý.
- **Přepínač světlý/tmavý režim** je nově jediné toggle tlačítko ☀️/🌙
  v hlavičce (dříve dvojice tlačítek ve spodní 3D liště) a funguje i ve
  **2D** — mění barvu plochy pod vrstvami, viditelnou při vypnutém
  podkladu, i pozadí 3D scény.
- 3D scéna má nově **výchozí světlé pozadí** (dříve tmavé) — barvy prvků
  z Katalogu ČÚZK počítají se světlým podkladem stejně jako 2D mapa.
  Tmavé pozadí zůstává dostupné přepínačem, pomocná mřížka se barevně
  přizpůsobuje zvolenému pozadí.

### Opraveno

- **Barvy sítí v legendě a vrstvovém panelu** nyní souhlasí s vykreslením
  v mapě. Trasy sítí nesou barvu jen ve variantách, takže se dřív v legendě
  i panelu zobrazovaly jednotnou oranžovou (fallback obsahové části TI) —
  nově se použije **reprezentativní barva z variant** (elektro červená, plyn
  zelená, voda modrá, kanalizace hnědá, teplovod oranžová). Kanalizace
  a teplovod tak jdou v legendě od sebe rozeznat.
- **27 poškozených výplní** objektů (příkop, manipulační plocha, nádrž, …),
  u nichž se barva omylem uložila do `strokeWidth` (a objekt tak ztratil
  výplň a dostal monstrózní obrys), opraveno zpět na správnou `fillColor`.
- **Výkon 3D scény** (`threeScene.ts`) — skrývání SVG sprite ikon při pohybu
  kamery (orbit/pan/zoom) už neprochází celou scénu (`scene.traverse`) na
  každý mousemove, ale jen udržovaný seznam spritů; materiály stejné barvy
  a stylu se navíc sdílejí mezi záznamy místo vytváření nové instance pro
  každý jednotlivý objekt. Beze změny chování (highlight, filtry, changeset
  barvy i click-picking fungují stejně jako dřív).
- **Parser (`jvf-parser`) nově validuje vstupní XML** (`XMLValidator.validate`
  z `fast-xml-parser`) — nepárové/oříznuté tagy nebo jinak nevalidní XML dřív
  prošly tiše a vrátily neúplný/zavádějící `JvfDtm`. Nově se vyhodí
  srozumitelná chyba `Neplatný XML soubor: … (řádek …, sloupec …)`.
- Parser nově hlásí (`console.warn`) neočekávanou hodnotu `TypZapisu` (jinou
  než „kompletní zápis"/„změnové věty") a nepodporovanou verzi `VerzeJVFDTM`
  (mimo `SUPPORTED_VERSIONS` z `jvf-dtm-types`) — dřív se hodnoty tiše
  přetypovaly bez ověření. Parsování v obou případech pokračuje (nejedná se
  o fatální chybu), jen upozorní na neočekávaný vstup.
- Obvodové linie ploch (MultiCurve) se ve 2D mapě mohly vykreslovat jako
  obří pruhy přes celou mapu (pozorováno u `BudovaPlocha` z ukázkových OPL
  dat). Příčina v parseru: atribut `srsDimension="3"` nese element
  `gml:MultiCurve`, ale členské `LineString` ho nemají — parser jim místo
  zdědění hodnoty z rodiče (GML sémantika) přiřadil default 2, takže se 3D
  souřadnice četly po dvojicích a výšky se interpretovaly jako polohy.
  Oprava propaguje `srsDimension` z MultiCurve do členských křivek — platí
  pro 2D mapu, 3D scénu i topologické kontroly.
- Půlpixelová registrace DMR terénu ve 3D: rastr z ČÚZK `exportImage` je
  pixel-is-area (hodnota patří středu buňky), ale terén vzorkoval buňky na
  hrany extentu — na okrajích scény to posouvalo terén až o ±půl buňky
  (typicky 2–4 m). Nyní se vzorkují středy buněk; stejně opraveny vrstevnice
  a UV mapování podkladové textury. Nalezeno při prověřování hlášeného
  posunu DMR (~50 m západně), který se přitom nepotvrdil — skutečná odchylka
  vůči referenčnímu vrcholu Sněžky byla do 4 m.
- Prvky bez přiděleného DTM ID (nově vytvořené JVF soubory DI/TI, jejichž
  záznamy se teprve budou do DTM vkládat) jsou nyní plnohodnotně
  identifikovatelné pomocí syntetického klíče — funguje pro ně klik v mapě
  (2D i 3D), zoom, zvýraznění i detail atributů v Přehledu prvků. Dříve byly
  řádky bez ID neklikatelné a výběr prvku v mapě je ignoroval.
- **Bezpečnost**: panel vrstev (`layerPanel.ts`) vkládal název, skupinu,
  kategorii a obsahovou část objektového typu přes `innerHTML` — hodnoty
  pocházející z libovolného nahraného JVF souboru mohly obsahovat cizí
  HTML/JS (XSS). Nahrazeno bezpečným sestavením DOM přes `createElement` /
  `textContent`, vizuálně beze změny.
- Chybové hlášky při selhání načtení JVF souboru (`fileUpload.ts`) uživateli
  zobrazovaly surový technický text výjimky. Nyní se zobrazí srozumitelná
  česká hláška a technický detail jde jen do konzole (`console.error`).
- **Topologie — kontrola 3.4 (self-intersection linií)** nedetekovala
  kolineární překryv ani dotyk vrcholu na jiném segmentu (T-junction) —
  `segmentsIntersect` používal jen ostré nerovnosti, takže tyto případy
  procházely bez chyby, přestože specifikace zakazuje linii se "křížit i
  překrývat". Nyní `LINE_SELF_INTERSECTION` hlásí i tyto případy.
- **Topologie — Vrstva 3 (DefBod ↔ Plocha, Osa ↔ Obvod) ignorovala díry
  polygonů** (interior rings) — definiční bod nebo bod osy ležící uvnitř
  díry plochy/obvodu byl mylně vyhodnocen jako "uvnitř". `pointInPolygon`
  nově zohledňuje `interiors`; dotčeno `checkDefBodInPlocha`,
  `checkOsaInObvod` a `checkDelAreaContainsDefBodPlocha`.
- **Topologie — `checkDanglingEnds` hlásil false positive u samostatné
  uzavřené smyčky** (linie, kde začátek ≈ konec v toleranci 0,05 m) — oba
  konce se ohlašovaly jako volné, i když jde o platně uzavřenou linii bez
  potřeby návaznosti na jinou.
- Odstraněn mrtvý kód (`lineInPolygon`, `toXYFlat` v `geometry-math.ts`),
  nikde v monorepu nepoužívaný.

### Odstraněno

- Tlačítko **„Zoom na data"** v hlavičce — funkci nahradil **klik na projekt**
  v sekci Projekty (přiblíží pohled na jeho rozsah ve 2D i 3D). Automatické
  přiblížení na rozsah po načtení souboru zůstává beze změny.

## [2026.6.16.2] - 2026-06-16

### Přidáno

- V panelu **„Přehled prvků"** se v detailu záznamu nově zobrazuje
  **nadmořská výška** (Z-souřadnice z geometrie) — u bodu jedna hodnota,
  u linií a ploch rozsah `min–max`. Zobrazí se jen u 3D geometrií
  (`srsDimension ≥ 3`).

## [2026.6.16] - 2026-06-16

### Opraveno

- 3D scéna byla severo-jižně zrcadlená proti 2D mapě — sever vycházel dole
  na obrazovce. Three.js kamera při pohledu shora má +Z na obrazovce dole,
  takže JVF Northing (`Y`) je při mapování do scene Z nutné invertovat
  (`cy − Y` místo `Y − cy`). Oprava platí stejně pro JVF geometrii i pro
  podkladový terén DMR5G, takže obě vrstvy nadále sedí. Žádná změna v
  parseru ani v topologii.

## [2026.6.10] - 2026-06-10

### Přidáno

- Panel **„Přehled prvků"** (tlačítko v hlavičce vedle „Zkontrolovat") —
  vypisuje všechny načtené záznamy seskupené podle objektového typu, s
  filtrováním podle obsahové části (Vše / ZPS / TI / DI / GAD / OPL) a
  fulltext vyhledáváním v názvu / `elementName` / ID. Klik na záznam
  zoomuje (2D i 3D) a rozbalí inline detail s tabulkou společných i
  specifických atributů. U malých souborů (≤ 8 typů) se skupiny
  automaticky rozbalí. ZapisObjektu je odlišen barevným badge
  (I = zelená, U = žlutá, D = červená). Druhý klik na aktivní řádek
  zruší výběr. Panel je vzájemně exkluzivní s panelem topologické
  validace. Klik na prvek v mapě (2D i 3D) při otevřeném panelu
  prvek vyhledá v seznamu, rozbalí jeho skupinu a detail, scrollne
  k němu a zvýrazní ho.
- Tlačítka výběru podkladové mapy (*Základní mapa* / *Ortofoto*) lze nyní
  kliknutím na aktivní volbu vypnout — JVF vrstvy zůstanou viditelné nad
  prázdným pozadím mapy. Druhý klik podklad opět zapne.
- Přepínač **„Zobrazit mazané (červeně)"** v levém panelu vieweru. Sekce se
  zobrazí jen u změnových vět (`TypZapisu='změnové věty'`) obsahujících
  alespoň jeden záznam s `ZapisObjektu='d'`. Po zaškrtnutí se mazané
  geometrie vykreslí sytě červeně ve 2D i 3D, po odškrtnutí se skryjí.
  Default je zaškrtnuto — uživatel po nahrání changesetu hned vidí, co se
  bude rušit.

## [2026.4.30] - 2026-04-30

### Přidáno

- README v rootu repozitáře a v každém ze čtyř workspace balíčků
  (`jvf-dtm-types`, `jvf-parser`, `jvf-topology`, `jvf-viewer`). Anglicky,
  zaměřené na vývojáře — popis veřejného API, architektury, vývojového
  workflow a jednotlivých kontrol topologie.

## [2026.4.29] - 2026-04-29

První veřejné vydání aplikace JVF DTM Prohlížeč.

### Přidáno

- Vercel Web Analytics (cookieless, GDPR-friendly) a Speed Insights pro
  měření návštěvnosti a Core Web Vitals (LCP, INP, CLS, TTFB). Aktivní pouze
  na produkčním Vercel hostu, lokálně se neodesílá nic.
- SEO meta tagy v `index.html` — title, description, keywords, robots,
  canonical URL, Open Graph (Facebook, LinkedIn), Twitter Card a JSON-LD
  structured data (`WebApplication`) pro vyhledávače.
- Favicon ve formátu SVG s motivem DTM (půdorys budovy s vrcholy a definičním
  bodem).
- `robots.txt` a `sitemap.xml` ve veřejné cestě `/jvf_viewer/` pro crawlery.
- Legenda všech ~360 objektových typů DTM 1.4.3 v novém modalu (ikona
  `legend_toggle` vedle nadpisu „JVF vrstvy" v levém panelu). Reprezentativní
  swatch pro každý typ (bod / linie / polygon), fulltext filtr podle názvu,
  kódu nebo kategorie.
- Klikatelný odkaz na LinkedIn v patičce levého panelu (jméno autora
  s ikonou v oficiální barvě).
- Sekce „Pro vývojáře" v modalu „O aplikaci" s odkazem na GitHub a popisem
  čtyř workspace balíčků (`jvf-dtm-types`, `jvf-parser`, `jvf-topology`,
  `jvf-viewer`).
- Sekce „Charakter projektu" v modalu „O aplikaci" — explicitní označení
  jako rekreačního projektu, který nenahrazuje oficiální přejímku v IS DMVS.
- Sekce „Verze JVF DTM" v modalu „O aplikaci" — popis přepínače verze,
  chování při neshodě verze souboru a při přepnutí nad načtenými daty.
- Přepínač aktivní verze JVF DTM v hlavičce. Po nahrání souboru se
  kontroluje shoda atributu `verze` s aktivní verzí; při neshodě se soubor
  nenačte a zobrazí se modal s nabídkou přepnutí verze nebo volby jiného
  souboru.
- Geodeticky korektní velikost SVG symbolů ve 2D i 3D — 1 SVG-pixel
  odpovídá 0,5 cm v terénu (referenční měřítko 1:500). Symboly se
  přibližují / oddalují s mapou jako linie a polygony. Při velkém oddálení
  (resolution > 4 m/px ve 2D, radius > 150 m ve 3D) se symbol nahrazuje
  malou tečkou, případně skrývá.
- LICENSE MIT v rootu repozitáře a `license` / `author` / `repository`
  pole ve všech `package.json`.

### Změněno

- Plynulé škálování symbolů během zoomu — `VectorLayer` má nyní zapnuté
  `updateWhileInteracting` a `updateWhileAnimating`, takže se velikost
  ikon mění během gesta, ne až po jeho dokončení.
- 3D sprite materiál má `depthTest: true` (předtím `false`) — sprity se
  korektně překrývají s ostatní 3D geometrií.
- Diakritika v UI textech (`Prohlížeč`, `Načítám…`, `Základní mapa` apod.).

### Opraveno

- Chyba v `symbology.ts`: `strokeWidth: 246236222.0` u typu `0100000009`
  (cyklostezka) opravena na `0.25` mm — outlier z původní extrakce
  Katalogu DTM.
- Detekce `DefinicniBod` v `jvf-parser` a duplicita bodů v `MultiCurve`
  geometriích.
- 3D canvas se po zavření error panelu / přepnutí 2D → 3D nyní správně
  roztáhne na celou plochu (sekvence resize událostí v `requestAnimationFrame`).