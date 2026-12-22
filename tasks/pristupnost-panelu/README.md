# Zadání: Přístupnost panelů — ovládání klávesnicí a fokus v modálních oknech

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Revize architektury (2026-12-22) zjistila, že hlavní seznamy aplikace nejdou
ovládat klávesnicí: řádky a hlavičky skupin v Přehledu prvků, položky
v panelu vrstev a nálezy v panelu kontroly jsou prvky `div` s obsluhou
kliknutí, bez možnosti na ně přejít tabulátorem a bez reakce na Enter nebo
mezerník. Modální okna (O aplikaci, Legenda, potvrzovací dialog, protokol
chyb, zpětná vazba) nezachytávají fokus a po zavření ho nevracejí tam, odkud
bylo okno otevřeno.

Cíl: kdo neovládá myš (nebo používá čtečku obrazovky), dokáže projít
vrstvy, prvky i nálezy, rozbalit skupinu, vybrat prvek a zavřít okno, a
vždy vidí, kde je fokus.

## Ověřený předpoklad (load-bearing)

Odkazy jsou do `jvf_viewer/` ve stavu `develop` `f6a3c5b`.

**Přehled prvků (`src/ui/featuresPanel.ts`)**
- Hlavička skupiny je `div` s obsluhou kliknutí (`:534`, `:582`), bez
  `tabindex`, role a obsluhy kláves. Stav rozbalení ukazuje jen znak
  šipky (`:542-544`), `aria-expanded` chybí.
- Uvnitř hlavičky **je skutečné tlačítko** — oko pro skrytí kategorie
  (`:562-578`, `type="button"`, `aria-pressed`, `aria-label`). Hlavička
  proto nemůže být sama tlačítkem ani mít `role="button"` (vnořený
  ovládací prvek).
- Řádek záznamu je `div` (`:600`), kliknutí jen u záznamů s geometrií
  (`:627-629`); bez `tabindex` a kláves. Vybraný řádek má jen třídu
  `active` (`:601`).
- Řádek obsahuje ID a popis záznamu (`:617-624`), které si uživatelé kopírují
  výběrem textu — v prvku `<button>` výběr textu nejde.
- **Seznam se při každém překreslení celý smaže a postaví znovu**
  (`:488`, `list.innerHTML = ''`); překreslení spouští rozbalení skupiny,
  hledání, změna filtru i změna viditelnosti vrstev (`:871-888`). Fokus
  uvnitř seznamu se tím ztratí — po překreslení je nutné ho vrátit podle
  klíče skupiny / záznamu (`groupKey` `:82`, `recordKey` `:73`).
- Escape panel zavírá (`:852-854`).
- Úchyt pro změnu šířky panelu reaguje jen na myš (`:900-915`,
  `index.html:393`).

**Panel vrstev (`src/ui/layerPanel.ts`)**
- Položka vrstvy je `div` s obsluhou kliknutí (`:138`, `:181-184`), bez
  `tabindex` a kláves. `syncLayerPanel` jí nastavuje `aria-pressed`
  (`:33`), ale prvek nemá roli, takže atribut nic neříká.
- Položka nemá vnořené ovládací prvky → může být skutečné `<button>`.

**Panel kontroly (`src/ui/errorPanel.ts`)**
- Stejný vzor: hlavička skupiny `div` s kliknutím (`:148`, `:170`), řádek
  nálezu `div` s kliknutím (`:176`, `:199`).

**Panel projektů (`src/ui/projectsPanel.ts`)**
- Hlavička a řádek s obsluhou kliknutí (`:84`, `:107`); tlačítka zoomu, oka
  a odebrání jsou skutečná tlačítka (`:135`, `:145`, `:157`).

**Modální okna**
- `info-modal`, `legend-modal`, `confirm-modal` jsou v `index.html:415-449`
  s `role="dialog" aria-modal="true" aria-labelledby`; otevírají se
  přepnutím `style.display` (`src/ui/infoModal.ts:665`, `legendModal.ts:357`,
  `confirmModal.ts:89`) a zavírají křížkem, klikem mimo a klávesou Escape
  (`infoModal.ts:681-694`, `legendModal.ts:376-388`, `confirmModal.ts:34-50`).
  **Žádné z nich při otevření nepřesouvá fokus do okna, nezachytává
  tabulátor a po zavření fokus nevrací.**
