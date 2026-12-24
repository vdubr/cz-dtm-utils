// Info modal — zobrazí README o aplikaci v překryvném dialogu.
// Obsah je staticky vložený HTML (bez závislosti na markdown parseru).

import { JVF_VERSIONS, UDM_VERSIONS, ZXML_VERSIONS, formatVersionLabel } from 'jvf-parser';
import { buildChangelogHtml } from './changelog.js';
import { APP_MODES, isAppModeEnabled, type AppMode } from '../state/appMode.js';
import { joinCs } from '../util/text.js';
import { openModalFocus } from './modalFocus.js';

const VERSIONS_DISPLAY = JVF_VERSIONS.join(', ');
const UDM_DISPLAY = UDM_VERSIONS.map(formatVersionLabel).join(', ');
const ZXML_DISPLAY = ZXML_VERSIONS.map(formatVersionLabel).join(', ');

// Texty o nástrojích UDM a ŽXML jen v buildu, kde jsou zapnuté (produkce
// JVF a ŽXML, UDM zatím ne — viz `__APP_MODES__` ve vite.config.ts).
const UDM = isAppModeEnabled('udm');
const ZXML_ON = isAppModeEnabled('zxml');
const DIALECTS = UDM || ZXML_ON;
const when = (on: boolean, html: string): string => (on ? html : '');
/** Zapnuté nástroje (z `APP_MODES`) a nástroje / formáty dialektů. */
const TOOLS = APP_MODES.map((m) => m.label);
const DIALECT_MODES = APP_MODES.filter((m) => m.dialect);
const DIALECT_TOOLS = DIALECT_MODES.map((m) => m.label);
const DIALECT_FORMATS = DIALECT_MODES.map((m) => m.dataFormat);
const TOOLS_SLASH = TOOLS.join(' / ');
/** Víc dialektů zároveň (množné číslo v textu). */
const MANY = DIALECT_TOOLS.length > 1;
/** Text nástroje podle zapnutých nástrojů (pořadí `APP_MODES`). */
const perTool = (texts: Partial<Record<AppMode, string>>): string[] =>
  APP_MODES.flatMap((m) => (texts[m.id] ? [texts[m.id]!] : []));

const TOOL_DESCRIPTIONS = joinCs(perTool({
  jvf: `<strong>JVF Prohlížeč</strong> (modrý, výchozí, na
    <code>/</code> — JVF DTM, symbologie dle Katalogu ČÚZK)`,
  udm: `<strong>UDM Prohlížeč</strong> (zelený, <code>/udm</code> — Univerzální
    datový model ČKZ)`,
  zxml: `<strong>ŽXML Prohlížeč</strong> (oranžový jako Správa
    železnic, <code>/zxml</code> — data DTMŽ Správy železnic ve formátu
    ŽXML se znaky SŽ)`,
}));
const LEGEND_DESCRIPTIONS = joinCs(perTool({
  zxml: 'objekty SŽ podle stylů SLD (souběžné čáry brzdy, spojky izolované kolejnice, značky opakované podél plotu, značky bodů podle hodnot číselníků — balíza, návěstidla…) a u objektů JVF i hodnoty z rozšíření číselníků SŽ (kabelová rezerva…)',
  udm: 'objekty UDM podle knihovny ČKZ',
}));
const PARSER_DIALECTS = joinCs(perTool({
  udm: 'UDM 2.1.1 (ČKZ)',
  zxml: 'ŽXML 1.4.2.1 / 1.5.1.6 (Správa železnic)',
}));

/**
 * Obsah O aplikaci (HTML). Sdílí ho dialog ve vieweru i statická stránka
 * `/about` generovaná při buildu (`vite.config.ts`, plugin `aboutPage`)
 * pro vyhledávače — modul proto nesmí při importu sahat na DOM.
 */
