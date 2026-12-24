// @ts-check
import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import eslintConfigPrettier from 'eslint-config-prettier';
import globals from 'globals';

// ── Směr závislostí ve vieweru (jvf_viewer/src) ─────────────────────────────
// Vrstvy zdola nahoru: util → state → style → map / viewer3d → view → ui → app → main.ts.
// `app/` propojuje aplikaci (přestavba po změně projektů, výběr v mapě,
// tlačítka v hlavičce) — smí vše kromě main.ts; importuje ho jen main.ts.
// `style/` je vzhled prvku nezávislý na vykreslování (sdílí ho 2D i 3D) —
// smí jen state/ a util/. `view/` propisuje stav do obou zobrazení
// (synchronizace, zvýraznění) — smí map/ i viewer3d/, nesmí ui/; ui/ a main.ts ho smí.
// `analytics.ts` a `feedbackSurvey.ts` jsou průřezové (smí je importovat
// kdokoli, samy importují jen `state/`). Hlídá vestavěné `no-restricted-imports`
// (regex na relativní cestu importu); cykly hlídá `npm run lint:cycles` (madge).
// Viz CLAUDE.md „Směr závislostí ve vieweru" a zadání
// tasks/stav-zobrazeni-a-smer-zavislosti (R7–R9).
const VIEWER = 'jvf_viewer/src';

/** Zákaz importu z `../<složka>/…` (z podsložky `src/`). */
function denyDirs(dirs, why) {
  return { regex: `^\\.\\./(${dirs.join('|')})/`, message: why };
}
const DENY_MAIN = {
  regex: '^\\.\\./main(\\.js)?$',
  message: 'main.ts je vstupní bod — nic ho neimportuje.',
};
/**
 * Zákaz importu ze sousední vrstvy `../<dir>/…` kromě vyjmenovaných modulů
 * (zmrazené výjimky map ↔ viewer3d, R8 — nové páry se nepovolují).
 */
function denyDirExcept(dir, allowed, why) {
  const allow = allowed.length > 0 ? `(?!(${allowed.join('|')})\\.js$)` : '';
  return { regex: `^\\.\\./${dir}/${allow}`, message: why };
}
const restrict = (...patterns) => ({ 'no-restricted-imports': ['error', { patterns }] });

const MSG_STATE = 'state/ je spodní vrstva — smí importovat jen util/, jvf-* a průřezové analytics / feedbackSurvey.';
const MSG_UTIL = 'util/ je nejspodnější vrstva — neimportuje nic z aplikace.';
const MSG_STYLE = 'style/ je vzhled nezávislý na vykreslování — smí importovat jen state/, util/ a jvf-*; 2D patří do map/, 3D do viewer3d/.';
const MSG_UP = 'map/ a viewer3d/ neimportují z ui/ ani view/ — stav patří do state/, ovládání do ui/, propisování do obou zobrazení do view/.';
const MSG_VIEW = 'view/ je pod ui/ — neimportuje z ui/; ovládání patří do ui/, stav do state/.';
const MSG_APP = 'app/ je propojení aplikace nad ui/ — importuje ho jen main.ts.';
const DENY_APP = denyDirs(['app'], MSG_APP);
const MSG_MAP_3D = 'Nová vazba map → viewer3d není povolená (R8); sdílenou logiku dát do neutrálního modulu.';
const MSG_3D_MAP = 'Nová vazba viewer3d → map není povolená (R8); sdílený vzhled / matematiku dát do neutrálního modulu.';

/**
 * Zmrazené výjimky R8 (stav k zadání stav-zobrazeni-a-smer-zavislosti):
 * soubor → moduly sousední vrstvy, které smí importovat. Vzhled prvku
 * (`ResolvedStyle`, `MAX_SYMBOL_PX`, barvy změn, metriky značek v linii)
 * bere 3D ze `style/`
 * (zadání rozdeleni-velkych-modulu #26).
 */
