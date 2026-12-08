/**
 * Inkrementální stažení přístupů z PostHogu a jejich sloučení s uloženými daty.
 *
 * Přístup = jedno načtení stránky: vlastnost `visit_id` (od zavedení souhlasu
 * s anonymním ID), u starších dat `distinct_id` (tehdy bez úložiště = přístup).
 * Uživatel = `distinct_id` přístupů s `uid_persist` (souhlas s anonymním ID
 * prohlížeče); bez souhlasu uživatel není. Ukládají se všechny přístupy, i bez
 * načtení ukázky nebo vlastních dat — co zobrazit, rozhoduje filtr v `app.ts`.
 * Zpětná vazba (`survey sent`) se ukládá zvlášť (`feedback`).
 *
 * Událost se ukládá jako dvojice [čas, řádek]: český čas `YYYY-MM-DDTHH:MM:SS`
 * a řádek `kód argumenty` (kódy viz `app.ts`). Stahuje se okno od poslední známé
 * události minus hodina (zpožděné dávkové události), a to **celá historie** každého
 * přístupu, který v okně má událost — doplní se tak i dozvuky starších přístupů.
 * Duplicity z překryvu oken se zahodí (stejný čas + stejný řádek).
 */
import { hogql } from './posthog.js';

/** Události jednoho přístupu: [český čas `YYYY-MM-DDTHH:MM:SS`, `kód argumenty`]. */
export type StoredEvent = [string, string];

export interface StoredVisit {
  /** Den přístupu (`YYYY-MM-DD`, den první události, český čas). */
  day: string;
  /** Štítek v rámci dne (A, B, …, AA, …). */
  tag: string;
  /** Host stránky (`$host`, např. `superjvf.cz`) — rozlišení produkce a preview v `app.ts`. */
  host: string;
  /** Anonymní ID uživatele (`distinct_id` se souhlasem), jinak chybí. */
  user?: string;
  /** Poloha z GeoIP `země:kraj` (`CZ:52`), z první události, která ji má. */
  geo?: string;
  /**
   * Volba ze souhlasové lišty — poslední známá v přístupu (vlastnost `consent`):
   * `granted` = Povolit (ID, extent v metrech), `denied` = Pouze anonymně,
   * `none` = bez volby (oba poslední extent zaokrouhlený na 1 km). U dat před
   * zavedením vlastnosti chybí.
   */
  consent?: 'granted' | 'denied' | 'none';
  ev: StoredEvent[];
}

/** Odpověď ze zpětné vazby (průzkum PostHog Surveys). */
export interface StoredFeedback {
  /** Český čas `YYYY-MM-DDTHH:MM:SS`. */
  ts: string;
  /** Klíč přístupu (viz `visits`). */
  visit: string;
  rating: number | null;
  text: string;
  missing: string;
  /** Kdo jsem a k čemu prohlížečku používám (u starších odpovědí prázdné). */
  about: string;
  email: string;
  mode: string;
  host: string;
}

export interface StoredData {
  /** v7: přístupy podle `visit_id`, uživatel a poloha, zpětná vazba (v1–v6 starší formáty). */
  version: 7;
  /** Unixový čas (s) poslední stažené události — začátek dalšího okna. */
  lastU: number;
  /** Poslední událost v českém čase (`YYYY-MM-DD HH:MM`), pro zobrazení. */
  lastEvent: string;
  visits: Record<string, StoredVisit>;
  /** Zpětná vazba, nejnovější poslední (stahuje se celá při každé aktualizaci). */
  feedback: StoredFeedback[];
}

/** Začátek měření ve vieweru — dřív se nic nestahuje. */
const DATA_START = '2026-11-01';
const DATA_START_U = Date.UTC(2026, 10, 1) / 1000;
/** Přesah okna (s): `active_time` a `view_3d` se odesílají dávkově a později. */
const OVERLAP = 3600;
const PAGE = 5000;