export const INFO_CONTENT_HTML = `
  <h3>Co to je</h3>
  <p>
    Webový prohlížeč souborů <strong>JVF DTM</strong> (Jednotný výměnný formát
    Digitální technické mapy ČR). Podporované verze specifikace:
    <strong>${VERSIONS_DISPLAY}</strong>${when(UDM, ` a rozšíření
    <strong>${UDM_DISPLAY}</strong> (Univerzální datový model ČKZ)`)}${when(ZXML_ON, ` a
    <strong>${ZXML_DISPLAY}</strong> (železniční data DTMŽ Správy železnic)`)}
    (verze se detekuje automaticky
    z načteného souboru; konkrétní verzi každého souboru ukáže tooltip
    názvu projektu v panelu „Projekty").
    Umožňuje načíst JVF XML soubor a prohlédnout si jeho obsah ve 2D mapě i ve
    3D pohledu. Načtený soubor se zpracovává <strong>lokálně v prohlížeči</strong>
    — obsah souborů se nikam neodesílá.
  </p>

  <h3>Hlavní funkce</h3>
  <ul>
    <li>
      <strong>Nahrát soubor</strong> — výběr JVF XML souboru z disku (lze
      vybrat i více souborů naráz), nebo jednoduše
      <strong>přetažení souborů myší</strong> (drag &amp; drop)
      kamkoli nad okno aplikace (dokud nejsou data načtená, připomíná to
      vodotisk uprostřed levého panelu; klik na jeho ikonu otevře výběr
      souboru stejně jako <em>Nahrát soubor</em>). Parsování probíhá v prohlížeči. Vedle
      tlačítka je šipka s rychlým výběrem přiložených
      <strong>ukázkových souborů</strong> (ZPS, DI, KI, OPL${when(UDM, ', UDM')}${when(ZXML_ON, ', ŽXML')}${when(DIALECTS, ` —
      nabídka ukazuje ukázky aktivního režimu`)}). Když se soubor nepodaří
      načíst, hláška rozliší <em>neplatný soubor</em> (s podrobnostmi
      z parseru, např. řádek a sloupec vadného XML) od <em>chyby
      zobrazení</em> (soubor je v pořádku, selhala aplikace).
    </li>
    <li>
      <strong>Více projektů naráz</strong> — každý načtený soubor se přidá
      jako samostatný <em>projekt</em> (až 8 projektů). Jsou-li už nějaká
      data načtená, aplikace se zeptá, zda soubor <strong>přidat</strong>
      k nim, nebo jím data <strong>nahradit</strong> (u výběru více souborů
      jen jednou); soubor, který už je načtený, se podruhé nepřidá
      (upozornění). Když se nový soubor nepodaří zobrazit, původní projekty
      zůstanou načtené (i po volbě <em>nahradit</em>). Hodí se pro navazující projekty, které chcete vidět
      společně v jedné mapě. Levý panel zobrazuje sekci
      <em>Projekty</em> se seznamem souborů (barevná tečka, počet záznamů)
      a ikonou popelnice pro odebrání (po potvrzení v dialogu); odebráním posledního projektu se viewer
      vrátí do prázdného stavu. <strong>Zeměkoule</strong> u projektu (nebo
      klik na řádek) přiblíží pohled na jeho rozsah (ve 2D mapě i ve 3D
      scéně); <strong>oko</strong> skryje / zobrazí všechny prvky projektu
      ve 2D, 3D i v Přehledu prvků (skrytý projekt je ztlumený). Hlavičku
      sekce lze <strong>sbalit</strong> (klik na „Projekty") — počet projektů
      zůstává v hlavičce vidět i po sbalení. Při ≥2 projektech přibude
      v Přehledu prvků řádek <em>Projekt</em> s přepínatelnými chipy —
      odškrtnutý projekt se skryje v tabulce i ve 2D a 3D mapě.
      V detailu záznamu (rozbalený řádek v Přehledu prvků) je uvedeno,
      do kterého projektu patří. Verze každého souboru se detekuje automaticky
      (podporované ${VERSIONS_DISPLAY}${when(UDM, ' i UDM')}${when(ZXML_ON, ' i ŽXML')}); topologická validace běží pro každý
      projekt zvlášť dle jeho verze. 3D
      terén se při více projektech stahuje <strong>zvlášť kolem každého
      projektu</strong> (okolí 800&nbsp;m) — dva projekty daleko od sebe
      tak nestáhnou obří model přes prázdnou plochu mezi nimi.
    </li>
    <li>
      <strong>2D mapa</strong> — vektorové vrstvy nad podklady ČÚZK, přepínání
      jednotlivých vrstev v levém panelu. Podkladová mapa se vybírá tlačítkem
      <em>Podkladová mapa</em> vlevo nahoře nad mapou (seznam s náhledy:
      <em>Základní mapa</em>, <em>Letecká</em> (ortofoto) nebo
      <em>Prázdná</em>; vedle je rychlé přepnutí na leteckou mapu a zpět)
      — <em>Prázdná</em> — ta podklad vypne a vrstvy výkresu zůstanou nad prázdným
      pozadím, které je ve světlém motivu bílé a v tmavém černé (užitečné pro
      kontrolu geometrie bez vizuálního šumu). Pod vybranou mapou je posuvník
      sytosti od 0 (podklad úplně průhledný) do 100 % — platí společně pro
      2D mapu i 3D scénu. Tlačítko motivu v hlavičce přepíná
      <em>světlý (výchozí) / tmavý motiv</em> celé aplikace — panely,
      dialogy, pozadí pod vrstvami ve 2D i 3D.
      <strong>DTM ČR (překryv)</strong> — tlačítko <em>DTM</em> nad mapou
      (vedle <em>Podkladová mapa</em>; se zobrazenou vrstvou DTM je zvýrazněné
      barvou textu) otevře kartu s přepínačem, který zobrazí nad podkladem Digitální technickou mapu ČR ze služeb ČÚZK
      (IS DMVS, data krajských DTM; rastr — vektorová služba DTM celostátně
      neexistuje). Zaškrtnout jde všechny vrstvy (<em>Vybrat vše</em>), celé
      skupiny (ZPS – plochy, Dopravní infrastruktura, Technická
      infrastruktura, Přípojky, ZPS – linie a body) nebo jednotlivé
      podvrstvy po rozbalení skupiny; vlastní posuvník řídí sytost. Celá
      skupina se načítá z rychlých cachovaných dlaždic (WMTS), výběr
      podvrstev přes WMS. Služby kreslí jen při přiblížení (ZPS od
      ~1 : 37 000, sítě od ~1 : 150 000, přípojky a drobné prvky od
      1 : 800). Data JVF zůstávají nad překryvem. Ve 3D se vybrané vrstvy
      DTM přehodí přes terén (terén se zapne sám). Při přiblížení se kolem
      středu pohledu dočte podrobnější výřez podkladu i překryvů (jen okolí
      pohledu, po zastavení kamery), takže čáry zůstávají ostré.
      <strong>Katastr nemovitostí</strong> — tlačítko <em>Katastr</em> nad
      mapou (vedle <em>DTM</em>; se zobrazenou vrstvou katastru je zvýrazněné
      barvou textu)
      otevře kartu se stejným překryvem z WMS ČÚZK
      (hranice parcel, parcelní čísla, obrazy parcel, další prvky mapy,
      KM-D, analogové mapy, orientační mapa parcel; všechny nebo jen
      vybrané). Ve světlém motivu je katastr černý, v tmavém bílý (inverzní
      vrstvy ČÚZK); kreslí se od 1 : 5 000, je nad DTM a pod daty JVF
      a ve 3D se také přehodí přes terén. Se zapnutým katastrem přibude
      vedle tlačítka měření tlačítko <strong>Zjistit vlastníka parcely</strong>:
      klik do mapy (2D i 3D) ukáže katastrální území, parcelní číslo
      a výměru parcely (dotaz na katastr ČÚZK), zvýrazní její hranici
      (WFS katastrálních parcel ČÚZK, i s otvory; v 2D tlačítko
      <em>Přiblížit na parcelu</em>, ve 3D obrys položený na terén)
      a nabídne odkaz <em>Vlastník
      v Nahlížení do KN</em>, který otevře parcelu ve veřejném Nahlížení do
      katastru nemovitostí s vlastníky (v nové záložce; aplikace vlastníky
      sama nestahuje — ČÚZK je strojově veřejně neposkytuje).
      Mapa (2D i 3D), legenda, panel vrstev, Přehled prvků i export do CAD
      používají <strong>jednu definici stylu</strong> — vzhled se neliší.
      Stylování podle <em>Katalogu kartografických symbolů DTM ČR</em> —
      barvy, čárkování linií a varianty podle atributů i podle typu
      geometrie (bod nese značku varianty, plocha obrys a výplň, definiční
      bod plošnou značku — les, zahrada, hřbitov…; ochranná pásma a záměry
      jen obrysem), s přepočtem tloušťky a dashů pro zvolenou úroveň
      přiblížení (referenční měřítko 1:500).
      Bodové <strong>SVG symboly mají geodeticky korektní velikost</strong> —
      1 SVG-pixel odpovídá 0,5 cm v terénu (referenční měřítko 1:500), takže
      se s mapou přibližují a oddalují stejně jako linie a polygony.
      Při velkém oddálení (zhruba nad 4 m/pixel) se symbol nahradí malou
      barevnou tečkou, jinak by byl menší než pixel obrazovky; při velkém
      přiblížení se nezvětšuje nad <strong>20 px</strong>, aby se značky
      nepřekrývaly.
    </li>
    <li>
      <strong>Ovládání</strong> — rozhraní používá standardní komponenty
      <em>Material Design 3</em> (tlačítka, přepínače, segmentové volby,
      filtrační čipy, boční panely, dialogy). Boční panely Kontrol
      a Přehledu prvků se zavírají křížkem v hlavičce nebo znovu tlačítkem
      v liště. Na úzké obrazovce (mobil, tablet na výšku) je levý panel
      vrstev <strong>výsuvný</strong> — otevře se ikonou nabídky vlevo
      nahoře, zavře klepnutím vedle panelu nebo klávesou Esc${when(DIALECTS, `; nahoře v panelu
      je aktuální nástroj, klepnutím se otevře spouštěč nástrojů (${TOOLS_SLASH})
      jako spodní panel`)}.
    </li>
    <li>
      <strong>Ovládání klávesnicí</strong> — tabulátorem
      (<em>Shift+Tab</em> zpět) se přechází mezi ovládacími prvky a obrys
      ukazuje, kde je fokus. Každý seznam — vrstvy výkresu, Přehled prvků,
      nálezy kontroly — je jedna zastávka tabulátoru; uvnitř se pohybuje
      <strong>šipkami nahoru / dolů</strong>, <em>Home</em> / <em>End</em>
      skočí na první / poslední položku. <em>Enter</em> (nebo mezerník) na
      hlavičce skupiny ji rozbalí / sbalí, na řádku prvku či nálezu ho vybere
      a přiblíží na něj, na vrstvě ji skryje / zobrazí. <strong>Šipka
      vpravo</strong> skupinu rozbalí (na rozbalené přejde na první řádek),
      <strong>šipka vlevo</strong> ji sbalí a z řádku skočí na hlavičku jeho
      skupiny. Oko kategorie v Přehledu prvků je v pořadí tabulátoru hned za
      hlavičkou. Šířku Přehledu prvků a panelu kontroly mění i úchyt na
      levém okraji panelu — šipkami vlevo / vpravo po 24 px. Karty nad
      mapou (Podkladová mapa, DTM, Katastr, Změny) otevřené <em>Enterem</em>
      převezmou fokus — tabulátor pokračuje jejich obsahem, <em>Esc</em>
      kartu zavře a vrátí fokus na její tlačítko.
      <em>Esc</em> zavře otevřené okno (O aplikaci, Legenda, dialog,
      zpětná vazba), jinak otevřený boční panel; fokus z okna (nebo
      z panelu) se pak vrátí na tlačítko, které ho otevřelo. Okna drží fokus v sobě
      (tabulátor z nich neuteče); v Legendě skočí <code>/</code> do
      hledání.
    </li>
    <li>
      <strong>Měření</strong> — tlačítko s pravítkem vlevo dole (ve 2D mapě
      i ve 3D scéně) zapne měření (podobně jako na mapy.cz). Klikáním
      přidáváte body; vzdálenost se počítá průběžně i k pozici kurzoru a od
      tří bodů se zároveň ukazuje <strong>plocha</strong> mnohoúhelníku
      z bodů. V mapě jsou popsané délky úseků, celková délka a plocha,
      v kartě nad tlačítkem souhrn (<em>Zpět</em> a <em>Nové měření</em>
      jsou aktivní, jen když je co vrátit). <strong>Klik na první bod
      polygon uzavře</strong> — body měření se také přichytávají.
      Body se <strong>přichytávají k prvkům JVF</strong> — k vrcholům
      (mají přednost), hranám linií a obvodů ploch a k průsečíkům linií;
      jen k prvkům, které jsou právě vidět (skrytá vrstva ani prvky
      skryté filtrem se nepřichytávají). Kurzor přichycení vyznačí
      (čtverec = vrchol / průsečík, kosočtverec = hrana) a karta ukáže,
      k čemu je bod přichycený.
      Dvojklik nebo klik na poslední bod měření ukončí (další klik začne
      nové), <em>Backspace</em> vrátí poslední bod, <em>Esc</em> nástroj
      zavře. Během měření klik nevybírá prvky a dvojklik nepřibližuje.
      Ve 2D jsou délky a plochy rovinné v S-JTSK (metry).
      <strong>Ve 3D</strong> se měří stejně: bod se vezme z místa pod
      kurzorem (vrchol nebo hrana objektu, povrch plochy či terénu, jinak
      vodorovná rovina), tažení myší dál otáčí scénou. Ve 3D se za klik
      (bod měření, výběr prvku, nový střed otáčení) považuje jen krátké
      stisknutí do 200&nbsp;ms bez tažení — otáčení ani posun scény body
      nepřidávají. Karta ukáže
      <em>vzdálenost 3D</em> (šikmou), vodorovnou vzdálenost, převýšení
      a plochu jako vodorovný průmět; výšky jsou skutečné (bez převýšení
      scény). Přepnutí 2D ↔ 3D měření ukončí.
    </li>
    <li>
      <strong>3D pohled</strong> — přepínač <em>2D | 3D</em> vpravo nahoře
      nad mapou (vedle tlačítek přiblížení <em>+ | −</em>, která platí pro
      2D mapu i 3D scénu). Vizualizace Z-souřadnic geometrií. Procházení
      scénou klávesami <code>W</code>/<code>A</code>/<code>S</code>/<code>D</code>
      nebo šipkami, výškové posouvání (<code>Q</code>/<code>E</code>),
      přiblížení/oddálení (<code>+</code> / <code>−</code>) a reset pohledu
      (<code>R</code>). Otáčení a náklon kamery se ovládají tlačítky ve spodní
      liště, kterou lze sbalit. Kliknutím do scény se nastaví <em>střed
      otáčení (pivot)</em> na zvolené místo. Volitelné převýšení výšky
      (1× / 2× / 5× / 10×) a možnost renderovat
      body jako SVG symboly (shodné s 2D; ikona menší než pár pixelů se při
      oddálení nahradí puntíkem a při přiblížení nepřeroste 20 px, jako ve 2D). Viditelnost vrstev se zachovává
      mezi 2D a 3D režimem. Když prohlížeč 3D zobrazení přeruší (uspání
      počítače, přetížená grafika), aplikace nabídne <em>Obnovit 3D</em>
      nebo <em>Zpět do 2D</em>.
    </li>
    <li>
      <strong>3D terén</strong> — tlačítko <em>Terén</em> nad mapou (vedle
      <em>Katastr</em>, jen ve 3D; se zapnutým terénem je zvýrazněné barvou
      textu) zobrazí pod vektorovými daty
      digitální model terénu <strong>ČÚZK DMR5G</strong> nad rozsahem načteného
      JVF souboru (při více projektech kolem každého zvlášť — viz výše).
      Povrch je obarven <em>hypsometricky</em> podle lokálního
      rozsahu výšek (tmavě zelená → žlutá → hnědá → bílá) a překryt
      <em>vrstevnicemi po 1 m</em> (zvýrazněnými každých 10 m). Terénní mesh
      i vrstevnice reagují na nastavené převýšení výšky a pomáhají zasadit
      geometrie do reliéfu krajiny. Je-li v levém panelu zvolená podkladová
      mapa (<em>Základní mapa</em> nebo <em>Letecká</em>), namapuje se místo
      hypsometrie jako <strong>textura na povrch terénu</strong> — stejná
      volba i sytost jako ve 2D, jedno ovládání pro oba režimy; volba
      podkladu ve 3D automaticky zapne terén. Vypnutím podkladu se terén
      vrátí k hypsometrickému obarvení. Zapnutý terén se po načtení dalšího
      souboru ve 3D stáhne znovu; když se to nepodaří, aplikace to ohlásí
      a tlačítko <em>Terén</em> se vypne.
    </li>
    <li>
      <strong>Topologická validace</strong> — spustí sadu kontrol nad
      načtenými daty a zobrazí panel nálezů s filtry (<em>Vše / Chyby /
      Varování</em>). Kliknutím na nález dojde k přiblížení na postižený
      objekt.
    </li>
    <li>
      <strong>Legenda DTM</strong> — všech ~360 objektových typů specifikace
      jako <em>dlaždice</em>: velký náhled ve tvaru geometrie (značka bodu,
      lomená linie, plocha s výplní a obrysem) v barvách, tloušťce
      a čárkování podle <em>Katalogu kartografických symbolů DTM ČR</em>,
      pod ním název a typ geometrie (bod, definiční bod, linie, plocha)
      s kódem. Linie se značkou v čáře (blesk elektrického vedení, třída
      silnice „S I", značky plynovodu, vodovodu, kanalizace, teplovodu…)
      ukazují tuto značku v náhledu legendy, panelu vrstev i Přehledu
      prvků a ve 2D mapě i 3D scéně ji kreslí do mezer čárkování
      (natočenou podle linie, v nativní velikosti Katalogu, se stejně
      tenkou čarou jako linie; ve 2D se při oddálení nečitelné značky
      vynechají). Export do CAD kreslí zatím jen čárkování. Objekty, jejichž značka závisí na atributu (podpěrné zařízení
      podle typu, trasy sítí podle napětí, …), mají dlaždici pro každou
      hodnotu — hledání najde i ji (např. „konzola"). Lišta
      <strong>obsahových částí</strong> nad legendou (ZPS, TI, DI, …, v UDM
      a ŽXML i jejich části) přeskočí na část a ukazuje, ve které jste;
      výběr <em>Kategorie</em> v nadpisu části skočí na kategorii, nadpis
      části a kategorie zůstávají při scrollování nahoře; klávesa
      <kbd>/</kbd> přejde do hledání. Panel vrstev
      a Přehled prvků ukazují značku nejčastější hodnoty v načtených datech
      (výčet v tooltipu řádku vrstvy); vrstvy jsou seskupené podle obsahové
      části s celým názvem (např. „DI Dopravní infrastruktura") a pole
      <em>Hledat vrstvu</em> zúží seznam podle názvu nebo kódu. Barva náhledu
      odpovídá tomu, jak se prvek vykreslí v mapě — i u sítí, které barvu
      nesou až ve variantách (elektro červená, plyn zelená, voda modrá,
      kanalizace hnědá, teplovod oranžová), takže legenda i vrstvový panel
      souhlasí s mapou. Otevře se ikonou
      <span class="material-symbols-outlined" style="font-size:14px;vertical-align:-2px">legend_toggle</span>
      vedle nadpisu <em>Vrstvy výkresu</em>. Lze fulltextově filtrovat podle
      názvu, kódu nebo kategorie.
      <br>
      <em style="color:#8b949e;font-size:11px">
        Pozn.: Barvy a styly vycházejí z Katalogu DTM 1.4.3, hodnoty však
        nebyly verifikovány kus po kuse oproti oficiálnímu zdroji ČÚZK.
        Skupinové barvy ZPS / TI / DI / GAD / OPL v záhlaví sekcí jsou
        volbou autora a neodpovídají žádné specifikaci.
      </em>
    </li>
    <li>
      <strong>Změny v souboru (nové / editované / mazané)</strong> —
      tlačítko <strong>Změny</strong> (tužka) nad mapou vedle DTM a Katastru,
      jen pro soubory se záznamy <code>ZapisObjektu</code> <code>i</code> /
      <code>u</code> / <code>d</code> (změnové věty i nově vytvořené soubory
      DI/TI, jejichž prvky ještě nemají DTM ID). V kartě přepínač
      <strong>Obarvit změny</strong> mění jen <strong>vzhled</strong>: pod
      změněné prvky ve 2D i 3D přidá průsvitný lem — nové zeleně, editované
      oranžově, mazané sytě červeně; prvek sám zůstává ve svém znaku (jako
      v legendě) a nic se neskryje. Zaškrtávátka <strong>Nové</strong> ·
      <strong>Editované</strong> · <strong>Mazané</strong> (s barevnou
      tečkou a počtem záznamů) jsou <strong>filtr</strong> — záznamy daného
      typu skryjí / zobrazí, i bez obarvení (bez obarvení je tečka šedá).
      Zaškrtávátko je pro každý typ obsažený v datech (i když jsou všechny
      záznamy stejného typu — pak jeho vypnutí skryje všechny změny).
      Tlačítko svítí, když je zapnuté obarvení nebo filtr. ${DIALECTS ? `U čistého JVF je
      obarvení ve výchozím stavu zapnuté, u souborů ${joinCs(DIALECT_FORMATS.map((f) => `<strong>${f}</strong>`))}
      (data geodeta celá jako nová) vypnuté.` : 'Obarvení je ve výchozím stavu zapnuté.'}
    </li>
    <li>
      <strong>Export do CAD</strong>${when(DIALECTS, ` (ve všech režimech — ${joinCs(TOOLS, ' i ')})`)}
      — tlačítko v hlavičce vyexportuje načtený projekt do
      <strong>AutoCAD DXF</strong> ve vzhledu datového modelu — stejném
      jako v mapě: hladiny podle objektových typů (barva, tloušťka, typ
      čáry), značky jako bloky (JVF podle Katalogu DTM ČR — značky
      kartografického balíčku ČÚZK v jejich barvě${when(UDM, ', UDM z knihovny ČKZ')}${when(ZXML_ON, `, ŽXML
      znaky SŽ ze stylů SLD v jejich barvě`)}, natočené podle atributu
      <code>Natoceni</code>), u JVF plochy
      vyplněné barvou Katalogu (lze vypnout), popisy a názvy jako texty
      (výšky pro 1:500) a atributy objektů v XDATA (v AutoCADu
      příkaz <code>XDLIST</code>). Na výběr je DXF pro AutoCAD 2013+ (barvy
      přesně) nebo DXF R2000 pro starší CAD; volitelně i mazané záznamy,
      2D výkres a — je-li v Přehledu prvků aktivní filtr — jen prvky podle
      filtru (např. jedno PS stavby). Souřadnice zůstávají v EPSG:5514. Typy čar mají
      čárkování dle vzoru (bez vložených značek).
      <strong>DWG</strong> získáte tak, že DXF otevřete
      v AutoCADu a uložíte jako DWG. Export běží lokálně v prohlížeči.
    </li>
${when(DIALECTS, `
    <li>
      <strong>Legenda v ${MANY ? 'nástrojích' : 'nástroji'} ${joinCs(DIALECT_TOOLS)}</strong>
      — stejná <em>Legenda DTM</em> (jedna legenda ve všech nástrojích)
      ukazuje objekty datového modelu ve vzhledu jeho stylů, přesně jako mapa:
      ${LEGEND_DESCRIPTIONS}; dlaždice pro každou hodnotu číselníku s českým popiskem
      (hledání najde i ji). Tlačítkem <strong>Stáhnout SVG (ZIP)</strong>
      v hlavičce legendy získáte znaky jako SVG soubory v balíku ZIP
      (složka podle objektu) se seznamem <code>znaky.csv</code> (objekt, kód,
      atribut, hodnota, barva).
    </li>
