# Ruční úkoly (mimo `/make-tasks`)

Poznámky, které nejsou implementací v kódu — dělá je člověk (s pomocí
Claude na vyžádání). `/make-tasks` je **nezpracovává** a nic z nich se
nepublikuje ani neodesílá automaticky.

Stav: `[ ]` TODO · `[x]` hotovo.

- [x] **Článek na LinkedIn** (zapsáno 2026-11-04)
  - O aplikaci JVF DTM Prohlížeč: co umí (prohlížení a kontrola JVF DTM,
    UDM, ŽXML, 2D/3D, překryvy DTM ČR a katastru, export do CAD ve vzhledu
    Katalogu DTM ČR), pro koho je, odkaz na
    https://cz-dtm-utils.vercel.app/ a snímky obrazovky.
  - Podklady: info modal (`jvf_viewer/src/ui/infoModal.ts`),
    `CHANGELOG.md` (novinky nové verze).
  - Ideálně po vydání nové verze (merge `develop → main`, release).

- [x] **Kontaktovat Kraj Vysočina** (zapsáno 2026-11-04)
  - Informovat o nové verzi (odkaz na produkci a souhrn novinek
    z `CHANGELOG.md`) a zeptat se na doporučení kontaktů v dalších krajích
    (správci krajských DTM).
  - Ideálně po vydání nové verze; zprávu odesílá uživatel.

- [ ] **Oslovit správce DTM v dalších krajích** (zapsáno 2026-11-23)
  - Schválená šablona e-mailu: [`osloveni-kraju/email-kraje.md`](./osloveni-kraju/email-kraje.md)
    (reference Kraje Vysočina se souhlasem kraje).
  - Posílat každému kraji zvlášť; Královéhradecký kraj řešit zvlášť.
  - Připravit krátký popisek a náhledový obrázek pro weby krajů (nabízí se
    v e-mailu).