/** Událost → řádek `kód argumenty` (stejné kódy jako dřívější `visits.txt`). */
const LINE_SQL = `multiIf(
  event = '$pageview', concat('pv ', ifNull(toString(properties.$pathname), '/'), ' ',
    replaceAll(ifNull(toString(properties.$referring_domain), '$direct'), ' ', '')),
  event = 'active_time', concat('at ', ifNull(toString(properties.seconds), '0')),
  event = 'view_3d', concat('v3 ', ifNull(toString(properties.seconds), '0')),
  event = 'sample_load', concat('sl ', ifNull(toString(properties.sample), '?')),
  event = 'file_load', concat('fl ', ifNull(toString(properties.mode), '?'),
    if(properties.min_x IS NULL, '', concat(' ', toString(properties.min_x), ' ', toString(properties.min_y), ' ',
      toString(properties.max_x), ' ', toString(properties.max_y),
      if(toString(properties.ext_prec) = 'km', ' km', '')))),
  event = 'svg_symbols', 'svg',
  event = 'overlay_toggle', concat('ov ', ifNull(toString(properties.overlay), '?')),
  event = 'terrain_load', concat('tl ', ifNull(toString(properties.via), '?')),
  event = 'basemap_change', concat('bm ', ifNull(toString(properties.basemap), '?')),
  event = 'map_feature_click', concat('fc ', ifNull(toString(properties.type), '?'), ' ', ifNull(toString(properties.view), '?')),
  event = 'features_panel', concat('fp ', ifNull(toString(properties.via), '?')),
  event = 'theme_change', concat('th ', ifNull(toString(properties.theme), '?')),
  event = 'topology_check', concat('tc ', ifNull(toString(properties.mode), '?')),
  event = 'measure', concat('ms ', ifNull(toString(properties.view), '?')),
  event = 'linkedin_click', 'li',
  event = 'export_dxf', concat('ex ', ifNull(toString(properties.mode), '?'), ' ', ifNull(toString(properties.format), '?')),
  event = 'kn_query', concat('kq ', ifNull(toString(properties.view), '?')),
  event = 'mode_change', concat('mc ', ifNull(toString(properties.mode), '?')),
  event = 'file_error', concat('fe ', ifNull(toString(properties.mode), '?'), ' ', ifNull(toString(properties.stage), '?')),
  event = 'file_rejected', concat('fr ', ifNull(toString(properties.reason), '?'), ' ',
    replaceAll(ifNull(toString(properties.target), '?'), ' ', '_')),
  event = 'map_move', concat('mm ', ifNull(toString(properties.view), '?'), ' ', ifNull(toString(properties.count), '1')),
  event = 'layer_toggle', concat('lt ', ifNull(toString(properties.type), '?'), ' ',
    if(toString(properties.visible) IN ('true', '1'), 'on', 'off'), ' ', ifNull(toString(properties.via), '?')),
  event = 'consent', concat('cs ', ifNull(toString(properties.choice), '?')),
  event = 'feedback_open', concat('fo ', ifNull(toString(properties.via), '?')),
  event = 'survey sent', concat('fb ', ifNull(toString(properties['$survey_response_ea08e889-4dfa-4a4d-8c2f-1beef8c5b2a8']), '-')),
  replaceAll(event, ' ', '_'))`;

/** Klíč přístupu: `visit_id`, u starších dat `distinct_id`. */
const VISIT_SQL = `if(ifNull(toString(properties.visit_id), '') = '', distinct_id, toString(properties.visit_id))`;

/**
 * Události přístupů aktivních od `sinceU`. Stránkování kurzorem podle času
 * (`timestamp >= cursorU`) — OFFSET PostHog s osobním API klíčem nedovoluje.
 * Řádky ze sekundy na hranici stránek přijdou dvakrát, zahodí je deduplikace.
 */
