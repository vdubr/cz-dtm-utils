# Skripty a generátory

Pomocné skripty monorepa. Všechny se spouštějí **z kořene repozitáře**.
Výstupy generátorů jsou commitnuté — po spuštění zkontrolujte `git diff`.

## Python

Python 3 (ověřeno s 3.14). Většina skriptů vystačí se standardní knihovnou;
tři potřebují balíky připnuté v [`requirements.txt`](./requirements.txt):

```sh
python3 -m venv .venv
.venv/bin/pip install -r scripts/requirements.txt
.venv/bin/python scripts/cad/build-dxf-templates.py
```

(`.venv/` v kořeni je jen lokální — do gitu nepatří.)

| Skript | Generuje | Vstup | Balík |
|---|---|---|---|
| `cad/build-dxf-templates.py` | `jvf_cad/src/generated/templates.ts` — prázdné výkresy DXF R2013/R2000 | — | `ezdxf` |
| `cad/build-cad-symbols.py --profile udm` | `jvf_cad/src/generated/symbols.ts` | `jvf_parser/docs/udm-2.1.1/knihovny/SVG`, `jvf_parser/src/udm-2.1.1/generated/styles.ts` | — |
| `cad/build-cad-symbols.py --profile zxml` | `jvf_cad/src/generated/symbols-zxml.ts` | `jvf_parser/docs/zxml-1.5.1.6/sld/SVG`, `jvf_parser/src/zxml-1.5.1.6/generated/styles.ts` | — |
| `cad/build-cad-symbols.py --profile jvf` | `jvf_cad/src/generated/symbols-dtm.ts` | `jvf_viewer/public/symboly/*.svg` (Katalog DTM ČR) | — |
| `udm/build-udm-cad-symbols.py` | totéž co `build-cad-symbols.py --profile udm` (obal) | | — |
| `udm/extract-line-patterns.py` | `scripts/udm/line-patterns.json` — čárkování linií UDM | `jvf_parser/docs/udm-2.1.1/knihovny/Vzory_symbolu_a_stylu_UDM.pdf` | `pymupdf` |
| `udm/build-udm-styles.py` | `jvf_parser/src/udm-2.1.1/generated/styles.ts`, `jvf_viewer/public/symboly/udm/` | `jvf_parser/docs/udm-2.1.1/spec/Struktura UDM 2.1.1.xlsx`, `…/knihovny/SVG`, `udm/line-patterns.json` | — |
| `zxml/extract-sld.py <sqlite>` | `jvf_parser/docs/zxml-1.5.1.6/sld/sld-styles.json` | **`istem_export_LDM_<verze>.sqlite` — mimo repo** ¹ | — |
| `zxml/ldm-attributes.py <xlsx>` | `jvf_parser/docs/zxml-1.5.1.6/ldm/attribute-map.csv`, `ldm-objects.csv` | **`SZ_LDM_<verze>.xlsx` — mimo repo** ¹ | — |
| `zxml/build-zxml-styles.py` | `jvf_parser/src/zxml-1.5.1.6/generated/styles.ts` (+ kopie pro `zxml-1.4.2.1`), `jvf_parser/docs/zxml-1.5.1.6/sld/SVG/`, `jvf_viewer/public/symboly/zxml/` | `sld/sld-styles.json`, `ldm/ldm-objects.csv` | `svgelements` |
| `zxml/samplegen.py` | ukázky ŽXML v `jvf_parser/samples/zxml-1.5.1.6/` | XSD `jvf_parser/docs/zxml-1.5.1.6/xsd` | — |
| `viewer/build-line-symbols.py` (`npm run build:line-symbols`) | `jvf_viewer/src/style/lineSymbols.generated.ts` | `jvf_viewer/public/symboly/*_l_*.svg` | — |
| `check-upstream-versions.py` (`npm run check:upstream`) | nic — vypíše nové verze modelů u ČÚZK / SŽ / ČKZ | weby správců (síť) | — |

`zxml/zxml_common.py` je sdílený modul skriptů ŽXML, samostatně se nespouští.

¹ Soubory z balíku „Datový model DTMŽ" Správy železnic
(<https://www.spravazeleznic.cz/stavby-zakazky/podklady-pro-zhotovitele/digitalne-technicka-mapa-zeleznice-technicke-standardy/datovy-model-dtmz>),
kvůli velikosti nejsou v gitu. Stahovat ručně v prohlížeči (web SŽ odmítá
výchozí User-Agent) — podrobnosti v `jvf_parser/docs/zxml-1.5.1.6/sld/README.md`.

Pořadí při změně symbologie ŽXML: `extract-sld.py` → `build-zxml-styles.py`
→ `build-cad-symbols.py --profile zxml`. U UDM: `extract-line-patterns.py`
(jen při novém vzorníku) → `build-udm-styles.py` → `build-cad-symbols.py --profile udm`.

**Reprodukovatelnost:** generátory dávají při opakovaném spuštění stejný
výstup, s jednou výjimkou — `cad/build-dxf-templates.py` pokaždé změní
metadata výkresu (`$TDCREATE`, `$TDUPDATE`, `$FINGERPRINTGUID`,
`$VERSIONGUID`, časová značka ezdxf). Takový rozdíl necommitovat, pokud se
šablona záměrně nemění.

## TypeScript a JavaScript (Node)

| Skript | Co dělá | Spuštění |
|---|---|---|
| `viewer/build-app-themes.ts` | barevná schémata nástrojů → `jvf_viewer/src/app-themes.css` | `npm run build:app-themes` |
| `check-release.mjs` | konzistence verzí, `package-lock.json` a `CHANGELOG.md` | `npm run check:release` |
| `measure-bundle.mjs` | velikost JS sestaveného vieweru (gzip, brotli, rozpad podle modulů) | `node scripts/measure-bundle.mjs [--json\|--modules]` |
| `compare-topology.mjs` | výstup `jvf-topology` proti reportu Přejímky IS DMVS | `node scripts/compare-topology.mjs <jvf> [report]` |
| `diagnose.mjs` | jednorázová diagnostika rozdílů proti Přejímce | `node scripts/diagnose.mjs` |

Generátory typů z XSD jsou v `jvf_parser/scripts/` (`npm run generate`,
kontrola `npm run check:generated`).
