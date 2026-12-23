# Úkoly: Stav zobrazení do `state/` a hlídaný směr závislostí

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–D, rozhodnutí R1–R10). Po dokončení úkolu:
zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

**Předpoklad:** zadání `unit-testy-vieweru` (#20) je hotové — nové stavové
moduly dostanou testy stejným způsobem.

---

- [x] **T1 — `state/viewMode.ts` a přepnutí čtenářů** — README §A1–A2, R1
  - Nový modul + test `viewMode.test.ts` (výchozí stav, oznámení jen při
    změně, odhlášení). `toggle3d.ts` používá `setIs3dActive`; všichni
    čtenáři importují ze `state/viewMode`.
  - `onViewModeApplied` v tomto úkolu jen zavést a volat (posluchače T2).
  - **Závislosti:** žádné.
  - **Akceptace:** `grep -rn "getIs3dActive\|onViewModeChange" jvf_viewer/src`
    neukazuje žádný import z `toggle3d`; `map/measure.ts` a
    `map/parcelQuery.ts` neimportují z `ui/`; typecheck, lint, `npm test`
    zelené; e2e testy přepnutí 2D ↔ 3D, měření a parcel zelené.

- [x] **T2 — Zrušit cykly `toggle3d` ↔ panely** — README §A3–A4, R2/R3
  - Panely odebírají `onViewModeApplied`; `notifyMapAreaResized` →
    `viewer3d/canvasResize.ts`; `toggle3d.ts:29-30` smazat.
  - **Závislosti:** T1.
  - **Akceptace:** `grep -n "toggle3d" jvf_viewer/src/ui/errorPanel.ts
    jvf_viewer/src/ui/featuresPanel.ts` nic nevrátí;
    `grep -n "errorPanel\|featuresPanel" jvf_viewer/src/ui/toggle3d.ts` nic
    nevrátí; e2e: výběr prvku i chyby přežije přepnutí 2D → 3D → 2D
    (zvýraznění + přiblížení jako dřív), panel otevřený ve 3D nerozhodí
    velikost plátna.

- [x] **T3 — `state/theme.ts`** — README §B, R4
  - Modul + test; `applyTheme` jako posluchač; `overlayLayers.ts` odebírá
    motiv místo `MutationObserver`.
  - **Závislosti:** žádné.
  - **Akceptace:** `grep -rn "MutationObserver" jvf_viewer/src/map` nic
    nevrátí; `grep -rn "dataset\['theme'\]" jvf_viewer/src` ukazuje jen
    zápis v `toggle3d.ts`; e2e test přepínače motivu zelený; ručně: tmavý
    motiv se zapnutým překryvem DTM přepne podvrstvy ve 2D i texturu ve 3D.

- [x] **T4 — Katalog překryvů do `state/`, `cuzk` bez UI** — README §C, R5/R6
  - Přesuny souborů (`git mv`, ať zůstane historie) + úprava importů;
    `ui/baseLayerSwitcher.ts`.
  - **Závislosti:** T3 (kvůli `themedLayerNames`).
  - **Akceptace:** `grep -rnE "from '\.\./(map|viewer3d|ui)/" jvf_viewer/src/state
    jvf_viewer/src/util` nic nevrátí; `grep -rnE "from '\.\./ui/"
    jvf_viewer/src/map jvf_viewer/src/viewer3d` nic nevrátí; e2e testy
    překryvů, podkladů a parcel zelené.

- [x] **T5 — Pravidla ESLintu a kontrola cyklů** — README §D, R7–R9
  - `no-restricted-imports` po složkách, výjimky R8 jmenovitě,
    `lint:cycles` zapojený do `npm run lint`, odstavec v `CLAUDE.md`.
  - **Závislosti:** T1–T4.
  - **Akceptace:** `npm run lint` zelený a hlásí 0 cyklů; zkouška pravidla
    z README (dočasný zakázaný import) skončí chybou lintu; seznam
    ponechaných výjimek `map ↔ viewer3d` je v resume (soubor:řádek).

- [ ] **T6 — Závěrečné ověření** — README Verifikace
  - Celá e2e sada, ruční průchod.
  - **Závislosti:** T5.
  - **Akceptace:** všechny body „Verifikace" splněné; `git diff --stat`
    proti začátku zadání neobsahuje `CHANGELOG.md` ani `ui/infoModal.ts`.

---

## Poznámky pro `/make-tasks`
- **Žádná změna chování (R10).** Je to přesun stavu a importů. Když e2e
  spadne, je chyba v refaktoru, ne v testu.
- **Dva okamžiky přepnutí:** `onViewModeChange` se volá **před** stavbou
  scény (jako dnes — měření a dotaz na parcelu se na něm vypínají),
  `onViewModeApplied` **po** ní. Obnovení zvýraznění patří na druhý; na
  prvním by ve 3D ještě nebylo co zvýraznit a ve 2D by mapa neměla velikost.
- Pořadí obnovení zůstává chyby → prvky (pořadí `init*` v `main.ts`).
- `data-theme` na `<html>` **zůstává** — řídí se jím CSS. Mění se jen to,
  že JS kód motiv čte ze `state/theme`.
- T4 přesouvá soubory: použij `git mv` a uprav všechny importy
  (i `viewer3d/threeScene.ts:51`).
- Vazby `map ↔ viewer3d` neodstraňuj (R8) — jen je vyjmenuj jako výjimky.
- `madge` / `dpdm` je dev závislost v kořeni → `npm install` a commit
  `package-lock.json`.
- Po každém úkolu: review → typecheck / lint / `npm test` / dotčené e2e →
  oprava → resume do `../finished/T<N>.md` → commit. Nikdy nezasahovat do `main`.