`)}
    <li>
      <strong>Přehled prvků</strong> — tlačítko v hlavičce otevře panel se
      seznamem všech načtených objektů seskupených podle typu. Hlavička
      kategorie vypadá jako položka legendy (symbol, název, skupina ·
      obsahová část · element) a zůstává při scrollování přišpendlená
      nahoře. <strong>Oko</strong> u kategorie ji skryje — stejně jako
      klik na vrstvu v panelu vrstev; viditelnost je společná pro panel
      vrstev, tabulku, 2D mapu i 3D scénu (skrytá kategorie je ztlumená).
      Části skryté filtrem obsahové části se ztlumí i v panelu vrstev. Lze
      filtrovat podle obsahové části — nabízí se ty, které v datech jsou
      (JVF: ZPS / TI / DI / GAD / OPL${when(UDM, ', UDM navíc ZPSUDM / DIUDM / OST')}${when(ZXML_ON, `,
      ŽXML ZDT / ZDD / H3D / ODSZ / SKLEP`)}); lze jich zaškrtnout více
      (klik část přidá / odebere, „Vše" výběr zruší), souhrn pak ukazuje
      vybrané části a počty ve filtru — a hledat v názvu, <code>elementName</code> nebo ID
      (seznam se zúží po krátké pauze v psaní). Řádek
      <em>Úroveň</em> ukazuje <em>úrovně umístění</em> přítomné v datech
      (LEVEL −3 až +3 z atributů <code>UrovenUmisteniObjektu*</code>, případně
      „bez úrovně") s přepínatelnými chipy — odškrtnuté úrovně se skryjí.
      Řádek <em>Atribut</em> filtruje podle <strong>hodnoty atributu</strong>:
      vyberte atribut přítomný v datech, zaškrtněte hodnoty (s počtem záznamů
      a hledáním; „jen tato" jedním klikem) a zobrazí se jen odpovídající
      prvky; čip filtru ho křížkem zruší, lupa přiblíží na vybrané prvky.
      Při jakémkoli aktivním filtru má tlačítko <em>Přehled prvků</em>
      vpravo dole odznak s ikonou filtru (i se zavřeným panelem).${when(ZXML_ON, ` U ŽXML je
      nahoře předvolba <em>Stavba (PS/SO)</em> — číslo stavebního objektu nebo
      provozního souboru <code>CisStaOb</code> s názvem z <code>NazStaOb</code>.`)}
      Filtr obsahové části, úrovní i atributu platí pro tabulku i pro 2D a 3D mapu
      (kombinuje se s viditelností vrstev a filtrem Změny) a resetuje
      se při načtení nového souboru.
      Klik na záznam zoomuje
      mapu (2D i 3D) a rozbalí tabulku všech atributů včetně
      <em>nadmořské výšky</em> (Z ze geometrie — u bodu jedna hodnota,
      u linií a ploch rozsah min–max). U <strong>číselníkových atributů</strong>
      se vedle číselného kódu zobrazí i <strong>český popisek</strong> z číselníku
      DTM (např. <code>2 — dálnice II. třídy</code>); u <strong>ano/ne atributů</strong>
      (např. <code>KritickaTI</code>, <code>NeuplnaData</code>) se kód
      <code>0</code>/<code>1</code> přeloží na <code>ne</code>/<code>ano</code>.
      Funguje to i opačně:
      klik na prvek v mapě (2D i 3D; nad klikatelným prvkem se kurzor změní
      na ruku) se synchronně promítne do panelu — rozbalí
      jeho skupinu, posune řádek nahoru seznamu (pod hlavičku kategorie)
      a označí ho jako vybraný.
      <strong>Je-li panel „Přehled prvků" zavřený, klik na prvek v mapě ho
      automaticky otevře</strong> a prvek rovnou vybere (klik do prázdné plochy
      nedělá nic). <strong>Leží-li v místě kliku víc prvků přes sebe</strong>,
      otevře se karta „Prvky v tomto místě" se seznamem (značka, typ, ID,
      popis) — najetí na řádek prvek zvýrazní v mapě, klik ho vybere; Esc
      nebo klik mimo kartu ji zavře. Všechny prvky pod kurzorem průběžně
      vypisuje <strong>stavový řádek u spodního okraje mapy</strong>
      („Pod kurzorem (3): …"; jen s myší, na dotykových zařízeních skrytý).
      ZapisObjektu se
      v changeset souborech rozlišuje barevným badge
      (<strong>I</strong> zelená / <strong>U</strong> žlutá /
      <strong>D</strong> červená). Prvky bez přiděleného DTM ID (nové
      záznamy s prázdným <code>&lt;ID/&gt;</code>, které se teprve budou
      vkládat) a prvky s ID, které se v souboru opakuje, dostanou
      <strong>interní UUID</strong> jen pro potřeby aplikace (do dat ani
      exportu se nezapisuje; v seznamu se ukazuje „bez ID") — klikání, zoom
      i detail atributů pro ně fungují stejně jako pro prvky s ID. Posun
      seznamu na vybraný řádek trvá nejvýš 0,3&nbsp;s.
    </li>
    <li>
      <strong>Protokol chyb</strong> (JVF 1.5.0.1) — nahrání souboru
      s protokolem chyb (<code>ServisJVFDTM</code>) se místo mapy zobrazí
      jako <em>report</em>: přehled kontrol a chyb odděleně pro část
      DTI a ZPS (kód kontroly, popis chyby, ID objektu).
    </li>
  </ul>

  <h3>Co topologická validace kontroluje</h3>
  <ul>
    <li>
      <strong>Geometrická validita</strong> — uzavřenost ringů polygonů,
      minimální počet bodů, absence self-intersection, validní souřadnice (bez
      NaN/Infinity), dodržení rozsahů S-JTSK pro XY i Z a přesnost souřadnic
      na centimetry.
    </li>
    <li>
      <strong>Konzistence geometrie</strong> — XY souřadnice Polygonu a
      MultiCurve u ploch musí souhlasit (počet bodů i hodnoty).
    </li>
    <li>
      <strong>Duplicity a blízkost</strong> — duplicitní body a linie,
      nulové nebo příliš krátké segmenty, body blíže než 0,05 m
      (s rozlišením podle úrovně umístění objektu).
    </li>
    <li>
      <strong>Meziobjektová topologie</strong> — definiční bod musí ležet
      uvnitř své plochy (65 párů DefBod ↔ Plocha pro JVF 1.4.3, 66 pro
      JVF 1.5.x — navíc rozestavěná plocha), osa pozemní komunikace
      musí ležet uvnitř odpovídajícího obvodu, detekce volných konců linií
      stejného typu.
    </li>
    <li>
      <strong>DEL oblasti</strong> — upozornění, pokud definiční bod ZPS
      plochy leží v oblasti kompletní ZPS označené ke zmenšení (páry
      definiční bod ↔ plocha podle verze souboru).
    </li>
  </ul>

  <h3>Režimy validace</h3>
  <p>
    Pro soubory změnových vět (<code>typZapisu = změnové věty</code>) se
    meziobjektová topologie přeskakuje — sousední plochy, obvody a linie
    mohou existovat v referenční databázi IS DMVS, kterou JVF soubor
    nevidí, a jejich kontrola by vedla k false positive nálezům.
  </p>

  <h3>Verze JVF DTM</h3>
  <p>
    Aplikace podporuje verze <strong>${VERSIONS_DISPLAY}</strong> souběžně.
    Verze se <strong>detekuje automaticky</strong> podle obsahu souboru
    (element <code>VerzeJVFDTM</code>, případně strukturně) — není potřeba
    ji ručně nastavovat. Konkrétní verzi každého načteného souboru ukáže
    tooltip názvu projektu v panelu „Projekty", takže
    při více projektech může mít každý jinou verzi. Nepodporovaná verze se
    nenačte a zobrazí se upozornění.
  </p>
  <p>
    <strong>JVF DTM 1.5.0.2</strong> je opravná verze 1.5.0.1 (ČÚZK, 9. 9. 2026)
    a od <strong>18. 11. 2026</strong> produkční verze IS DMVS (verze 1.5.0.1
    do produkce nasazena nebyla, soubory v ní se dál načtou). Oproti 1.5.0.1
    upravuje hlavně povinnost a <code>nillable</code> některých atributů
    a přidává atribut <code>IDRDTI</code> objektu O6.
  </p>
  <p>
    <strong>Novinky 1.5.0.1:</strong> nová obsahová část
    <strong>PSPI</strong> (plánované stavební práce infrastruktury) —
    zobrazuje se v mapě i jako samostatná sekce v legendě; nový typ datové
    sady <em>Výdej PSPI</em>; operace záznamu jsou nově v názvu elementu
    (<code>ZaznamObjektuIns/Upd/Del</code>, referenční a přeshraniční věty);
    zrušeno rozlišení KI a objekt „průběh technologické konstrukce".
  </p>
${when(UDM, `
  <p>
    <strong>UDM — Univerzální datový model ČKZ (${UDM_DISPLAY}):</strong>
    otevřený datový model České komory zeměměřičů, nadmnožina JVF DTM pro
    data nad rámec DTM (stromy, mobiliář, svislé a vodorovné dopravní
    značení, popisy, vrstevnice, pasportní atributy, přílohy). S UDM se
    pracuje v <strong>režimu UDM</strong> (přepínač <em>JVF / UDM</em>
    v hlavičce, viz Režimy aplikace). Soubor UDM se pozná podle elementu
    <code>VerzeJVFUDM</code>.
    Objekty nad rámec DTM (kód <code>94…</code>) tvoří obsahové části
    <strong>ZPSUDM</strong>, <strong>DIUDM</strong>, <strong>TIUDM</strong>
    a <strong>OST</strong>; v legendě i v panelu prvků mají české
    názvy a popisky číselníků <code>ckz_*</code> (např. stav stromu,
    materiál). Tooltip názvu projektu ukáže verzi UDM i podkladového JVF.
    <strong>Všechny objekty souboru UDM</strong> (i objekty DTM) se kreslí
    <strong>symbologií UDM</strong> místo katalogu ČÚZK — barva, tloušťka
    čáry a SVG symboly bodů z knihovny ČKZ, včetně vzhledu podle hodnot
    číselníků (např. druh stromu, typ dopravního zařízení). Barvy UDM jsou
    navržené pro tmavé pozadí, na světlém podkladu je bílá kreslena černě
    a světlé odstíny ztmavené. <strong>Vzory linií</strong> (čárkování)
    jsou změřené z vektorového vzorníku ČKZ ve skutečné velikosti při 1:500;
    značky vložené do čar (ploty, sítě TI, alej) se nekreslí. Texty (popisy,
    názvy) se v mapě jako text nevykreslují.
    Meziobjektová topologie se pro UDM nespouští — UDM nepracuje s plošnou
    mapou ani s vazbou definiční bod ↔ plocha. Ukázkové soubory UDM jsou
    v režimu UDM v nabídce vedle tlačítka „Nahrát soubor".
  </p>
