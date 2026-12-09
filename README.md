# cz-dtm-utils

[![License: Proprietary](https://img.shields.io/badge/License-Proprietary-red.svg)](LICENSE)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178C6?logo=typescript&logoColor=white)](https://www.typescriptlang.org/)
[![Vercel](https://img.shields.io/badge/Deployed%20on-Vercel-000?logo=vercel)](https://superjvf.cz/)

TypeScript monorepo for working with **JVF DTM** — the Czech *Jednotný Výměnný
Formát Digitální Technické Mapy* (Unified Exchange Format for the Digital
Technical Map). It provides a parser, a topological validator, and a browser-based
viewer/validator UI for JVF DTM files (1.4.3, 1.5.0.1, 1.5.0.2) and the
dialects UDM 2.1.1 (ČKZ) and ŽXML 1.4.2.1 / 1.5.1.6 (railway DTMŽ data of
Správa železnic) — the viewer has dedicated modes JVF / UDM / ŽXML with
dialect symbology, a symbol legend with SVG download and DXF export.

> **Live demo:** https://superjvf.cz/
>
> Files are processed entirely in the browser — nothing is uploaded to a server.
> The production deployment collects anonymous usage statistics, see
> [Usage analytics](#usage-analytics).

---

## Table of contents

- [About JVF DTM](#about-jvf-dtm)
- [Packages](#packages)
- [Getting started](#getting-started)
- [Project structure](#project-structure)
- [Development workflow](#development-workflow)
- [Releases & versioning](#releases--versioning)
- [Usage analytics](#usage-analytics)
- [Project character](#project-character)
- [License](#license)

---

## About JVF DTM

The Czech Digital Technical Map (DTM) is a unified register of technical and
basic spatial information about the territory of the Czech Republic, mandated
by Act No. 200/1994 Coll. and operated by regional authorities (DMVS). The
**JVF DTM** is the official XML-based exchange format used to submit, update
and query DTM data.

The format defines hundreds of typed object classes grouped into five content
parts:

| Code | Czech name | English meaning |
|---|---|---|
| **ZPS** | Základní prostorová situace | Basic spatial situation (buildings, vegetation, terrain) |
| **TI**  | Technická infrastruktura | Technical infrastructure (utility networks) |
| **DI**  | Dopravní infrastruktura | Transport infrastructure (roads, railways) |
| **GAD** | Geodetické a administrativní údaje | Geodetic and administrative data |
| **OPL** | Ostatní prvky a linie | Other elements and lines |

Each object carries typed attributes (level of placement, accuracy class,
content part, …) and one or more GML 3.2 geometries (`Point`, `LineString`,
`Polygon`, `MultiCurve`).

For the official specification see the
[Czech State Administration of Land Surveying and Cadastre (ČÚZK) DMVS portal](https://www.cuzk.cz/dmvs/).

---

## Packages

The repository is an npm workspaces monorepo with four published-style packages.
None of them are currently published to npm — they are consumed via local
workspace links. They are nevertheless designed as independent libraries with
clean public APIs.

| Package | Path | Purpose |
|---|---|---|
| **[`jvf-dtm-types`](./jvf_dtm_types/)** | `jvf_dtm_types/` | Shared TypeScript domain types — pure types, zero runtime dependencies. Single source of truth for `JvfDtm`, `ObjektovyTyp`, `ZaznamObjektu`, `Geometry`, GML primitives, enums. |
| **[`jvf-parser`](./jvf_parser/)** | `jvf_parser/` | XML → typed object parser for JVF DTM 1.4.3 / 1.5.0.1 / 1.5.0.2 and dialects UDM and ŽXML (dialect registry, version router). Auto-generated entity catalogs and code lists from the official XSD schemas. |
| **[`jvf-cad`](./jvf_cad/)** | `jvf_cad/` | Export to AutoCAD DXF (R2013 / R2000) with dialect appearance — layers, symbol blocks (UDM, ŽXML), texts, XDATA attributes. |
| **[`jvf-topology`](./jvf_topology/)** | `jvf_topology/` | Topological validation of parsed JVF data — three layers of checks (geometric validity, intra-record consistency, inter-object topology). 185 fixture-based tests. |
| **[`jvf-viewer`](./jvf_viewer/)** | `jvf_viewer/` | Browser application — Vite + OpenLayers (2D) + Three.js (3D with ČÚZK DMR5G terrain). Loads JVF files locally, renders all geometries, runs topology checks and lists errors with click-to-zoom. |

### Dependency graph

```
jvf-dtm-types  (no deps)
     ▲
     ├── jvf-parser
     │       ▲
     ├── jvf-topology  (dev-only dep on jvf-parser for fixture tests)
     │       ▲
     └── jvf-viewer
```

---

## Getting started

### Prerequisites

- Node.js **≥ 20** (tested on 20 LTS and 22)
- npm **≥ 10** (workspaces support)

### Install

```bash
git clone https://github.com/vdubr/cz-dtm-utils.git
cd cz-dtm-utils
npm install
```

Workspace dependencies are linked automatically.

### Common scripts (root)

```bash
npm run build       # build all four workspaces in dependency order
npm run typecheck   # type-check all workspaces
npm test            # run jvf-parser + jvf-topology test suites (Vitest)
```

### Run the viewer locally

```bash
cd jvf_viewer
npm run dev         # starts Vite dev server on http://localhost:5173/
```

Sample JVF files are provided under `jvf_viewer/public/fixtures/` and via the
*"Sample files"* dropdown in the UI.

### Use the parser programmatically

```typescript
import { parseJvfDtm } from 'jvf-parser'
import { runAllChecks } from 'jvf-topology'
import { readFileSync } from 'node:fs'

const xml = readFileSync('example.jvf.xml', 'utf-8')
const dtm = parseJvfDtm(xml)

console.log(dtm.verze)        // '1.4.3'
console.log(dtm.typZapisu)    // 'kompletní zápis' | 'změnové věty'

const errors = runAllChecks(dtm)  // mode is auto-detected from typZapisu
for (const err of errors) {
  console.log(`[${err.severity}] ${err.code} — ${err.message}`)
}
```

See each package's README for a full API reference.

---

## Project structure

```
cz-dtm-utils/
├── jvf_dtm_types/        # Shared domain types (zero runtime)
├── jvf_parser/           # XML → typed objects
│   ├── docs/1.4.3/xsd/   # Official XSD schemas (source of truth)
│   ├── samples/1.4.3/    # Reference JVF files (also used as test fixtures)
│   └── scripts/          # Codegen for entity catalog + shared attributes
├── jvf_topology/         # Topological validation (3 layers, 13 checks)
│   └── tests/1.4.3/      # Vitest fixture-based suites
├── jvf_viewer/           # Vite + OL + Three.js browser app
│   ├── public/fixtures/  # Sample JVF files served by the viewer
│   └── src/
│       ├── map/          # OpenLayers 2D (CUZK basemaps, JVF layers, symbology)
│       ├── viewer3d/     # Three.js 3D scene + DMR5G terrain
│       └── ui/           # Modal dialogs, panels, file upload, legend
├── CHANGELOG.md          # Keep a Changelog (Czech), CalVer YYYY.M.D
├── CLAUDE.md             # Internal contributor / agent guidelines
└── LICENSE               # proprietární — všechna práva vyhrazena
```

---

## Development workflow

The repository uses two long-lived branches:

- **`main`** — production. Vercel auto-deploys every push.
- **`develop`** — integration. All work happens here or in feature branches.

`develop → main` merges happen **only at release time**, never continuously.
This keeps every production deploy a deliberate, versioned event.

Routine commits go to `develop` (or feature branches into `develop`).

### Naming conventions

The codebase is bilingual by deliberate design:

- **Verbs in English**: `parse*`, `check*`, `extract*`, `run*`, `build*`, `render*`
- **Domain names in Czech** (matching XSD): `ZaznamObjektu`, `ObjektovyTyp`,
  `BudovaDefBod`, `Plocha`, `Osa`, `Obvod`, `GeometrieObjektu` — these mirror
  the official specification and renaming would break the link to the schema
- **Generic GIS / programming terms in English**: `Point`, `LineString`,
  `Polygon`, `MultiCurve`, `Error`, `Severity`, `Bounds`, `Tolerance`
- **Comments in Czech** (Czech-speaking team, Czech-domain project)
- **UI strings and error messages in Czech** (Czech end-users)

A function such as `checkOsaInObvod` is intentionally bilingual:
`check` is the verb, `OsaInObvod` is the domain.

---

## Releases & versioning

The project uses **CalVer** in the form `YYYY.M.D` (no leading zeros — required
for npm semver compatibility, e.g. `2026.4.29`, `2026.11.3`). Multiple releases
on the same day get a `.N` suffix: `2026.4.29.2`. Git tags are prefixed with
`v` (e.g. `v2026.4.29`).

[`CHANGELOG.md`](./CHANGELOG.md) follows the
[Keep a Changelog](https://keepachangelog.com/) convention (in Czech) and is
the single source of truth — it is:

1. Imported at build time into the viewer's *About* dialog (no runtime fetch,
   always in sync with the deployed bundle).
2. Used verbatim as the body of the corresponding GitHub Release.

See [`CLAUDE.md`](./CLAUDE.md) for the full release procedure.

---

## Usage analytics

The production deployment of the viewer anonymously measures **which features
are used and how long the app is open**, using [PostHog](https://posthog.com)
Cloud EU (data stored in Frankfurt) next to Vercel Web Analytics:

- **What is sent:** a fixed catalogue of events (file/sample load with mode and
  coarse size bucket, mode switch, topology check result, feature panel, map
  feature click — object *type* only, measuring, basemap/overlay toggles,
  parcel query, time in 3D, terrain, SVG symbols, theme, CAD export, active
  time, layer on/off — object *type* only, number of map pan/zoom gestures —
  no position, and files that failed to load or were rejected — mode, error
  kind or data model version only). The catalogue is typed in
  [`jvf_viewer/src/analytics.ts`](./jvf_viewer/src/analytics.ts).
- **What is never sent:** file names, feature IDs, attributes or parcel data.
  Files themselves never leave the browser. The only location data is the
  **extent of the user's own loaded data** (bounding box in S-JTSK, whole
  metres: `min_x`, `min_y`, `max_x`, `max_y` on `file_load`; not sent for the
  built-in demo samples) — no individual points or geometries.
- **Privacy:** no cookies, no autocapture, no session recording. Without
  consent no browser storage either (every page load is a new anonymous
  visitor). A consent bar asks once (valid 12 months, can be changed in the
  info modal) whether the app may remember a **random anonymous browser ID**
  in `localStorage`, so returning users can be recognised; no `identify()`,
  no personal data. Every event carries `visit_id` (one page load) and
  `uid_persist`. PostHog derives an approximate region/country from the IP
  address (GeoIP); the IP itself is not stored.
- **Feedback:** an always-available form (star rating 1–5, free text, what is
  missing, optional e-mail) sends a response to a PostHog Surveys API survey
  (`survey sent`, own UI — no PostHog widget). Implemented in
  [`jvf_viewer/src/ui/feedbackModal.ts`](./jvf_viewer/src/ui/feedbackModal.ts).
- **Usage overview `/analytics`:** visits grouped per page load; users with
  the anonymous ID are labelled by region of their first visit + sequence
  number (`HK-3`) and can be filtered; feedback responses are listed with the
  average rating.
- **Where it runs:** only on the production host (`VITE_POSTHOG_HOSTS`), not on
  Vercel previews, localhost or in e2e tests. Without the public project key
  (`VITE_POSTHOG_KEY`, set in `jvf_viewer/.env.production`) everything is a
  no-op.

The same description is shown to users in the app's info modal.

### Usage overview (`/analytics`)

An internal page at **`/analytics`** (`jvf_viewer/analytics.html`,
`jvf_viewer/src/analytics-page/`) shows the collected events per visit
(timeline of each page load that loaded a sample or own data), a chart of
visits with own data per day/week/month and a map of the centres of loaded
data extents. It is a separate Vite entry with its own bundle; it does not load
the viewer or its measurement.

- On first open it shows only a field for a **PostHog personal API key**
  (create one in PostHog → Settings → Personal API keys with the `query:read`
  scope limited to the viewer project). The page queries the PostHog Query API
  (HogQL) directly from the browser — PostHog allows CORS, no proxy is needed.
- The key and the downloaded data are kept in the browser's `localStorage`
  only. The next visit renders the stored data immediately and downloads just
  the new events (window from the last stored event minus one hour; duplicates
  are dropped). *Log out* removes both.
- By default only visits from the production hosts are shown
  (`PRODUCTION_HOSTS` in `analytics-page/posthog.ts`, mirrors
  `VITE_POSTHOG_HOSTS` in `.env.production`); the *Preview* toggle adds
  visits from previews / localhost measured into the same project (marked
  „preview“ on the visit card).
- No data is committed to the repository. Locally: `npm run dev -w jvf-viewer`
  → `http://localhost:5173/analytics`.

---

## Project character

This is a **personal recreational project**, not an officially endorsed tool.
It does **not** replace the official *Přejímka* utility used to submit data to
the IS DMVS. Some validation checks performed by the official tooling cannot
be reproduced here because they require access to the live IS DMVS reference
database (which only sees changeset deltas against an existing dataset);
this is documented in detail in [`CLAUDE.md`](./CLAUDE.md).

Style colours used in the legend and on the map are the author's choice based
on Material Design palettes for the high-level content parts (ZPS / TI / DI /
GAD / OPL); per-object-type colours come from the official ČÚZK Symbol Catalog
but have not been verified value-by-value against the reference rendering.

Bug reports and feedback are welcome.

---

## License

Proprietary — all rights reserved. © 2026 Vojtěch Dubrovský. See [LICENSE](./LICENSE).
No license is granted by publishing this repository; versions up to 2026.8.25
were released under the MIT license.

The JVF DTM specification, XSD schemas, sample data and the symbol catalog
(ČÚZK Katalog DTM 1.4.3) are property of the Czech Office for Surveying,
Mapping and Cadastre (ČÚZK) and the regional DMVS authorities; they are
included here under the assumption of their public-information status for the
purpose of interoperability tooling.
