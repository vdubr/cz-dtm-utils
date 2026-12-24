/**
 * Měření používání aplikace (PostHog Cloud EU) — které funkce se používají
 * a jak dlouho se s aplikací pracuje.
 *
 * Soukromí:
 * - bez souhlasu bez cookies a bez úložiště prohlížeče (`persistence: 'memory'`
 *   — každé načtení stránky je nový anonymní návštěvník); se souhlasem
 *   ze souhlasové lišty (`ui/consentBar.ts`, `state/measureConsent.ts`)
 *   anonymní ID prohlížeče v `localStorage` (12 měsíců) — rozpoznání
 *   vracejícího se uživatele, žádné `identify()` ani osobní údaje,
 * - každá událost nese `visit_id` (jedno načtení stránky) a `uid_persist`
 *   (trvalé ID ano / ne) — přehled `/analytics` podle nich skládá přístupy
 *   a uživatele,
 * - zpětná vazba (`ui/feedbackModal.ts`) jde jako odpověď průzkumu PostHog
 *   Surveys (`survey sent`, vlastní formulář — žádný widget PostHogu),
 * - bez autocapture, záznamu relací, heatmap a průzkumů — odesílají se jen
 *   události z katalogu níže s agregovanými vlastnostmi; nikdy názvy
 *   vlastních souborů, ID prvků, atributy ani údaje o parcelách. Jediná
 *   souřadnicová data jsou extent načtených dat (ohraničující obdélník,
 *   S-JTSK) u `file_load` (jen vlastní data, ne ukázky) — se souhlasem v celých
 *   metrech, bez něj zaokrouhlený na 1 km (`ext_prec`); žádné jednotlivé body
 *   ani geometrie,
 * - každá událost nese `consent` (`granted` / `denied` / `none` = bez volby)
 *   — volba ze souhlasové lišty pro statistiky a `/analytics`.
 *
 * Aktivní jen v produkčním buildu s klíčem projektu `VITE_POSTHOG_KEY`
 * (`.env.production`; klíč projektu je veřejný) a jen na produkčním hostu
 * z `VITE_POSTHOG_HOSTS` (ne Vercel preview, localhost ani e2e). Jinak je vše
 * no-op. PostHog se načítá líně, chyba měření aplikaci nikdy neovlivní.
 */
import type { PostHog } from 'posthog-js';
import { readConsent, writeConsent, type ConsentChoice } from './state/measureConsent.js';
import { FEEDBACK_Q, FEEDBACK_QUESTIONS, FEEDBACK_SURVEY_ID } from './feedbackSurvey.js';

const POSTHOG_HOST = 'https://eu.i.posthog.com';

export type View = '2d' | '3d';

