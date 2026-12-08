import { defineConfig, type Connect, type Plugin } from 'vite';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { aboutPage } from './aboutPage';
import { APP_MODE_IDS, normalizeAppModeId, type AppModeId } from './src/state/appModeIds';

/**
 * Interní přehled používání `/analytics` = samostatná stránka `analytics.html`
 * (vlastní bundle, bez měření vieweru). Na Vercelu ji obslouží přepis ve
 * `vercel.json`, tady stejné přepsání cesty pro `vite dev` a `vite preview`.
 */
const analyticsRewrite: Connect.NextHandleFunction = (req, _res, next) => {
  if (req.url && /^\/analytics\/?(?:[?#]|$)/.test(req.url)) req.url = req.url.replace(/^\/analytics\/?/, '/analytics.html');
  next();
};
const analyticsPage: Plugin = {
  name: 'analytics-page-rewrite',
  configureServer: (server) => void server.middlewares.use(analyticsRewrite),
  configurePreviewServer: (server) => void server.middlewares.use(analyticsRewrite),
};

const commitHash = execSync('git rev-parse --short HEAD').toString().trim();
const buildTime = new Date().toISOString();

/**
 * Produkční build = vydaná verze: Vercel produkce (větev `main`), lokálně
 * `VITE_RELEASE_BUILD=1`. Má jen vydané nástroje a historie verzí v O aplikaci
 * nevypisuje `[Unreleased]`. Preview, lokální vývoj a testy mají vše.
 */
const releaseBuild = process.env['VERCEL_ENV'] === 'production' || process.env['VITE_RELEASE_BUILD'] === '1';

/**
 * Nástroje (režimy aplikace) zapnuté v buildu. Vydané JVF a ŽXML (data
 * Správy železnic); UDM je hotové, ale nevydané. Ručně přepsat:
 * `VITE_APP_MODES=jvf,udm`. Vydání dalšího nástroje = přidat ho do
 * `RELEASED_APP_MODES`.
 */
const RELEASED_APP_MODES: AppModeId[] = ['jvf', 'zxml'];
const ALL_APP_MODES: AppModeId[] = [...APP_MODE_IDS];
/** `VITE_APP_MODES` — starší id (`jzm`) převede, na neznámé id build skončí chybou. */
function parseAppModes(raw: string): AppModeId[] {
  return raw.split(',').map((m) => m.trim()).filter(Boolean).map((m) => {
    const id = normalizeAppModeId(m);
    if (!id) throw new Error(`VITE_APP_MODES: neznámý nástroj „${m}" (známé: ${APP_MODE_IDS.join(', ')})`);
    return id;
  });
}
const appModes = process.env['VITE_APP_MODES']
  ? parseAppModes(process.env['VITE_APP_MODES'])
  : releaseBuild
    ? RELEASED_APP_MODES
    : ALL_APP_MODES;

/** Konstanty buildu — sdílí je aplikace i generátor stránky `/about`. */
const define = {
  __COMMIT_HASH__: JSON.stringify(commitHash),
  __BUILD_TIME__: JSON.stringify(buildTime),
  __APP_MODES__: JSON.stringify(appModes),
  __RELEASE_BUILD__: JSON.stringify(releaseBuild),
};

export default defineConfig({
  define,
  // Nástroje na kořeni domény: / (JVF), /udm, /zxml (vercel.json přepisy).
  base: '/',
  optimizeDeps: {
    include: ['ol', 'proj4', 'three'],
    exclude: ['jvf-parser', 'jvf-cad', 'geotiff'],
  },
  plugins: [analyticsPage, aboutPage(define)],
  build: {
    target: 'es2022',
    sourcemap: true,
    rollupOptions: {
      input: {
        main: fileURLToPath(new URL('./index.html', import.meta.url)),
        analytics: fileURLToPath(new URL('./analytics.html', import.meta.url)),
      },
    },
  },
  resolve: {
    alias: {},
  },
  server: {
    proxy: {
      '/proxy/wms-zm': {
        target: 'https://geoportal.cuzk.cz',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy\/wms-zm/, '/WMS_ZM/WMService.aspx'),
        headers: {
          Referer: 'https://geoportal.cuzk.cz/',
        },
      },
      '/proxy/wms-ortofoto': {
        target: 'https://geoportal.cuzk.cz',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/proxy\/wms-ortofoto/, '/WMS_ORTOFOTO/WMService.aspx'),
        headers: {
          Referer: 'https://geoportal.cuzk.cz/',
        },
      },
      // Dev-only proxy pro ČÚZK DMR5G ImageServer — v produkci běží Vercel
      // edge funkce `/api/dmr5g` (api/dmr5g.ts). Tohle slouží pro `vite dev`,
      // kde serverless funkce nejsou k dispozici.
      '/api/dmr5g': {
        target: 'https://ags.cuzk.cz',
        changeOrigin: true,
        rewrite: (urlPath) => {
          // urlPath vypadá jako "/api/dmr5g?bbox=...&size=..."
          const qs = urlPath.includes('?') ? urlPath.slice(urlPath.indexOf('?') + 1) : '';
          const sp = new URLSearchParams(qs);
          // Injektuj fixní ArcGIS parametry, aby klient musel posílat jen bbox+size
          sp.set('bboxSR', '5514');
          sp.set('imageSR', '5514');
          sp.set('format', 'tiff');
          sp.set('pixelType', 'F32');
          sp.set('f', 'image');
          sp.set('interpolation', 'RSP_BilinearInterpolation');
          sp.set('noData', '-9999');
          return `/arcgis/rest/services/3D/dmr5g/ImageServer/exportImage?${sp.toString()}`;
        },
        headers: {
          Referer: 'https://ags.cuzk.cz/',
        },
      },
    },
  },
});
