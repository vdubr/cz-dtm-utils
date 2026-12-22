# Zadání: Provozní drobnosti (mezipaměť, proxy terénu, tsconfig, ukázky, skripty)

> Trvalá specifikace. Úkoly k odbavení jsou v [`TASKS.md`](./TASKS.md).
> Odbavuje skill `/make-tasks`. Resume dokončených úkolů → `../finished/`.

## Kontext

Sběrné zadání menších nálezů z revize architektury (2026-12-22), které se
nevešly do větších zadání (`ci-pred-nasazenim`, `dist-mimo-git`). Žádný není
naléhavý, ale každý buď zpomaluje uživatele (opakované stahování 3 MB skriptu),
nebo mate vývojáře (mrtvý skript, soubory bez typové kontroly, dvojí kopie
ukázek). Úkoly jsou na sobě nezávislé a jdou commitovat po jednom.

**Výsledek:**
- prohlížeč si pojmenované soubory aplikace pamatuje a nestahuje je znovu,
- proxy terénu neslouží cizím webům,
- všechen TypeScript v repu prochází typovou kontrolou a knihovny mají jedno
  společné nastavení,
- ukázkové soubory existují v repu jednou,
- generátory v Pythonu mají zapsané závislosti a mrtvé skripty jsou pryč.

## Ověřený předpoklad (load-bearing)

Ověřeno čtením kódu na `develop` (`f6a3c5b`) a dotazem na produkci 2026-12-22.

### 1. Hlavičky mezipaměti
- `vercel.json` nemá sekci `headers` (klíče souboru: `buildCommand`,
  `outputDirectory`, `installCommand`, `redirects` od `:5`, `rewrites` od `:129`).
- Produkce vrací pro všechno výchozí hodnotu Vercelu
  `cache-control: public, max-age=0, must-revalidate`:
  `https://superjvf.cz/assets/main-BXliCC8f.js` (2 969 359 B, v brotli
  526 045 B), `https://superjvf.cz/symboly/…svg`,
  `https://superjvf.cz/fixtures/ukazka_ZPS.xml`.
- Soubory v `/assets/` mají v názvu otisk obsahu (Vite), takže se pod stejným
  názvem nikdy nezmění. Soubory v `jvf_viewer/public/` (`symboly/`,
  `fixtures/`, `podklady/`) otisk v názvu **nemají**.

### 2. Proxy terénu `api/dmr5g.ts`
- Endpoint je v **kořeni repa** (`api/dmr5g.ts`, ne v `jvf_viewer/`), běží
  jako edge funkce (`:13`) a ke každé odpovědi přidává
  `Access-Control-Allow-Origin: *` (`:23`, `:36`, `:58`, `:66`, `:72`).
- Volá ho jen viewer, a to **relativní adresou** na stejném původu:
  `jvf_viewer/src/viewer3d/terrain.ts:130`
  (`/api/dmr5g?bbox=…&size=…`). Při `vite dev` požadavek obsluhuje proxy
  ve `jvf_viewer/vite.config.ts:103-120`, edge funkce se nepoužije.
- Komentář v hlavičce souboru (`:4-5`) zdůvodňuje CORS tím, že prohlížeč
  nemůže volat `ags.cuzk.cz` přímo — to řeší samotná proxy; hlavička `*`
  navíc jen dovoluje cizím webům číst odpověď z prohlížeče.
- Vstupy jsou ověřené (`:27-38`: čtyři čísla bbox, velikost 1–2048 px),
  odpověď se ukládá do mezipaměti (`:65`).

### 3. Dočasné přesměrování náhledu `feat/dtmz`
- `vercel.json:6-27` — dvě pravidla podle hostu
  `cz-dtm-utils-git-feat-dtmz-vdubrs-projects.vercel.app`: `/zxml` a `/jzm`
  → `https://superjvf.cz/zxml`, vše ostatní → `https://superjvf.cz/:path`
  (`permanent: false`). Vzniklo 2026-12-09, protože kolega rozeslal adresu
  náhledu větve. Větev `feat/dtmz` je ukončená, ale vzdálená větev se nemaže,
  dokud odkazy mají fungovat.

### 4. Stavové kódy přesměrování
- Pravidla podle hostu a `/about.html` používají `permanent: true` (308):
  `vercel.json:37`, `:48`, `:53`.
- Staré cesty (`/jvf_viewer…`, `/jzm`) používají `statusCode: 301`:
  `:65`, `:77`, `:89`, `:101`, `:106`, `:111`, `:116`, `:121`, `:126`.