/** Katalog událostí a jejich vlastností. */
export interface AnalyticsEvents {
  /** Aktivní čas (viditelná stránka) od posledního odeslání, v sekundách. */
  active_time: { seconds: number };
  /** Načtení vlastního souboru (bez názvu); `ExtentProps` = extent načtených dat v S-JTSK. */
  file_load: { mode: string; version: string; size: string } & Partial<ExtentProps>;
  /** Načtení ukázky z nabídky (název ukázky je veřejný, extent se neposílá). */
  sample_load: { sample: string; mode: string };
  mode_change: { mode: string };
  topology_check: { mode: string; result: 'ok' | 'warnings' | 'errors' };
  features_panel: { via: 'button' | 'map_click' };
  /** Klik na prvek v mapě — typ objektu z katalogu (např. `BudovaPlocha`), ne ID ani atributy. */
  map_feature_click: { view: View; type: string };
  measure: { view: View };
  basemap_change: { basemap: string };
  overlay_toggle: { overlay: string };
  kn_query: { view: View };
  /** Zapnutí SVG symbolů pro body ve 3D. */
  svg_symbols: Record<string, never>;
  /** Načtení terénu ČÚZK (DMR5G) ve 3D — přepínačem, nebo automaticky kvůli podkladu / překryvu. */
  terrain_load: { via: 'toggle' | 'basemap' | 'overlay' };
  /** Doba strávená ve 3D (od vstupu po odchod), v sekundách. */
  view_3d: { seconds: number };
  theme_change: { theme: 'light' | 'dark' };
  export_dxf: { mode: string; format: string; fill: boolean };
  /** Klik na odkaz autora (LinkedIn) v patičce panelu. */
  linkedin_click: Record<string, never>;
  /**
   * Soubor se nepodařilo načíst — bez názvu, obsahu i zprávy chyby. `stage`:
   * `read` = čtení / stažení, `parse` = neplatný soubor, `data` = nestáhla se
   * data verze souboru (síť), `render` = chyba zobrazení (aplikace).
   * `size` = velikostní třída, u ukázek `sample`.
   */
  file_error: { mode: string; size: string; stage: 'read' | 'parse' | 'data' | 'render' };
  /**
   * Soubor odmítnutý aplikací: formát nevydaného nástroje (`reason: 'tool'`,
   * `target` = jeho režim, např. `zxml`) nebo nepodporovaná verze datového
   * modelu (`reason: 'version'`, `target` = verze z hlavičky souboru).
   */
  file_rejected: { mode: string; reason: 'tool' | 'version'; target: string };
  /**
   * Posun / otočení / zoom mapy uživatelem — odesílá se dávkově s aktivním
   * časem: `count` = počet gest od posledního odeslání (gesto = souvislé
   * tažení nebo kolečko, pauza nad `MOVE_GESTURE_GAP_MS` začne nové).
   */
  map_move: { view: View; count: number };
  /** Zapnutí / vypnutí vrstvy (objektového typu z katalogu, např. `BudovaPlocha`) — ne ID. */
  layer_toggle: { type: string; visible: boolean; via: 'layers' | 'features' };
  /** Volba v souhlasové liště (anonymní ID prohlížeče). */
  consent: { choice: ConsentChoice };
  /** Otevření formuláře zpětné vazby. */
  feedback_open: { via: 'launcher' | 'map' | 'consent' | 'about' };
}

/**
 * Extent načtených dat (ohraničující obdélník) v S-JTSK: se souhlasem v celých
 * metrech (`ext_prec: 'm'`), bez něj zaokrouhlený na 1 km směrem ven
 * (`ext_prec: 'km'`, data leží vždy uvnitř).
 */
export interface ExtentProps {
  min_x: number;
  min_y: number;
  max_x: number;
  max_y: number;
  ext_prec: 'm' | 'km';
}

const KM = 1000;

/**
 * Extent z OpenLayers (`[minX, minY, maxX, maxY]`) → vlastnosti události; bez
 * extentu `{}`. `coarse` = zaokrouhlit na 1 km (uživatel nepovolil anonymní ID).
 */
export function extentProps(extent: readonly number[] | undefined, coarse = false): Partial<ExtentProps> {
  if (!extent || extent.length < 4 || !extent.every((v) => Number.isFinite(v))) return {};
  if (coarse) {
    return {
      min_x: Math.floor(extent[0]! / KM) * KM,
      min_y: Math.floor(extent[1]! / KM) * KM,
      max_x: Math.ceil(extent[2]! / KM) * KM,
      max_y: Math.ceil(extent[3]! / KM) * KM,
      ext_prec: 'km',
    };
  }
  return {
    min_x: Math.round(extent[0]!),
    min_y: Math.round(extent[1]!),
    max_x: Math.round(extent[2]!),
    max_y: Math.round(extent[3]!),
    ext_prec: 'm',
  };
}

type EventName = keyof AnalyticsEvents;
type Pending = [EventName, Record<string, unknown>, boolean];

let client: PostHog | null = null;
let enabled = false;
const pending: Pending[] = [];
/** Volání klienta čekající na načtení PostHogu (souhlas). */
const pendingCalls: ((ph: PostHog) => void)[] = [];
/** Klient po načtení PostHogu, `null` = načtení selhalo (blokátor, síť). */
let resolveReady: (ph: PostHog | null) => void = () => {};
const clientReady = new Promise<PostHog | null>((r) => {
  resolveReady = r;
});
/** Jak dlouho čekat na načtení PostHogu při odeslání zpětné vazby. */
const READY_TIMEOUT_MS = 10_000;

