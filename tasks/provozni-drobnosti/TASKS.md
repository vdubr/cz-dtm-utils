# Úkoly: Provozní drobnosti

Odbavuje `/make-tasks` v pořadí. Úkoly jsou na sobě nezávislé, pokud není
uvedeno jinak. Detaily v [`README.md`](./README.md) (Ověřený předpoklad
body 1–9, rozhodnutí R1–R10, sekce A–G). Po dokončení úkolu: zaškrtnout zde,
resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

---

- [x] **T1 — Hlavičky mezipaměti ve `vercel.json`** — README §A, R1
  - Přidat `headers` pro `/assets/(.*)`, `/symboly/(.*)`, `/fixtures/(.*)`,
    `/podklady/(.*)`.
  - **Závislosti:** žádné.
  - **Akceptace:** `vercel.json` je platný JSON; obsahuje čtyři pravidla
    s hodnotami podle R1; HTML stránky žádné pravidlo nemají. Kontrola
    `curl` (README, Verifikace bod 3) zapsaná v resume jako „ověřit po
    nasazení" včetně přesných příkazů.

- [x] **T2 — Proxy terénu bez `Access-Control-Allow-Origin: *`** — README §B, R2
  - `api/dmr5g.ts`: odstranit pět hlaviček CORS, opravit úvodní komentář.
  - **Závislosti:** žádné.
  - **Akceptace:** `grep -c "Access-Control" api/dmr5g.ts` → 0; ve vieweru
    přes `npm run dev -w jvf-viewer` se terén ve 3D načte (dev proxy ve
    `vite.config.ts` se nemění); `npm run test:e2e -w jvf-viewer` zelené.

- [ ] **T3 — (podmíněné) Smazat přesměrování náhledu `feat/dtmz`** — README §C, R3
  - `vercel.json:6-27`: odstranit obě pravidla hostu
    `cz-dtm-utils-git-feat-dtmz-vdubrs-projects.vercel.app`.
  - **Podmínka:** dělat **jen**, pokud je pod tímto úkolem řádek
    „POVOLENO uživatelem <datum>". Jinak přeskočit a nechat `[ ]`.
  - **Stav 2026-12-24:** přeskočeno — čeká na pokyn uživatele (povolení
    chybí, pravidla ve `vercel.json` zůstávají).
  - **Závislosti:** žádné.
  - **Akceptace:** `grep -c "feat-dtmz" vercel.json` → 0; `CLAUDE.md` ani
    paměť projektu na přesměrování neodkazují jako na platné.

- [x] **T4 — Jeden stavový kód trvalých přesměrování** — README §A, R4
  - `vercel.json`: `"statusCode": 301` → `"permanent": true` u pravidel
    starých cest (`/jvf_viewer…`, `/jzm`).
  - **Závislosti:** žádné (stejný soubor jako T1 a T3 — dělat po nich).
  - **Akceptace:** `grep -c '"statusCode"' vercel.json` → 0; počet pravidel
    `redirects` se nezměnil; e2e testy starých adres ve `smoke.spec.ts`
    („starý odkaz ?mode=jzm…", „stará adresa /jzm…") zelené; kontrola `curl`
    na `308` zapsaná v resume jako „ověřit po nasazení".

- [x] **T5 — Společný `tsconfig.base.json` a typová kontrola souborů mimo `src`** — README §D, R5/R6
  - `tsconfig.base.json` v kořeni + `extends` ve čtyřech knihovnách;
    `jvf_viewer/tsconfig.node.json`, `api/tsconfig.json`; rozšířit skripty
    `typecheck`; `@types/node` do `devDependencies` kořene; opravit nově
    nalezené chyby.
  - **Závislosti:** žádné.
  - **Akceptace:** `npm run typecheck` projde a nově kontroluje
    `vite.config.ts`, `aboutPage.ts`, `playwright.config.ts`, `e2e/**`
    a `api/dmr5g.ts` (důkaz: záměrná typová chyba v `e2e/helpers.ts`
    a v `api/dmr5g.ts` typecheck shodí — vyzkoušet lokálně, necommitovat);
    `npm run build` dává stejný výstup knihoven jako předtím
    (`git status --short` po buildu neukáže změny v trackovaných `dist/`
    nad rámec běžného); čtyři `tsconfig.json` knihoven obsahují jen
    `extends`, `outDir`, `rootDir`, `include`, `exclude`. V resume počet
    chyb, které by ve vieweru přineslo zapnutí `noUncheckedIndexedAccess`
    a `exactOptionalPropertyTypes` (jen číslo, bez oprav).