- `CLAUDE.md` (sekce Nasazení) mluví o trvalém přesměrování (308) hostů
  a „trvale přesměrují" u starých cest — kód není předepsaný.

### 5. tsconfig a typová kontrola
- Čtyři knihovny mají **bajtově stejný** `tsconfig.json`
  (`jvf_dtm_types/`, `jvf_parser/`, `jvf_topology/`, `jvf_cad/`): `strict`,
  `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
  `noImplicitReturns`, `noFallthroughCasesInSwitch`, `noImplicitOverride`,
  `target`/`module` `ESNext`, `moduleResolution: bundler`. V kořeni žádný
  `tsconfig*.json` není.
- `jvf_viewer/tsconfig.json` je jiný: `target: ES2022`, `strict`,
  `noUnusedLocals`, `noUnusedParameters`, **bez**
  `noUncheckedIndexedAccess` a `exactOptionalPropertyTypes`;
  `include: ["src/**/*"]`.
- Mimo typovou kontrolu jsou: `jvf_viewer/vite.config.ts`,
  `jvf_viewer/aboutPage.ts` (generuje `/about` při buildu),
  `jvf_viewer/playwright.config.ts`, `jvf_viewer/e2e/*.ts` (4 soubory),
  `api/dmr5g.ts` (žádný `tsconfig`), `scripts/viewer/build-app-themes.ts`
  a `jvf_parser/scripts/*.ts`. `npm run typecheck` (`package.json:19`) volá
  jen `tsc --noEmit` v pěti balíčcích. Lint (`eslint .`, `package.json:26`)
  tyto soubory prochází, ale bez typových informací.
- `@types/node` je v `node_modules/@types/node` nainstalovaný jen nepřímo —
  v žádném `package.json` není uvedený.

### 6. Zdvojené ukázkové soubory
- 11 souborů je v repu dvakrát, bajtově shodně
  (`jvf_viewer/public/fixtures/` = `jvf_parser/samples/<verze>/`):
  `ukazka_ZPS.xml` (1,9 MB), `ukazka_DI.xml`, `ukazka_KI.xml`,
  `ukazka_OPL.xml` (1.4.3); `UDM_ukazka-1.xml` (0,9 MB), `udm_minimal.xml`,
  `udm_pontonovy_most.xml` (udm-2.1.1); `zxml_minimal.xml`,
  `zxml_nadrazi.xml`, `zxml_vzornik.xml` (1,0 MB) (zxml-1.5.1.6);
  `zxml-prvky-sz.xml` (zxml-1.4.2.1). Dohromady asi 5 MB navíc.
- Jen ve `public/fixtures/` jsou `test_*.xml` (8 souborů pro e2e)
  a `zxml_ukazkova_data.xml` (15 MB).
- Kdo odkud čte: testy parseru ze `samples/` (např.
  `jvf_parser/tests/zxml/zxml.test.ts:20`); generátor ukázek ŽXML zapisuje
  do `jvf_parser/samples/zxml-1.5.1.6` (`scripts/zxml/samplegen.py:26`);
  viewer stahuje z `/fixtures/<name>` (`jvf_viewer/src/ui/fileUpload.ts:291`);
  e2e čte `public/fixtures/` (`jvf_viewer/e2e/helpers.ts:7-10`); test CAD
  čte `jvf_viewer/public/fixtures/test_katalog_vzhled.xml`
  (`jvf_cad/tests/export.test.ts:142`).

### 7. Python generátory
- V repu není `requirements.txt` ani `pyproject.toml`.
- Balíčky mimo standardní knihovnu: `ezdxf`
  (`scripts/cad/build-dxf-templates.py:23`), `pymupdf`
  (`scripts/udm/extract-line-patterns.py:33`), `svgelements`
  (`scripts/zxml/build-zxml-styles.py:48`). Ostatní skripty
  (`scripts/cad/build-cad-symbols.py`, `scripts/udm/build-udm-styles.py`,
  `build-udm-cad-symbols.py`, `scripts/zxml/extract-sld.py`,
  `ldm-attributes.py`, `samplegen.py`, `scripts/viewer/build-line-symbols.py`,
  `scripts/check-upstream-versions.py`) si vystačí se standardní knihovnou —
  ověřit při psaní `requirements.txt` znovu.
- `scripts/zxml/extract-sld.py:5,26` čte `istem_export_LDM_<verze>.sqlite`,
  který se předává jako argument (soubor z webu SŽ).

### 8. Mrtvý skript
- `jvf_parser/start-viewer.sh` přepíná do neexistující složky
  `/Users/vojtadubrovsky/_WORK/home/jvf_viewer` a spouští `vite --port 5174`.
  Odkazuje na něj jen `jvf_parser/.claude/launch.json:7` (taky na
  neexistující cestu `/Users/…/home/jvf_parser/start-viewer.sh`).

### 9. Instalace na Vercelu (jen k rozhodnutí)
- `vercel.json:4` `installCommand: "npm install --ignore-scripts=false"` —
  ne `npm ci`; kořenový `package.json:30` drží
  `@rollup/rollup-linux-x64-gnu` v `optionalDependencies` jako obezlička.
  Zadání `ci-pred-nasazenim` to má výslovně mimo rozsah (R9).

## Architektonické rozhodnutí

- **R1 — Mezipaměť.** Do `vercel.json` přidat `headers`:
  - `/assets/(.*)` → `Cache-Control: public, max-age=31536000, immutable`,
  - `/symboly/(.*)` → `public, max-age=86400, stale-while-revalidate=604800`
    (značky se mění zřídka, ale bez otisku v názvu — proto jen den),
  - `/fixtures/(.*)` a `/podklady/(.*)` → `public, max-age=3600`.
  HTML (`/`, `/about`, `/analytics`) nechat na výchozím `max-age=0`.
- **R2 — Proxy terénu jen pro vlastní stránku.** Z `api/dmr5g.ts` odstranit
  všech pět hlaviček `Access-Control-Allow-Origin`. Viewer volá stejný původ,
  CORS nepotřebuje. Opravit úvodní komentář. Další omezení (kontrola
  `Origin`, limit počtu požadavků) je mimo scope.
- **R3 — Přesměrování náhledu `feat/dtmz` mazat až na pokyn uživatele.**
  Úkol je **podmíněný**: běžec ho přeskočí, dokud v `TASKS.md` u T3 není
  poznámka „POVOLENO uživatelem <datum>". Bez pokynu jen ponechat.
- **R4 — Jeden kód pro trvalá přesměrování.** Všechna trvalá pravidla převést
  na `"permanent": true` (308) — shodně s pravidly hostů a s `CLAUDE.md`.
  Dočasná pravidla náhledu (`permanent: false`) beze změny.
- **R5 — Společný základ jen pro knihovny, viewer nezpřísňovat.** Nový
  `tsconfig.base.json` v kořeni s dnešním nastavením knihoven; čtyři knihovny
  ho rozšíří (`extends`) a nechají si jen `outDir`, `rootDir`, `include`,
  `exclude`. `jvf_viewer/tsconfig.json` zůstane samostatný — zapnutí
  `noUncheckedIndexedAccess` a `exactOptionalPropertyTypes` ve vieweru by
  znamenalo stovky úprav a je mimo scope (zapsat počet chyb do resume jako
  podklad, nic neopravovat).
- **R6 — Typová kontrola souborů mimo `src`.** Přidat
  `jvf_viewer/tsconfig.node.json` (`include`: `vite.config.ts`, `aboutPage.ts`,
  `playwright.config.ts`, `e2e/**/*`; `types: ["node"]`, `noEmit`) a
  `api/tsconfig.json` (`lib: ["ES2022", "DOM"]`, `noEmit`). Skript
  `typecheck` ve vieweru rozšířit na `tsc --noEmit && tsc --noEmit -p tsconfig.node.json`;
  do kořenového `typecheck` přidat `tsc --noEmit -p api`. `@types/node` uvést
  v `devDependencies` kořene. Skripty v `scripts/` a `jvf_parser/scripts/`
  jsou volitelné (T7).
- **R7 — Ukázky jednou, zdroj pravdy `jvf_parser/samples/`.** 11 zdvojených
  souborů z `jvf_viewer/public/fixtures/` odstranit z gitu a kopírovat je tam
  při buildu a při startu dev serveru malým Vite pluginem ve
  `vite.config.ts` (hook `buildStart`; kopíruje jen chybějící nebo změněné).
  Zkopírované soubory přidat do `.gitignore` jmenovitě. `test_*.xml`
  a `zxml_ukazkova_data.xml` zůstávají ve `public/fixtures/` (jinde nejsou).
  Důvod volby směru: do `samples/` píše generátor (`samplegen.py:26`) a čtou
  z nich testy parseru; viewer je spotřebitel.
- **R8 — Závislosti Pythonu připnout.** `scripts/requirements.txt` s `ezdxf`,
  `pymupdf`, `svgelements` na konkrétních verzích (ty, se kterými generátory
  dávají dnešní výstup — ověřit spuštěním, viz T6) a krátký
  `scripts/README.md`: který skript co generuje, z jakého vstupu a jak ho
  spustit. Vstupy, které v repu nejsou (`istem_export_LDM_*.sqlite`), uvést
  s odkazem, odkud se berou.
- **R9 — Mrtvý skript smazat.** `jvf_parser/start-viewer.sh`
  i `jvf_parser/.claude/launch.json` (obojí míří na neexistující cesty).
- **R10 — `npm ci` na Vercelu se v tomto zadání nedělá.** Jen zapsat jako
  otevřenou otázku pro uživatele (souvisí s historií lockfilu — paměť
  projektu „Release & Vercel / package-lock").

## Implementace

### A. `vercel.json` — hlavičky a kódy (T1, T4)
- Přidat pole `headers` podle R1 (syntaxe Vercelu:
  `{ "source": "/assets/(.*)", "headers": [{ "key": "Cache-Control", "value": "…" }] }`).
- Podle R4 nahradit `"statusCode": 301` za `"permanent": true` na řádcích
  uvedených v Ověřeném předpokladu, bod 4.
- Pořadí pravidel `redirects` neměnit.

### B. `api/dmr5g.ts` (T2)
- Odstranit hlavičky CORS podle R2, upravit komentář `:1-12`.

### C. Podmíněně: `vercel.json:6-27` (T3)
- Smazat obě pravidla hostu `…feat-dtmz…` — jen s povolením (R3).

### D. tsconfig (T5)
- `tsconfig.base.json`, úprava čtyř `tsconfig.json` knihoven (R5),
  `jvf_viewer/tsconfig.node.json`, `api/tsconfig.json`, skripty `typecheck`,
  `@types/node` (R6). Chyby, které typová kontrola nově najde v
  `vite.config.ts`, `aboutPage.ts`, `e2e/` a `api/`, **opravit** (jsou to
  skutečné soubory buildu a testů).

### E. Ukázky (T8)
- Plugin `copySamples` ve `jvf_viewer/vite.config.ts` (vedle stávajících
  pluginů `analyticsPage`, `aboutPage`), tabulka zdroj → cíl pro 11 souborů,
  `git rm --cached` zdvojených souborů, `.gitignore`.
- Ověřit, že e2e (`helpers.ts:7-10` čte `public/fixtures/`) a test CAD
  (`export.test.ts:142`) soubory najdou i na čisté pracovní kopii — e2e
  spouští dev server (plugin zkopíruje), test CAD čte jen `test_katalog_vzhled.xml`,
  který zůstává trackovaný.

### F. Python a úklid (T6, T9)
- `scripts/requirements.txt`, `scripts/README.md` (R8); smazání podle R9.

### G. Dokumentace (T10)
- `CLAUDE.md`: sekce Nasazení (hlavičky mezipaměti), Struktura projektu
  (zdroj ukázek, `tsconfig.base.json`), zmínka o `scripts/requirements.txt`
  u generátorů.
- `CHANGELOG.md` `[Unreleased]` → `Změněno`: rychlejší opakované načtení
  aplikace (soubory se ukládají do mezipaměti prohlížeče). Ostatní body
  uživatel nevidí.
- `infoModal.ts` se nemění (funkce aplikace zůstávají).

## Verifikace (end-to-end)

1. `npm run build && npm run typecheck && npm test && npm run lint` zelené;
   `npm run test:e2e -w jvf-viewer` zelené.
2. `python3 -c "import json; json.load(open('vercel.json'))"` projde.
3. **Po nasazení na náhled nebo produkci** (běžec nenasazuje — ověří se po
   příštím nasazení, zapsat do resume jako čekající kontrolu):
   - `curl -sI https://<adresa>/assets/<soubor>.js | grep -i cache-control`
     → `public, max-age=31536000, immutable`,
   - `curl -sI https://<adresa>/symboly/<soubor>.svg` → `max-age=86400…`,
   - `curl -sI https://<adresa>/ | grep -i cache-control` → `max-age=0`,
   - `curl -sI "https://<adresa>/api/dmr5g?bbox=-740000,-1050000,-739000,-1049000&size=64,64" | grep -i access-control`
     → nic; terén ve 3D se dál načte,
   - `curl -sI https://<adresa>/jzm` → `308` s `location: /zxml`.
4. Čistá kopie (`git worktree add` do dočasné složky, `npm install`,
   `npm run build`): `jvf_viewer/dist/fixtures/` obsahuje všech 20 souborů
   ukázek; ve vieweru jdou načíst ukázky ze všech tří nástrojů.
5. `python3 -m venv` + `pip install -r scripts/requirements.txt` + spuštění
   `python3 scripts/cad/build-dxf-templates.py` nezmění trackované soubory
   (`git status --short` prázdný).