function eventsSql(sinceU: number, cursorU: number, pageSize: number): string {
  return `SELECT ${VISIT_SQL} AS vk,
    formatDateTime(toTimeZone(timestamp, 'Europe/Prague'), '%Y-%m-%dT%H:%i:%S') AS ts,
    toUnixTimestamp(timestamp) AS u,
    ${LINE_SQL} AS line,
    ifNull(toString(properties.$host), '') AS host,
    if(toString(properties.uid_persist) IN ('true', '1'), distinct_id, '') AS usr,
    concat(ifNull(toString(properties.$geoip_country_code), ''), ':', ifNull(toString(properties.$geoip_subdivision_1_code), '')) AS geo,
    ifNull(toString(properties.consent), '') AS cn
  FROM events
  WHERE timestamp >= toDateTime('${DATA_START} 00:00:00')
    ${cursorU > 0 ? `AND timestamp >= fromUnixTimestamp(${Math.floor(cursorU)})` : ''}
    AND ${VISIT_SQL} IN (SELECT ${VISIT_SQL} FROM events WHERE timestamp >= fromUnixTimestamp(${Math.floor(sinceU)}))
  ORDER BY timestamp, vk
  LIMIT ${pageSize}`;
}

/** ID průzkumu „Zpětná vazba superjvf“ a jeho otázek (stejné jako ve vieweru, `analytics.ts`). */
const FEEDBACK_SURVEY_ID = '01a24c40-598a-0000-ee4d-99b270140df3';
const Q = {
  rating: 'ea08e889-4dfa-4a4d-8c2f-1beef8c5b2a8',
  text: 'b09f2a59-eac0-46ae-a88a-eb12c130610a',
  missing: '35be56d2-6a58-484c-8820-d5c9a3f74f7c',
  about: 'c85c3643-8429-44fa-90f9-956c0efb753c',
  email: '106c6e3f-7b9e-46ca-be7f-6c645e94e893',
};

/** Všechny odpovědi zpětné vazby (malý objem — stahují se celé). */
function feedbackSql(): string {
  const r = (id: string): string => `ifNull(toString(properties['$survey_response_${id}']), '')`;
  return `SELECT formatDateTime(toTimeZone(timestamp, 'Europe/Prague'), '%Y-%m-%dT%H:%i:%S') AS ts,
    ${VISIT_SQL} AS vk, ${r(Q.rating)} AS rating, ${r(Q.text)} AS text, ${r(Q.missing)} AS missing, ${r(Q.email)} AS email,
    ${r(Q.about)} AS about,
    ifNull(toString(properties.mode), '') AS mode, ifNull(toString(properties.$host), '') AS host
  FROM events
  WHERE event = 'survey sent' AND toString(properties.$survey_id) = '${FEEDBACK_SURVEY_ID}'
    AND timestamp >= toDateTime('${DATA_START} 00:00:00')
  ORDER BY timestamp
  LIMIT 5000`;
}

/** Štítky A … Z, AA … ZZ. */
function* labelSeq(): Generator<string> {
  const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
  yield* abc;
  for (const a of abc) for (const c of abc) yield a + c;
}

const TS = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d$/;

export interface SyncResult {
  data: StoredData;
  /** Nově přidané události (bez duplicit z překryvu). */
  added: number;
  /** Nové přístupy. */
  newVisits: number;
}

/**
 * Stáhne novinky od `prev.lastU − OVERLAP` (bez `prev` vše od začátku měření)
 * a vrátí sloučená data. `prev` se nemění.
 */