/** Identifikátor tohoto načtení stránky (přístupu) — u všech událostí jako `visit_id`. */
const VISIT_ID = (() => {
  try {
    return crypto.randomUUID();
  } catch {
    return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
  }
})();

/** PostHog se měl načíst, ale nenačetl (blokátor reklam, síť). */
let loadFailed = false;

/** Měření je v tomto prostředí zapnuté, ale PostHog se nepodařilo načíst? */
export function isMeasuringBlocked(): boolean {
  return loadFailed;
}

/** Měří se v tomto prostředí (produkční host, nebo testovací režim e2e)? */
export function isMeasuring(): boolean {
  return enabled;
}

/** Zavolá `fn` s klientem PostHogu hned, nebo po jeho načtení. */
function withClient(fn: (ph: PostHog) => void): void {
  if (!enabled) return;
  if (client) {
    try {
      fn(client);
    } catch {
      // měření nesmí rozbít aplikaci
    }
  } else pendingCalls.push(fn);
}

/** Smaže stav PostHogu z `localStorage` (anonymní ID) — při odvolání souhlasu. */
function clearStoredId(): void {
  try {
    for (const k of Object.keys(localStorage)) if (k.startsWith('ph_')) localStorage.removeItem(k);
  } catch {
    // úložiště není k dispozici
  }
}

/**
 * Uloží volbu ze souhlasové lišty a hned ji uplatní: souhlas = anonymní ID
 * v `localStorage` (přepnutí persistence bez nové inicializace), odvolání =
 * nové anonymní ID jen v paměti a smazání uloženého.
 */
export function applyConsent(choice: ConsentChoice): void {
  writeConsent(choice);
  withClient((ph) => {
    if (choice === 'granted') {
      ph.set_config({ persistence: 'localStorage' });
      ph.register({ uid_persist: true, consent: choice });
    } else {
      ph.reset();
      ph.set_config({ persistence: 'memory' });
      clearStoredId();
      ph.register({ uid_persist: false, consent: choice });
    }
  });
  track('consent', { choice });
}


export interface FeedbackAnswers {
  /** Hodnocení 1–5, `null` = nevyplněno. */
  rating: number | null;
  text: string;
  missing: string;
  /** Kdo jsem a k čemu prohlížečku používám (nepovinné). */
  about: string;
  email: string;
  /** Kontext: nástroj, verze aplikace, pohled. */
  mode: string;
  view: View;
}

/**
 * Odešle zpětnou vazbu jako odpověď průzkumu (`survey sent`). Počká na
 * načtení PostHogu (nejvýš `READY_TIMEOUT_MS`); PostHog pak událost frontuje
 * a při výpadku sítě opakuje. `false` = neodeslalo se — neměří se (preview,
 * localhost), nebo se PostHog nenačetl (blokátor, síť); formulář to ukáže
 * a odpověď nezahodí.
 */
export async function sendFeedback(a: FeedbackAnswers): Promise<boolean> {
  if (!enabled) return false;
  const ph = await Promise.race([
    clientReady,
    new Promise<null>((r) => setTimeout(() => r(null), READY_TIMEOUT_MS)),
  ]);
  if (!ph) return false;
  const values: Record<keyof typeof FEEDBACK_Q, string> = {
    rating: a.rating === null ? '' : String(a.rating),
    text: a.text.trim(),
    missing: a.missing.trim(),
    about: a.about.trim(),
    email: a.email.trim(),
  };
  const props: Record<string, unknown> = {
    $survey_id: FEEDBACK_SURVEY_ID,
    $survey_questions: FEEDBACK_QUESTIONS.map((q) => ({ id: FEEDBACK_Q[q.field], question: q.question, response: values[q.field] || null })),
    $survey_completed: true,
    mode: a.mode,
    view: a.view,
    app_version: typeof __COMMIT_HASH__ === 'string' ? __COMMIT_HASH__ : '',
  };
  for (const q of FEEDBACK_QUESTIONS) {
    const v = values[q.field];
    if (v) props[`$survey_response_${FEEDBACK_Q[q.field]}`] = q.field === 'rating' ? Number(v) : v;
  }
  try {
    ph.capture('survey sent', props);
    return true;
  } catch {
    return false;
  }
}