`)}
${when(ZXML_ON, `
  <p>
    <strong>ŽXML — železniční data Správy železnic (${ZXML_DISPLAY}):</strong>
    výměnný formát Digitální technické mapy železnice (DTMŽ). Od 1. 7. 2024
    přijímá Správa železnic geodetickou dokumentaci jen v ŽXML; verze
    <strong>1.4.2.1</strong> stojí na JVF DTM 1.4.3, verze
    <strong>1.5.1.6</strong> (platná od <strong>23. 11. 2026</strong>,
    datový model DTMŽ 1.5.0.2 V23) na JVF DTM 1.5.0.2. S ŽXML se pracuje
    v <strong>nástroji ŽXML Prohlížeč</strong>; soubor se pozná
    podle elementu <code>VerzeZXML</code>. Objekty Správy železnic (kód
    <code>999…</code>, např. balízy, návěstidla, výhybky, staničníky,
    přejezdová zařízení) tvoří obsahové části <strong>ZDT</strong>
    (železniční technická infrastruktura), <strong>ZDD</strong> (železniční
    dopravní infrastruktura), <strong>H3D</strong> (hrany 3D doplňující
    kresbu ZPS), <strong>ODSZ</strong> (ostatní data SŽ) a
    <strong>SKLEP</strong> (data ze starších dokumentací). Atributy SŽ
    (správce, zdroj dat, typy zařízení…) mají české popisky číselníků;
    staničení objektů (<code>StaniceniData</code>, verze 1.5.x) parser čte
    také. Objekty SŽ se kreslí <strong>oficiální symbologií SŽ</strong> —
    styly SLD z exportu datového modelu DTMŽ (portál ISTEM): barvy (ZDD
    žlutá, ZDT fialová a modrá…), čárkování a příčky čar, vektorové značky
    podle hodnot číselníků (i jejich kombinací, např. využití × typ
    zařízení EK) natočené podle atributu <code>Natoceni</code>. Linie mají
    i souběžné čáry s odsazením (MIB, ztužující kolejnice, brzda jen ze
    souběžných čar), spojky s osou na koncích (izolovaná kolejnice)
    a značky opakované podél linie (zábradlí, ploty) — ve 2D, 3D, legendě
    i v exportu do CAD. Objekty JVF se v ŽXML kreslí Katalogem DTM ČR (ISTEM
    pro ně používá tytéž značky ČÚZK); jen hodnoty z <strong>rozšíření
    číselníků SŽ</strong> (např. kabelová rezerva u zařízení elektrické sítě,
    typ koleje u osy koleje) se kreslí podle SLD — v čistém JVF se nepoužijí.
    Všechny znaky ukazuje vzorník <code>zxml_vzornik.xml</code> v nabídce
    ukázek. Meziobjektová topologie se pro ŽXML spouští jako pro podkladovou
    verzi JVF (objekty SŽ do párů nevstupují). Ukázky ŽXML jsou v ŽXML Prohlížeči
    v nabídce vedle tlačítka „Nahrát soubor" (testovací ukázková data
    s téměř 10 000 záznamy, oficiální ukázka SŽ, schematické nádraží
    v Řevnicích a vzorník znaků SŽ se smyšlenými daty).
  </p>