- [x] **T6 — `scripts/requirements.txt` a popis generátorů** — README §F, R8
  - Připnuté verze `ezdxf`, `pymupdf`, `svgelements`; `scripts/README.md`
    (skript → výstup → vstup → příkaz).
  - **Závislosti:** žádné.
  - **Akceptace:** v čistém virtuálním prostředí
    `pip install -r scripts/requirements.txt` projde; spuštění
    `python3 scripts/cad/build-dxf-templates.py` a
    `python3 scripts/cad/build-cad-symbols.py --profile jvf` nezmění
    trackované soubory (`git status --short` prázdný) — pokud změní,
    zapsat rozdíl do resume a verzi balíčku upravit tak, aby nezměnil.
    `scripts/README.md` uvádí u každého skriptu vstupy, které v repu nejsou.

- [x] **T7 — (volitelné) Typová kontrola TypeScript skriptů** — README §D, R6
  - `scripts/tsconfig.json` (`scripts/viewer/build-app-themes.ts`)
    a zahrnutí `jvf_parser/scripts/*.ts` do kontroly.
  - **Závislosti:** T5. Lze přeskočit.
  - **Akceptace:** `npm run typecheck` kontroluje i tyto soubory a projde;
    `npm run check:generated` a `npm run build:app-themes` dávají stejný
    výstup jako předtím.

- [ ] **T8 — Ukázkové soubory jen jednou** — README §E, R7
  - Plugin `copySamples` ve `jvf_viewer/vite.config.ts`, odstranění 11
    zdvojených souborů z gitu (`git rm --cached`), `.gitignore`.
  - **Závislosti:** žádné (stejný soubor `vite.config.ts` jako T5 — dělat po něm).
  - **Akceptace:** `git ls-files jvf_viewer/public/fixtures | wc -l` → 9
    (8× `test_*.xml` + `zxml_ukazkova_data.xml`); na čisté kopii
    (README, Verifikace bod 4) `npm run build` vytvoří
    `jvf_viewer/dist/fixtures/` s 20 soubory, bajtově shodnými se zdroji
    v `jvf_parser/samples/`; `npm run test:e2e -w jvf-viewer`
    a `npm test` zelené; úprava souboru v `jvf_parser/samples/` se po
    restartu dev serveru projeví ve vieweru.

- [ ] **T9 — Smazat mrtvý skript** — README §F, R9
  - `git rm jvf_parser/start-viewer.sh jvf_parser/.claude/launch.json`.
  - **Závislosti:** žádné.
  - **Akceptace:** `grep -rn "start-viewer" . --include='*.json' --include='*.md' --include='*.sh' --exclude-dir=node_modules --exclude-dir=tasks`
    nevrátí nic.

- [ ] **T10 — Dokumentace** — README §G (pravidlo `CLAUDE.md`)
  - `CLAUDE.md` (Nasazení, Struktura projektu, generátory),
    `CHANGELOG.md` `[Unreleased]` → `Změněno` (mezipaměť prohlížeče).
  - **Závislosti:** T1, T5, T6, T8 (podle toho, co se dělalo).
  - **Akceptace:** `CLAUDE.md` odpovídá stavu repa; `CHANGELOG.md` má řádek
    o rychlejším opakovaném načtení; `infoModal.ts` beze změny (uvedeno
    v resume). V resume je seznam kontrol „ověřit po nasazení" z T1, T2, T4
    a otevřená otázka R10 (`npm ci` na Vercelu) pro uživatele.

---

## Poznámky pro `/make-tasks`
- **T3 je podmíněný** — bez výslovného povolení v tomto souboru ho nedělej.
  Přesměrování chrání odkazy, které kolega rozeslal lidem mimo tým.
- **Nenasazuj a nepushuj kvůli ověření.** Hlavičky, CORS a kódy přesměrování
  jdou ověřit až po nasazení; připrav přesné příkazy `curl` do resume.
- T1, T3, T4 upravují `vercel.json` — dělej je postupně a po každém ověř,
  že soubor je platný JSON a pořadí pravidel `redirects` se nezměnilo.
- T5 **nezpřísňuje viewer** (README R5). Chyby opravuj jen v souborech, které
  se nově kontrolují.
- T8: před `git rm --cached` ověř `cmp`, že obě kopie jsou stále shodné;
  když se liší, zastav úkol a zapiš, která kopie je novější.
- Mimo scope: `npm ci` na Vercelu (R10), omezení počtu požadavků na proxy,
  zpřísnění `tsconfig` vieweru, vyřazení `dist/` z gitu (zadání
  `dist-mimo-git`), CI (zadání `ci-pred-nasazenim`).
- Po každém úkolu: review → build/test → oprava → resume do
  `../finished/T<N>.md` → commit. Nikdy nezasahovat do `main`.