/** Velikost souboru jako hrubé pásmo (ne přesná hodnota). */
export function sizeBucket(bytes: number): string {
  const mb = bytes / 1_048_576;
  if (mb < 1) return '<1 MB';
  if (mb < 10) return '1–10 MB';
  if (mb < 50) return '10–50 MB';
  return '50+ MB';
}

/** Má se v tomto prostředí měřit? */
export function shouldEnableAnalytics(env: {
  prod: boolean;
  key: string | undefined;
  /** Povolené hosty oddělené čárkou (produkce). */
  hosts: string | undefined;
  hostname: string;
  webdriver: boolean;
}): boolean {
  if (!env.prod || !env.key || env.webdriver) return false;
  const hosts = (env.hosts ?? '').split(',').map((h) => h.trim()).filter(Boolean);
  return hosts.includes(env.hostname);
}

/** Zaznamená událost z katalogu (no-op, když se neměří). */
export function track<E extends EventName>(event: E, props: AnalyticsEvents[E], beacon = false): void {
  if (!enabled) return;
  try {
    if (client) client.capture(event, { ...props }, beacon ? { transport: 'sendBeacon' } : undefined);
    else pending.push([event, { ...props }, beacon]);
  } catch {
    // měření nesmí rozbít aplikaci
  }
}

// ── Aktivní čas a doba ve 3D ────────────────────────────────────────────────

let activeSince: number | null = null;
let activeMs = 0;
let view3dSince: number | null = null;
let view3dMs = 0;

function now(): number {
  return performance.now();
}

/** Odešle nashromážděný aktivní čas (a rozpracovanou dobu ve 3D). */
function flushTime(): void {
  if (activeSince !== null) {
    activeMs += now() - activeSince;
    activeSince = null;
  }
  if (view3dSince !== null) {
    view3dMs += now() - view3dSince;
    view3dSince = null;
  }
  if (activeMs >= 1000) track('active_time', { seconds: Math.round(activeMs / 1000) }, true);
  if (view3dMs >= 1000) track('view_3d', { seconds: Math.round(view3dMs / 1000) }, true);
  flushMoves();
  activeMs = 0;
  view3dMs = 0;
}

let in3d = false;

// ── Posun mapy (dávkově) ────────────────────────────────────────────────────

/** Pauza mezi dvěma událostmi pohybu, po které začíná nové gesto (ms). */
const MOVE_GESTURE_GAP_MS = 800;
const moveCount: Record<View, number> = { '2d': 0, '3d': 0 };
const lastMove: Record<View, number> = { '2d': -Infinity, '3d': -Infinity };

/**
 * Pohyb mapy uživatelem (tažení, kolečko, pinch) — volat z posluchačů vstupu,
 * klidně při každém pohybu myši: souvislá série se počítá jako jedno gesto.
 * Odesílá se dávkově (`map_move`) spolu s aktivním časem.
 */
export function trackMapMove(view: View): void {
  if (!enabled) return;
  const t = now();
  if (t - lastMove[view] > MOVE_GESTURE_GAP_MS) moveCount[view]++;
  lastMove[view] = t;
}

function flushMoves(): void {
  for (const view of ['2d', '3d'] as const) {
    if (moveCount[view] > 0) track('map_move', { view, count: moveCount[view] }, true);
    moveCount[view] = 0;
  }
}