export async function syncData(
  key: string,
  prev: StoredData | null,
  onProgress?: (msg: string) => void,
  pageSize = PAGE,
): Promise<SyncResult> {
  const data: StoredData = prev
    ? structuredClone(prev)
    : { version: 7, lastU: 0, lastEvent: '', visits: {}, feedback: [] };
  const sinceU = prev && prev.lastU > 0 ? prev.lastU - OVERLAP : DATA_START_U;

  // ── události (stránkování) ─────────────────────────────────
  const rows: [string, string, number, string, string, string, string, string][] = [];
  for (let cursor = 0; ; ) {
    onProgress?.(rows.length ? `Stahuji události (${rows.length}+)…` : 'Stahuji události…');
    const page = await hogql(key, eventsSql(sinceU, cursor, pageSize));
    let last = cursor;
    for (const r of page) {
      const [id, ts, u, line, host, usr, geo, cn] = r;
      if (typeof id !== 'string' || typeof ts !== 'string' || !TS.test(ts) || typeof line !== 'string') continue;
      rows.push([
        id, ts, Number(u), line.trim().replace(/\s+/g, ' '), typeof host === 'string' ? host : '',
        typeof usr === 'string' ? usr : '', typeof geo === 'string' && geo !== ':' ? geo : '',
        typeof cn === 'string' ? cn : '',
      ]);
      if (Number(u) > last) last = Number(u);
    }
    if (page.length < pageSize) break;
    // celá stránka v jedné sekundě → kurzor by se nepohnul; posun o sekundu (nereálný případ)
    cursor = last > cursor ? last : cursor + 1;
  }

  // ── sloučení podle distinct_id, deduplikace ────────────────
  let added = 0;
  let newVisits = 0;
  let maxU = data.lastU;
  let maxTs = '';
  const touched = new Set<string>();
  const seen = new Map<string, Set<string>>();
  for (const [id, ts, u, line, host, usr, geo, cn] of rows) {
    let v = data.visits[id];
    if (!v) {
      v = data.visits[id] = { day: '', tag: '', host: '', ev: [] };
      newVisits++;
    }
    if (!v.host && host) v.host = host;
    if (!v.user && usr) v.user = usr;
    if (!v.geo && geo) v.geo = geo;
    // řádky jdou podle času → zůstane poslední volba v přístupu
    if (cn === 'granted' || cn === 'denied' || cn === 'none') v.consent = cn;
    let s = seen.get(id);
    if (!s) seen.set(id, (s = new Set(v.ev.map(([t, l]) => `${t}|${l}`))));
    if (Number.isFinite(u) && u > maxU) maxU = u;
    if (ts > maxTs) maxTs = ts;
    if (s.has(`${ts}|${line}`)) continue;
    s.add(`${ts}|${line}`);
    v.ev.push([ts, line]);
    touched.add(id);
    added++;
  }

  // ── seřazení událostí, den přístupu ────────────────────────
  for (const id of touched) {
    const v = data.visits[id];
    // stabilní řazení: stejný čas zachová pořadí z PostHogu
    v.ev.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const day = v.ev[0][0].slice(0, 10);
    if (day !== v.day) {
      v.day = day;
      v.tag = ''; // nový den → nový štítek
    }
  }

  // ── štítky (A, B, … v rámci dne, podle prvního času) ──────
  const used = new Map<string, Set<string>>();
  const ordered = Object.values(data.visits).sort((a, b) => (a.ev[0][0] < b.ev[0][0] ? -1 : 1));
  for (const v of ordered) if (v.tag) (used.get(v.day) ?? used.set(v.day, new Set()).get(v.day)!).add(v.tag);
  for (const v of ordered) {
    if (v.tag) continue;
    const taken = used.get(v.day) ?? used.set(v.day, new Set()).get(v.day)!;
    for (const t of labelSeq()) {
      if (!taken.has(t)) {
        v.tag = t;
        taken.add(t);
        break;
      }
    }
  }

  // ── zpětná vazba (celá) ────────────────────────────────────
  onProgress?.('Stahuji zpětnou vazbu…');
  data.feedback = [];
  for (const r of await hogql(key, feedbackSql())) {
    const [ts, vk, rating, text, missing, email, about, mode, host] = r.map((x) => (typeof x === 'string' ? x : String(x ?? '')));
    if (!TS.test(ts)) continue;
    const n = Number(rating);
    data.feedback.push({ ts, visit: vk, rating: n >= 1 && n <= 5 ? n : null, text, missing, about, email, mode, host });
  }

  data.lastU = maxU;
  if (maxTs && maxTs.replace('T', ' ').slice(0, 16) > data.lastEvent) data.lastEvent = maxTs.replace('T', ' ').slice(0, 16);
  return { data, added, newVisits };
}