`)}
${when(DIALECTS, `
  <h3>Nástroje ${TOOLS_SLASH}</h3>
  <p>
    DTM Prohlížeč jsou ${TOOLS.length > 2 ? 'tři' : 'dva'} nástroje na jedné adrese, každý pro jiný datový
    model, s vlastním názvem a <strong>barevným schématem</strong> (ve světlém
    i tmavém motivu): ${TOOL_DESCRIPTIONS}. ${joinCs(DIALECT_TOOLS)} ${MANY ? 'mají' : 'má'} vlastní ukázkové soubory; <em>Legenda DTM</em>
    a <em>Export do CAD</em> jsou ve všech nástrojích (ve vzhledu datového modelu). Mezi nástroji
    se přepíná <strong>spouštěčem</strong> (ikona mřížky vlevo v hlavičce,
    na mobilu nahoře v panelu vrstev) — pod dlaždicemi je stručný popis
    nástroje a formátu (aktivního, nebo toho pod kurzorem); dlaždice jsou odkazy, takže nástroj
    jde otevřít i v nové záložce (prostřední klik, Ctrl+klik). Přepnutí
    v místě zavře načtené soubory (při načtených datech se aplikace nejdřív
    zeptá). Načtete-li soubor jiného modelu (např. ${DIALECT_FORMATS[0]} v JVF), aplikace
    nabídne přepnutí — bez něj se soubor nenačte. Adresu nástroje lze
    sdílet${when(UDM, `; starší odkazy <code>?mode=udm</code> se převedou na
    <code>/udm</code>`)}.
  </p>