/** Přepnutí 2D ↔ 3D — doba ve 3D se odešle při odchodu ze 3D. */
export function trackViewMode(is3d: boolean): void {
  if (is3d === in3d) return;
  in3d = is3d;
  if (is3d) {
    view3dSince = document.visibilityState === 'visible' ? now() : null;
    return;
  }
  if (view3dSince !== null) view3dMs += now() - view3dSince;
  view3dSince = null;
  if (view3dMs >= 1000) track('view_3d', { seconds: Math.round(view3dMs / 1000) });
  view3dMs = 0;
}

function onVisibility(): void {
  if (document.visibilityState === 'visible') {
    activeSince = now();
    if (in3d) view3dSince = now();
  } else {
    flushTime();
  }
}

/**
 * Testovací režim e2e (jen vývojový server): `localStorage['cz-dtm:analytics-test'] = '1'`
 * zapne měření s testovacím klíčem — požadavky na PostHog zachytí test
 * (`page.route`), nic nejde do produkčního projektu.
 */
function e2eTestMode(): boolean {
  if (!import.meta.env.DEV) return false;
  try {
    return localStorage.getItem('cz-dtm:analytics-test') === '1';
  } catch {
    return false;
  }
}

/** Spustí měření (volá se jednou při startu aplikace). */
export function initAnalytics(): void {
  const testMode = e2eTestMode();
  // Vite dosazuje jen zápis s tečkou (ne `env['…']`).
  const key = testMode ? 'phc_e2e_test' : import.meta.env.VITE_POSTHOG_KEY;
  if (
    !testMode &&
    !shouldEnableAnalytics({
      prod: import.meta.env.PROD,
      key,
      hosts: import.meta.env.VITE_POSTHOG_HOSTS,
      hostname: location.hostname,
      webdriver: navigator.webdriver === true,
    })
  ) {
    return;
  }
  enabled = true;
  if (document.visibilityState === 'visible') activeSince = now();
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pagehide', flushTime);

  import('posthog-js')
    .then(({ default: posthog }) => {
      const granted = readConsent() === 'granted';
      // Bez platného souhlasu (i po vypršení 12 měsíců) nesmí zůstat staré ID.
      if (!granted) clearStoredId();
      posthog.init(key!, {
        api_host: POSTHOG_HOST,
        // Bez souhlasu jen v paměti (každé načtení = nový anonymní návštěvník),
        // se souhlasem anonymní ID v localStorage (bez cookie).
        persistence: granted ? 'localStorage' : 'memory',
        person_profiles: 'never',
        // e2e běží v headless prohlížeči, který PostHog jinak odfiltruje jako bota.
        ...(testMode ? { opt_out_useragent_filter: true, request_batching: false, disable_compression: true } : {}),
        // Jen vlastní události z katalogu (+ zobrazení stránky).
        autocapture: false,
        capture_pageview: true,
        capture_pageleave: false,
        rageclick: false,
        capture_dead_clicks: false,
        capture_heatmaps: false,
        capture_exceptions: false,
        capture_performance: false,
        disable_session_recording: true,
        disable_surveys: true,
        disable_product_tours: true,
        disable_conversations: true,
        disable_web_experiments: true,
        disable_external_dependency_loading: true,
        advanced_disable_flags: true,
        mask_personal_data_properties: true,
        // `visit_id` jen pro tuto stránku — ne jako trvalá super vlastnost:
        // ta by se se souhlasem uložila do localStorage sdíleného záložkami
        // a po návratu do záložky (bfcache) by se přístupy slily.
        before_send: (ev) => {
          if (ev) ev.properties = { ...ev.properties, visit_id: VISIT_ID };
          return ev;
        },
      });
      posthog.register({ uid_persist: granted, consent: readConsent() ?? 'none' });
      client = posthog;
      resolveReady(posthog);
      for (const fn of pendingCalls.splice(0)) fn(posthog);
      for (const [event, props, beacon] of pending.splice(0)) {
        posthog.capture(event, props, beacon ? { transport: 'sendBeacon' } : undefined);
      }
    })
    .catch(() => {
      resolveReady(null);
      loadFailed = true;
      enabled = false;
      pending.length = 0;
      pendingCalls.length = 0;
    });
}