- `errorProtocolModal.ts` vytváří okno v kódu (`:20-26`, `aria-modal`),
  Escape `:52-54`; fokus neřeší.
- `feedbackModal.ts` při otevření fokus nastaví (`:179`, první hvězdička)
  a hvězdičky mají pohyblivý `tabindex` s šipkami (`:83-85`, `:101`); fokus
  ale nezachytává a po zavření nevrací.
- Křížky oken mají jen `title="Zavřít"` (`index.html:419`, `:432`, `:444`).

**Co už fokus řeší (vzory k převzetí)**
- Spouštěč nástrojů: při otevření fokus na dlaždici, při zavření zpět na
  tlačítko, které ho otevřelo (`src/ui/appModeSwitch.ts:167-179`).
- Karta „Prvky v tomto místě": řádky jsou tlačítka, šipky nahoru / dolů
  přesouvají fokus (`src/ui/pickCard.ts:81-90`), Escape zavře jen kartu
  (`:73-78`).
- Karty nad mapou vracejí fokus na tlačítko (`src/ui/mapCard.ts:23`).

**Viditelný fokus (styly)**
- Vzor už existuje: `outline: 2px solid var(--md-sys-color-primary)`
  nebo `3px solid var(--md-sys-color-secondary)` u `:focus-visible`
  (`src/app-m3.css:64`, `:637`, `:1303`, `:1654`; `src/m3.css:222-228`).
- Pro `.feature-row`, `.feature-group-header`, `.layer-item`, `.error-row`
  a `.error-group-header` žádný styl fokusu není (`app-m3.css:540-547`,
  `:887-907`).

**Testy**
- E2E používají klávesnici jen pro Escape, Backspace a šipky ve zpětné vazbě
  (`e2e/smoke.spec.ts:132`, `:1429`, `e2e/measurement.spec.ts:149-151`);
  ovládání seznamů klávesnicí pokryté není.

**Upřesnění k revizi:** revize uváděla, že zachycení fokusu mají spouštěč
nástrojů a karta výběru. Ve skutečnosti ani jeden tabulátor nezachytává —
spouštěč jen nastaví a vrátí fokus, karta řeší šipky. Zachycení fokusu
v aplikaci dnes není nikde.

## Architektonické rozhodnutí

- **R1 — Hlavička skupiny: samostatné tlačítko pro rozbalení.** Obsah
  hlavičky (šipka, náhled symbolu, název, počet) se zabalí do
  `<button type="button" class="feature-group-toggle" aria-expanded="…">`;
  oko zůstane sourozencem v téže hlavičce. Kliknutí kamkoli do hlavičky
  mimo oko dál rozbaluje (obsluha na tlačítku roztaženém přes volnou šířku).
  Stejně v panelu kontroly (hlavička bez vnořených prvků může být celá
  tlačítkem).
- **R2 — Řádek záznamu a řádek nálezu: `role="button"` + `tabindex`, ne
  `<button>`.** Důvod: v řádku se kopíruje ID výběrem textu. Enter
  a mezerník udělají totéž co kliknutí. Vybraný řádek má
  `aria-current="true"`; řádek s rozbalenými atributy `aria-expanded`.
  Řádky bez geometrie (`no-target`) zůstanou mimo pořadí fokusu
  a dostanou `aria-disabled="true"`.
- **R3 — Položka vrstvy: skutečné `<button aria-pressed>`.** Nemá vnořené
  prvky a text se z ní nekopíruje. `syncLayerPanel` už `aria-pressed`
  nastavuje. Styl tlačítka vynulovat tak, aby položka vypadala stejně.
- **R4 — Jedna zastávka tabulátoru na seznam, uvnitř šipky.** Seznam
  v Přehledu prvků může mít tisíce řádků — tabulátor přes každý je
  nepoužitelný. Proto pohyblivý `tabindex` (jeden prvek `0`, ostatní `-1`):
  šipka dolů / nahoru = další / předchozí viditelná položka (hlavičky
  i řádky), Home / End = první / poslední, šipka vpravo na hlavičce rozbalí,
  vlevo sbalí (na řádku skočí na hlavičku jeho skupiny). Tabulátor seznam
  opustí. Totéž v panelu vrstev a v panelu kontroly. Společná funkce
  `src/ui/rovingFocus.ts`.