const MAP_TO_3D = {
  'map/measure.ts': ['measure3d'],
  'map/parcelQuery.ts': ['quickClick', 'picking3d', 'sceneProjection', 'parcel3d'],
};
const VIEWER3D_TO_MAP = {
  'viewer3d/basemapTexture.ts': ['cuzk'],
  'viewer3d/measure3d.ts': ['measureMath'],
};

const layerRules = [
  {
    files: [`${VIEWER}/util/**`],
    rules: restrict(denyDirs(['ui', 'view', 'map', 'viewer3d', 'style', 'state'], MSG_UTIL), DENY_MAIN, DENY_APP),
  },
  {
    files: [`${VIEWER}/state/**`],
    rules: restrict(denyDirs(['ui', 'view', 'map', 'viewer3d', 'style'], MSG_STATE), DENY_MAIN, DENY_APP),
  },
  {
    files: [`${VIEWER}/style/**`],
    rules: restrict(denyDirs(['ui', 'view', 'map', 'viewer3d'], MSG_STYLE), DENY_MAIN, DENY_APP),
  },
  {
    files: [`${VIEWER}/map/**`],
    rules: restrict(denyDirs(['ui', 'view'], MSG_UP), DENY_MAIN, DENY_APP, denyDirExcept('viewer3d', [], MSG_MAP_3D)),
  },
  ...Object.entries(MAP_TO_3D).map(([file, allowed]) => ({
    files: [`${VIEWER}/${file}`],
    rules: restrict(denyDirs(['ui', 'view'], MSG_UP), DENY_MAIN, DENY_APP, denyDirExcept('viewer3d', allowed, MSG_MAP_3D)),
  })),
  {
    files: [`${VIEWER}/viewer3d/**`],
    rules: restrict(denyDirs(['ui', 'view'], MSG_UP), DENY_MAIN, DENY_APP, denyDirExcept('map', [], MSG_3D_MAP)),
  },
  ...Object.entries(VIEWER3D_TO_MAP).map(([file, allowed]) => ({
    files: [`${VIEWER}/${file}`],
    rules: restrict(denyDirs(['ui', 'view'], MSG_UP), DENY_MAIN, DENY_APP, denyDirExcept('map', allowed, MSG_3D_MAP)),
  })),
  {
    files: [`${VIEWER}/view/**`],
    rules: restrict(denyDirs(['ui'], MSG_VIEW), DENY_MAIN, DENY_APP),
  },
  {
    files: [`${VIEWER}/ui/**`],
    rules: restrict(DENY_MAIN, DENY_APP),
  },
  {
    files: [`${VIEWER}/app/**`],
    rules: restrict(DENY_MAIN),
  },
  {
    // Průřezové moduly: samy importují jen state/ (a jeden druhý).
    files: [`${VIEWER}/analytics.ts`, `${VIEWER}/feedbackSurvey.ts`],
    rules: restrict(
      {
        regex: '^\\./(?!state/)[^/]+/',
        message: 'analytics / feedbackSurvey jsou průřezové — smí importovat jen state/.',
      },
      { regex: '^\\./main(\\.js)?$', message: DENY_MAIN.message },
    ),
  },
];

export default tseslint.config(
  {
    ignores: [
      '**/dist/**',
      '**/node_modules/**',
      '**/.vercel/**',
      '**/.history/**',
      '**/coverage/**',
      'jvf_parser/docs/**',
      'jvf_parser/samples/**',
      'jvf_viewer/test-files/**',
      '**/*.d.ts',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    languageOptions: {
      globals: {
        ...globals.node,
        ...globals.browser,
      },
    },
    rules: {
      // Codebase používá `_`-prefixed nepoužité parametry záměrně (destructuring, callbacky).
      '@typescript-eslint/no-unused-vars': [
        'warn',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      // Doménový kód často pracuje s `any` při parsování XML/GML — degradováno na warning.
      '@typescript-eslint/no-explicit-any': 'warn',
    },
  },
  ...layerRules,
  // Prettier musí být poslední — vypíná formátovací pravidla, která by kolidovala s Prettier.
  eslintConfigPrettier,
);
