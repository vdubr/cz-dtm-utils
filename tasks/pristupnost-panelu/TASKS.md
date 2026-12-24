# Úkoly: Přístupnost panelů — klávesnice a fokus

Odbavuje `/make-tasks` v pořadí (respektuje závislosti). Detaily v
[`README.md`](./README.md) (sekce A–F, rozhodnutí R1–R10). Po dokončení
úkolu: zaškrtnout zde, resume do `../finished/T<N>.md`, commit.

Stav: `[ ]` TODO · `[~]` rozpracováno · `[x]` hotovo.

**Společná akceptace:** `npm run typecheck`, `npm run lint`, `npm test`
(kořen) a `npx playwright test` (`jvf_viewer`) zelené; vzhled a chování při
ovládání myší beze změny (R8).

---

- [x] **T1 — Zmapování skutečného stavu** — README „Ověřený předpoklad"
  - Projít klávesnicí (jen tabulátor, Enter, mezerník, šipky, Escape) celou
    aplikaci s načtenou `ukazka_ZPS.xml` a sepsat tabulku: prvek → jde na
    něj přejít? → jde aktivovat? → je vidět fokus? Zahrnout hlavičku,
    panel vrstev, panel projektů, Přehled prvků, panel kontroly, karty nad
    mapou, všech pět modálních oken a spouštěč nástrojů.
  - Ověřit odkazy na řádky v README (po zadáních #25 / #26 se mohly
    posunout) a rozhodnout o panelu projektů (README §C).
  - **Závislosti:** žádné.
  - **Akceptace:** tabulka je v resume `../finished/T1.md`; případné nové
    nedostupné prvky mimo rozsah R1–R9 jsou sepsané jako otevřené body
    (neřešit je zde).

- [x] **T2 — Pomocník pro modální okna a jeho nasazení** — README §A, §D, R6
  - `src/ui/modalFocus.ts`; použít v `infoModal.ts`, `legendModal.ts`,
    `confirmModal.ts`, `errorProtocolModal.ts`, `feedbackModal.ts`;
    `aria-label="Zavřít"` na křížcích.
  - **Závislosti:** T1.
  - **Akceptace:** společná; u každého z pěti oken: po otevření je
    `document.activeElement` uvnitř okna, deset stisků tabulátoru fokus
    z okna nevyvede, Escape okno zavře a fokus je na prvku, který okno
    otevřel (ověřeno v `e2e/keyboard.spec.ts` pro O aplikaci, Legendu
    a potvrzovací dialog; zbylá dvě ručně).

- [x] **T3 — Pohyb šipkami v seznamu (společná funkce)** — README §A, R4
  - `src/ui/rovingFocus.ts` s `attachRovingFocus` a `focusKey`.
  - **Závislosti:** T1.
  - **Akceptace:** společná; funkce je použitelná nad libovolným
    kontejnerem s položkami `data-focus-key` (nasazení v T4–T6); pokud má
    viewer unit testy (zadání #20), přidat test logiky výběru další /
    předchozí položky.

- [x] **T4 — Panel vrstev z klávesnice** — README §C, §E, R3, R4, R7
  - Položka jako `<button aria-pressed>`, šipky, styl fokusu, vynulování
    vzhledu tlačítka.
  - **Závislosti:** T3.
  - **Akceptace:** společná; `e2e/keyboard.spec.ts`: fokus na položku,
    mezerník vrstvu skryje (`aria-pressed="false"` a vrstva v mapě
    neviditelná), druhý stisk ji vrátí; hledání vrstev dál filtruje; vzhled
    položek stejný ve světlém i tmavém motivu.

- [x] **T5 — Přehled prvků z klávesnice** — README §B, §E, R1, R2, R4, R5, R7
  - Tlačítko pro rozbalení v hlavičce, řádek s `role="button"`, pohyb
    šipkami, zachování fokusu přes překreslení, `aria-expanded`,
    `aria-current`.
  - **Závislosti:** T3.
  - **Akceptace:** společná; `e2e/keyboard.spec.ts`: scénář Přehledu prvků
    z README (rozbalení Enterem s fokusem zachovaným na hlavičce, výběr
    řádku Enterem, šipka vlevo na hlavičku, Escape); oko u kategorie dál
    funguje myší i klávesnicí a skupinu nerozbaluje; výběr prvku klikem
    v mapě fokus z mapy nepřesune; ID záznamu jde označit myší a zkopírovat.

- [x] **T6 — Panel kontroly (a panel projektů podle T1)** — README §C, R1, R2, R4
  - **Závislosti:** T3.
  - **Akceptace:** společná; `e2e/keyboard.spec.ts`: Enter na hlavičce
    skupiny nálezů rozbalí, Enter na řádku přiblíží na prvek; panel projektů
    podle rozhodnutí z T1.

- [ ] **T7 — (volitelné) Šířka Přehledu prvků z klávesnice** — R9
  - Lze přeskočit.
  - **Závislosti:** T5.
  - **Akceptace:** úchyt má fokus a obrys; šipka vlevo / vpravo změní šířku
    o 24 px v mezích 280 px až 60 % okna.

- [ ] **T8 — O aplikaci a CHANGELOG** — README §F (pravidlo `CLAUDE.md`)
  - `src/ui/infoModal.ts`: odstavec o ovládání klávesnicí.
  - `CHANGELOG.md` `[Unreleased]` → `Přidáno`: ovládání seznamů klávesnicí
    a fokus v oknech.
  - **Závislosti:** T2, T4, T5, T6.
  - **Akceptace:** text v O aplikaci odpovídá skutečnému chování (ověřit
    každou uvedenou klávesu); stránka `/about` se z něj vygeneruje při
    `npx vite build`; `CHANGELOG.md` má položku.

---

## Poznámky pro `/make-tasks`
- **R5 je nosné:** seznam Přehledu prvků se při každé změně staví znovu
  (`featuresPanel.ts:488`). Bez vrácení fokusu podle klíče ovládání
  klávesnicí nefunguje — otestovat hned po první úpravě hlavičky.
- **R2:** řádky záznamů a nálezů nedělat jako `<button>` — uživatelé z nich
  kopírují ID.
- **R1:** hlavička v Přehledu prvků obsahuje tlačítko oka; nesmí vzniknout
  ovládací prvek vnořený v jiném ovládacím prvku.
- **R8:** po každém úkolu porovnat vzhled se stavem před úkolem (světlý
  i tmavý motiv, JVF i ŽXML). Vynulování stylu tlačítek snadno rozbije
  zarovnání nebo přišpendlené hlavičky kategorií.
- Fokus se po výběru prvku **z mapy** do panelu nepřesouvá.
- Je-li hotové zadání #26, seznam je v `ui/featureList.ts`; je-li hotová
  virtualizace ze zadání #25, platí R10.
- Mimo rozsah: kontrast barev, ovládání mapy a 3D scény z klávesnice,
  `inert` pozadí.
- Po každém úkolu: review → build/test → oprava → CHANGELOG + memory → resume
  do `../finished/T<N>.md` → commit (konvence `CLAUDE.md`). Nikdy nezasahovat
  do `main`.