`)}
  <h3>Měření používání</h3>
  <p>
    Abychom věděli, které funkce se používají, aplikace na produkční adrese
    anonymně měří <strong>použití funkcí a čas v aplikaci</strong> (služba
    PostHog, data v EU — Frankfurt): načtení souboru nebo ukázky (režim, verze
    JVF, velikost jen v hrubém pásmu, u vlastních souborů i extent dat), ${when(DIALECTS, `přepnutí režimu ${TOOLS_SLASH}, `)}
    kontrolu, Přehled prvků, klik na prvek v mapě (jen typ objektu, např.
    „budova"), měření, podkladové mapy, překryvy DTM / katastru,
    dotaz na parcelu, dobu ve 3D, zapnutí SVG symbolů a terénu ve 3D, motiv,
    export do CAD, klik na odkaz autora (LinkedIn) v patičce, zapnutí a vypnutí
    vrstvy (jen typ objektu), počet posunů mapy (bez polohy) a soubor, který se
    nepodařilo načíst nebo ho aplikace odmítla (jen režim, druh chyby, případně
    verze datového modelu).
    <strong>Nikdy</strong> se neodesílají názvy vašich souborů, ID prvků,
    atributy ani údaje o parcelách. Jediný údaj o poloze je
    <strong>extent vlastních načtených dat</strong> (ne ukázek) — ohraničující
    obdélník v S-JTSK; po volbě <em>Povolit</em> s přesností na metry, jinak
    <strong>zaokrouhlený na 1 km</strong> (žádné jednotlivé body ani geometrie).
    PostHog k návštěvě určuje přibližný <strong>kraj (nebo zemi) podle IP
    adresy</strong>; samotná IP adresa se neukládá. Měření nepoužívá cookies,
    nenahrává obrazovku ani kliknutí. Bez vašeho souhlasu nepoužívá ani úložiště
    prohlížeče — každé otevření stránky je nový anonymní návštěvník.
    <strong>Po volbě <em>Povolit</em></strong> (lišta při první návštěvě; druhá
    možnost je <em>Pouze anonymně</em>) si aplikace
    v úložišti prohlížeče pamatuje <strong>náhodné anonymní ID</strong> na
    12 měsíců, abychom poznali, kolik lidí se vrací; nespojuje se s žádnými
    osobními údaji a volbu můžete kdykoli změnit (Nastavení měření nahoře; odvolání ID
    smaže). Návštěvnost stránky měří i Vercel Web Analytics (bez cookies).
  </p>
  <p>
    <strong>Zpětná vazba</strong> (ve spouštěči nástrojů, zde nahoře a první
    2 minuty i tlačítkem vpravo dole nad mapou) — hodnocení hvězdičkami, slovní hodnocení, co vám
    chybí, kdo jste a k čemu prohlížečku používáte a volitelně kontaktní e-mail. Odesílá se do stejné služby (PostHog,
    EU) spolu s nástrojem a verzí aplikace; e-mail jen pokud ho vyplníte,
    a použije se jen k odpovědi. Po odeslání si prohlížeč zapamatuje jen datum
    odeslání, aby se tlačítko nad mapou už neukazovalo.
  </p>

  <h3>Omezení</h3>
  <p>
    Některé kontroly IS DMVS vyžadují přístup k referenční databázi ZPS
    (například detekce volných podrobných bodů nebo definičních bodů
    osiřelých mazáním plochy mimo changeset) a v této aplikaci je nelze
    provést — vidíme pouze obsah JVF souboru, nikoli okolní kontext.
  </p>

  <h3>Charakter projektu</h3>
  <p>
    Tato aplikace je <strong>rekreační (hobby) projekt</strong> — není
    oficiálním nástrojem ČÚZK ani součástí IS DMVS. Výsledky nelze brát
    závazně a <strong>nenahrazují oficiální přejímku</strong> v IS DMVS.
    Smyslem je poskytnout uživatelům rychlou <em>základní validaci</em>
    JVF souborů (vizuální kontrolu obsahu ve 2D / 3D a sadu topologických
    kontrol) ještě před odesláním dat do oficiálního systému, případně
    jako pomůcku při přípravě a kontrole dat. Pro autoritativní výstup
    vždy použijte oficiální nástroje ČÚZK a IS DMVS.
  </p>

  <h3>Pro vývojáře</h3>
  <p>
    Software je autorským dílem — <strong>všechna práva vyhrazena</strong>
    (© 2026 Vojtěch Dubrovský). Používání této webové aplikace pro vlastní
    potřebu je dovoleno; kopírování, úpravy, šíření a další užití kódu jen
    s písemným souhlasem autora. Aplikace se skládá z pěti balíčků:
  </p>
  <ul>
    <li>
      <strong>jvf-dtm-types</strong> — sdílené TypeScript typy doménového
      modelu DTM (objektové typy, geometrie, atributy). Bez runtime kódu,
      bez závislostí.
    </li>
    <li>
      <strong>jvf-parser</strong> — parser JVF XML do typovaných objektů.
      Postavený nad <code>fast-xml-parser</code>, podporuje JVF DTM 1.4.3,
      1.5.0.1 a 1.5.0.2${when(DIALECTS, ` a ${MANY ? 'dialekty' : 'dialekt'} ${PARSER_DIALECTS}`)} — verzní router${when(DIALECTS, ' s registrem dialektů')}
      a auto-detekcí — a samostatný parser protokolu chyb.
    </li>
    <li>
      <strong>jvf-topology</strong> — topologická a geometrická validace.
      Tři vrstvy kontrol (validita geometrie, konzistence Polygon ↔
      MultiCurve, meziobjektová topologie) plus IS DMVS kontroly
      (rozsahy S-JTSK, duplicity, blízkost). Závisí pouze na typech.
    </li>
    <li>
      <strong>jvf-cad</strong> — export ${joinCs(['JVF DTM', ...DIALECT_FORMATS])} do AutoCAD DXF
      (R2013 i R2000) ve vzhledu datového modelu, bez externích závislostí.
    </li>
    <li>
      <strong>jvf-viewer</strong> — tato webová aplikace. Vite + OpenLayers
      (2D) + Three.js (3D), bez backendu.
    </li>
  </ul>
  <p>
    Návrhy i obecná zpětná vazba jsou vítány — kontakt najdete v patičce
    levého panelu. Zájem o licenci nebo spolupráci řešte s autorem.
  </p>

  <h3>Autor</h3>
  <p>
    Aplikaci vyvíjí <strong>Vojtěch Dubrovský</strong>. Pro zpětnou vazbu,
    dotazy nebo nahlášení chyby mě můžete kontaktovat na LinkedInu
    (odkaz najdete v patičce levého panelu).
  </p>

  <h3>Historie verzí</h3>
  ${buildChangelogHtml()}
`;