- **R5 — Fokus přežije překreslení seznamu.** Před `renderRowsContent`
  zapamatovat klíč položky s fokusem (klíč skupiny nebo záznamu a zda šlo
  o oko), po překreslení fokus vrátit na prvek se stejným klíčem; když
  zmizel (filtr), na nejbližší předchozí položku. Bez tohoto kroku R1–R4
  nefungují — první stisk Enter na hlavičce by fokus zahodil.
- **R6 — Jednotný pomocník pro modální okna** `src/ui/modalFocus.ts`:
  `openModalFocus(dialogEl, { initialFocus? }) → release()`. Při otevření
  si zapamatuje `document.activeElement`, přesune fokus na `initialFocus`
  nebo první ovladatelný prvek v okně (jinak na samotné okno s
  `tabindex="-1"`), tabulátor a Shift+tabulátor nechá kroužit uvnitř okna;
  `release()` zachytávání zruší a fokus vrátí. Použít ve všech pěti oknech
  (O aplikaci, Legenda, potvrzení, protokol chyb, zpětná vazba). Stávající
  zavírání klávesou Escape zůstává v jednotlivých oknech.
- **R7 — Viditelný fokus stejným vzorem.** Pro všechny nově ovladatelné
  prvky `:focus-visible { outline: 2px solid var(--md-sys-color-primary);
  outline-offset: -2px; }` (uvnitř rolovacího seznamu dovnitř, aby se obrys
  neořízl). Fungovat musí ve světlém i tmavém motivu a ve všech třech
  barevných schématech nástrojů.
- **R8 — Vzhled a chování myší se nemění.** Kliknutí, najetí, přišpendlené
  hlavičky kategorií i šířky sloupců zůstávají. Kontrola pohledem ve světlém
  i tmavém motivu je součást akceptace.
- **R9 — Volitelně: šířka panelu z klávesnice.** Úchyt dostane
  `role="separator" aria-orientation="vertical" tabindex="0"` a šipky
  vlevo / vpravo mění šířku po 24 px ve stejných mezích jako myš
  (`featuresPanel.ts:907`). Lze přeskočit.
- **R10 — Návaznost na jiná zadání.** Je-li hotové
  `rozdeleni-velkych-modulu` (#26), seznam je v `ui/featureList.ts` — platí
  nové cesty. Pokud zadání o výkonu (#25, úkol T7) zavedlo virtualizaci
  seznamu, pohyb šipkami musí pracovat s klíči položek, ne s prvky stránky
  (položka mimo vykreslené okno se nejdřív vykreslí, pak dostane fokus).
- **Mimo rozsah:** úplný audit WCAG (kontrast barev, popisy mapy a 3D
  scény), ovládání samotné mapy a 3D scény z klávesnice, nemodální karty
  nad mapou (`index.html:219-273` — už fokus vracejí), označení pozadí jako
  `inert` při otevřeném okně.

## Implementace

### A. Společné pomocníky
- `src/ui/rovingFocus.ts` — `attachRovingFocus(container, { itemSelector,
  onExpand?, onCollapse? })`: obsluha `keydown` na kontejneru (šipky, Home,
  End), přepínání `tabindex`, funkce `focusKey(key)` pro R5. Položky se
  identifikují atributem `data-focus-key`.
- `src/ui/modalFocus.ts` — podle R6. Seznam ovladatelných prvků:
  `a[href], button:not([disabled]), input:not([disabled]), select, textarea,
  [tabindex]:not([tabindex="-1"])`, jen viditelné.

### B. Přehled prvků (`ui/featuresPanel.ts`)
- `renderRowsContent` (`:487-650`): hlavička podle R1 (`:534-582`), řádek
  podle R2 (`:600-629`), `data-focus-key` = `groupKey` / `recordKey`.
- `renderRows` (`:481-485`): uložit a vrátit fokus (R5) vedle stávajícího
  uložení pozice rolování.
- `initFeaturesPanel` (`:841`): `attachRovingFocus` na `#features-list`;
  obsluha Enter / mezerník pro řádky (R2).
- `selectFeatureInPanel` (`:751`): po výběru z mapy fokus **nepřesouvat**
  (uživatel pracuje v mapě), jen nastavit `aria-current` a pohyblivý
  `tabindex` na vybraný řádek.

### C. Panel vrstev, panel kontroly, panel projektů
- `ui/layerPanel.ts:138-184`: položka jako `<button>` (R3), pohyb šipkami
  (R4) na `#jvf-layers-list`; hledání vrstev (`index.html:173`) zůstává
  samostatnou zastávkou tabulátoru.
- `ui/errorPanel.ts:148-199`: hlavička jako tlačítko s `aria-expanded`,
  řádek podle R2, pohyb šipkami na `#error-list`.
- `ui/projectsPanel.ts:84`, `:107`: ověřit, co hlavička a řádek dělají;
  pokud jsou jedinou cestou k akci, zpřístupnit stejným vzorem.

### D. Modální okna
- `infoModal.ts` (`openInfoModal` `:663`, `close` `:680`), `legendModal.ts`
  (`:357`, `:376`), `confirmModal.ts` (`:89`, `:34`, `:84`),
  `errorProtocolModal.ts` (`:137`, `:59`), `feedbackModal.ts` (`:177`,
  `:142`): při otevření `openModalFocus`, při zavření `release()`.
  U potvrzovacího dialogu počáteční fokus na hlavní tlačítko; u Legendy
  na pole hledání; u zpětné vazby ponechat první hvězdičku.
- Křížky oken: doplnit `aria-label="Zavřít"` (`index.html:419`, `:432`,
  `:444`) a u oken vytvářených v kódu.

### E. Styly (`src/app-m3.css`)
- `:focus-visible` pro `.feature-group-toggle`, `.feature-row`,
  `.layer-item`, `.error-group-header`, `.error-row`, úchyt šířky (R7).
- Vynulování vzhledu tlačítka pro `.layer-item` a `.feature-group-toggle`
  (`font: inherit; color: inherit; background: none; border: 0;
  text-align: left; width: 100%`), aby se vzhled nezměnil (R8).

### F. Testy a dokumentace
- Nový `e2e/keyboard.spec.ts` (scénáře v sekci Verifikace).
- `src/ui/infoModal.ts` (`INFO_CONTENT_HTML`): krátký odstavec o ovládání
  klávesnicí (šipky v seznamech, Enter, Escape).
- `CHANGELOG.md` `[Unreleased]` → `Přidáno`.

## Verifikace (end-to-end)

1. `npm run typecheck && npm run lint && npm test` (kořen) — zelené.
2. `cd jvf_viewer && npx playwright test` — celá sada zelená, včetně nového
   `e2e/keyboard.spec.ts`, který ověřuje **jen klávesnicí** (bez kliknutí
   myší po načtení ukázky):
   - Přehled prvků: tabulátor dojde do seznamu; šipka dolů přesune fokus;
     Enter na hlavičce skupinu rozbalí (`aria-expanded="true"`) a fokus na
     hlavičce zůstane; šipka dolů na první řádek; Enter prvek vybere (řádek
     má `aria-current="true"`, mapa ho zvýrazní); šipka vlevo skočí na
     hlavičku; Escape panel zavře.
   - Panel vrstev: fokus na položku, mezerník vrstvu skryje
     (`aria-pressed="false"`, vrstva v mapě není vidět), druhý ji vrátí.
   - Panel kontroly: Enter na hlavičce nálezu rozbalí, Enter na řádku
     přiblíží na prvek.
   - Okna: otevřít O aplikaci klávesnicí, fokus je uvnitř okna; po deseti
     stiscích tabulátoru je `document.activeElement` stále uvnitř okna;
     Escape okno zavře a fokus je zpět na tlačítku, které ho otevřelo.
     Totéž pro Legendu a potvrzovací dialog (například přidání druhého
     souboru).
3. Ručně v prohlížeči, světlý i tmavý motiv, nástroje JVF a ŽXML: obrys
   fokusu je vidět na každé položce; vzhled seznamů při ovládání myší je
   stejný jako před změnou (porovnat se snímkem obrazovky před úkolem).
4. Ručně: v Přehledu prvků lze myší označit a zkopírovat ID záznamu (R2).
5. Ručně se čtečkou obrazovky (VoiceOver): hlavička skupiny se ohlásí jako
   tlačítko se stavem sbaleno / rozbaleno, položka vrstvy jako přepínací
   tlačítko.