/** Zrušení zachycení fokusu otevřeného dialogu (`null` = zavřený). */
let releaseFocus: (() => void) | null = null;

/** Otevře dialog O aplikaci (odkaz „O aplikaci a historie verzí" ve spouštěči nástrojů). */
export function openInfoModal(): void {
  const modal = document.getElementById('info-modal');
  if (!modal || releaseFocus) return;
  modal.style.display = 'flex';
  const dialog = modal.querySelector<HTMLElement>('[role="dialog"]') ?? modal;
  // Escape = zavření (jen tento dialog, ne panely pod ním).
  releaseFocus = openModalFocus(dialog, { onEscape: closeInfoModal });
}

/** Zavře dialog O aplikaci a vrátí fokus tam, odkud byl otevřen. */
export function closeInfoModal(): void {
  const modal = document.getElementById('info-modal');
  if (modal) modal.style.display = 'none';
  releaseFocus?.();
  releaseFocus = null;
}

export function setupInfoModal(): void {
  const modal = document.getElementById('info-modal');
  const closeBtn = document.getElementById('info-modal-close');
  const body = document.getElementById('info-modal-body');

  if (!modal || !closeBtn || !body) {
    console.warn('[infoModal] chybí některý DOM prvek');
    return;
  }

  body.innerHTML = INFO_CONTENT_HTML;

  closeBtn.addEventListener('click', closeInfoModal);

  // Klik mimo dialog = zavření.
  modal.addEventListener('click', (e) => {
    if (e.target === modal) closeInfoModal();
  });
}
