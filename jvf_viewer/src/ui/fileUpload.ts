import {
  parseJvfDtm,
  isSupportedVersion,
  isErrorProtocolXml,
  parseErrorProtocol,
  allSupportedVersions,
  formatVersionLabel,
} from 'jvf-parser';
import type { JvfDtm, ErrorProtocol } from 'jvf-parser';
import { getActiveVersion, setActiveVersion } from '../state/activeVersion.js';
import { ensureVersionData } from '../state/versionData.js';
import { showConfirm } from './confirmModal.js';
import { ensureAppModeForFile } from './appModeSwitch.js';
import { getAppMode } from '../state/appMode.js';
import { getProjects } from '../state/projects.js';
import { extentProps, sizeBucket, track } from '../analytics.js';
import { readConsent } from '../state/measureConsent.js';
import { projectExtents } from '../state/projectExtents.js';
import { escapeHtml } from '../util/text.js';
import { timed } from '../util/perf.js';

/**
 * Validace verze souboru (1.5.0.1+ chování):
 *   - shoda s aktivní verzí → načíst,
 *   - jiná **podporovaná** verze → **auto-přepnout** aktivní verzi na verzi
 *     souboru a načíst (`setActiveVersion`),
 *   - nedeklarovaná verze → tolerovat (router parseru ji vyřešil strukturně),
 *   - **nepodporovaná** verze → blokující modal a `false` (soubor se nenačte).
 *
 * `data.verze` je id vyřešené routerem (neznámou verzi JVF odhadne podle
 * struktury) — o odmítnutí čistého JVF proto rozhoduje surová hlavička
 * `verzeJvfDtm`. U dialektů (UDM, ŽXML) router neznámou verzi mapuje na
 * nejnovější verzi dialektu a soubor se načte.
 */
async function validateFileVersion(data: JvfDtm, sourceLabel: string): Promise<boolean> {
  const declared = data.verzeJvfDtm?.trim() ?? '';
  const fileVersion =
    !data.dialect && declared !== '' && !isSupportedVersion(declared) ? declared : data.verze.trim();
  const activeVersion = getActiveVersion();

  if (fileVersion === activeVersion) return true;

  // Podporovaná verze odlišná od aktivní → přepnout aplikaci na verzi souboru.
  if (fileVersion !== '' && isSupportedVersion(fileVersion)) {
    setActiveVersion(fileVersion);
    return true;
  }

  // Nedeklarovaná verze — parser router si poradil (strukturní sniff), načteme.
  if (fileVersion === '') return true;

  // Nepodporovaná verze → blokující modal.
  track('file_rejected', { mode: getAppMode(), reason: 'version', target: fileVersion });
  await showConfirm({
    title: 'Nepodporovaná verze datového modelu',
    bodyHtml: `
      <p>
        Soubor <strong>${escapeHtml(sourceLabel)}</strong> deklaruje verzi
        <strong>${escapeHtml(formatVersionLabel(fileVersion))}</strong>, kterou
        aplikace zatím nepodporuje.
      </p>
      <p>
        Podporované verze: <strong>${allSupportedVersions()
          .map(formatVersionLabel)
          .join(', ')}</strong>.
      </p>
    `,
    buttons: [{ label: 'Rozumím', variant: 'primary' }],
  });

  return false;
}

/**
 * Extent právě načtených dat pro měření — `rebuildAll()` ho spočítá už v
 * `onLoad`, takže je k dispozici hned po `ingestXml`. Bez extentu (např. data
 * bez geometrií) `{}`.
 */
function loadedExtent(data: JvfDtm): ReturnType<typeof extentProps> {
  const project = getProjects().find((p) => p.dtm === data);
  // Bez povoleného anonymního ID jen zaokrouhleně na 1 km (souhlasová lišta).
  return extentProps(project ? projectExtents.get(project.id) : undefined, readConsent() !== 'granted');
}

/** Přidat soubor k načteným projektům, nebo jimi nahradit všechny načtené. */
export type AddMode = 'add' | 'replace';

/**
 * Před načtením souboru / ukázky: soubor se stejným názvem už je načtený →
 * upozornit a nenačíst (`null`); jsou-li načtené jiné projekty a režim není
 * daný (`preset`), zeptat se „Přidat / Nahradit" (zavření = `null`).
 */
async function chooseAddMode(name: string, preset: AddMode | undefined): Promise<AddMode | null> {
  const projects = getProjects();
  if (projects.some((p) => p.nazev === name)) {
    await showConfirm({
      title: 'Soubor už je načtený',
      bodyHtml: `<p>Soubor <strong>${escapeHtml(name)}</strong> je v aplikaci už načtený — znovu se nepřidá.</p>`,
      buttons: [{ label: 'Rozumím', variant: 'primary' }],
    });
    return null;
  }
  if (preset || projects.length === 0) return preset ?? 'add';
  const loaded = projects.length === 1
    ? `je načtený projekt <strong>${escapeHtml(projects[0]!.nazev)}</strong>`
    : `je načteno ${projects.length} projektů`;
  const choice = await showConfirm({
    title: 'Přidat, nebo nahradit?',
    bodyHtml: `<p>V aplikaci ${loaded}. Přidat soubor <strong>${escapeHtml(name)}</strong> jako další projekt, nebo jím načtená data nahradit?</p>`,
    buttons: [{ label: 'Nahradit' }, { label: 'Přidat', variant: 'primary' }],
  });
  return choice === 'Přidat' ? 'add' : choice === 'Nahradit' ? 'replace' : null;
}

/**
 * Callback po úspěšném parsování — dostává název souboru (nový projekt)
 * a režim: `replace` = načtená data nahradit (smaže je až volající, aby šlo
 * při chybě zobrazení vrátit původní projekty), `add` = přidat.
 */
export type JvfLoadCallback = (data: JvfDtm, fileName: string, mode: AddMode) => void;

/** Callback pro protokol chyb (ServisJVFDTM) — zobrazí se jako report, ne data. */
export type JvfErrorProtocolCallback = (proto: ErrorProtocol, fileName: string) => void;

/**
 * Fáze, ve které načtení selhalo (R1): `read` = soubor nejde přečíst / stáhnout,
 * `parse` = neplatný soubor (vše do úspěšného návratu parseru včetně),
 * `data` = soubor je v pořádku, ale nepodařilo se stáhnout data jeho verze
 * (katalog, číselníky, vzhled — síť), `render` = soubor je v pořádku, ale
 * nepodařilo se ho zobrazit (chyba aplikace).
 */
type LoadStage = 'read' | 'parse' | 'data' | 'render';

/** Chyba načtení s fází — původní výjimka je v `cause`. */
class LoadError extends Error {
  constructor(readonly stage: Exclude<LoadStage, 'read'>, cause: unknown) {
    super(errorMessage(cause), { cause });
    this.name = 'LoadError';
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Spustí `fn` a její výjimku označí fází `stage`. */
function inStage<T>(stage: Exclude<LoadStage, 'read'>, fn: () => T): T {
  try {
    return fn();
  } catch (err) {
    throw new LoadError(stage, err);
  }
}

/** Počká na data verze souboru; selhání (síť) je fáze `data`. */
async function ensureFileVersionData(data: JvfDtm): Promise<void> {
  try {
    await ensureVersionData(data.verze);
  } catch (err) {
    throw new LoadError('data', err);
  }
}

/**
 * Ohlásí neúspěšné načtení souboru / ukázky: událost `file_error` (bez názvu
 * souboru i zprávy chyby — ta může obsahovat úryvky ze souboru) a hláška
 * podle fáze. Fáze se bere z `LoadError`, jinak `fallback`. Vrací se až po
 * zavření hlášky, aby se hlášky dávky souborů nepřekrývaly.
 */
async function reportLoadError(
  name: string,
  err: unknown,
  size: string,
  fallback: LoadStage,
): Promise<void> {
  console.error(`Soubor „${name}“ se nepodařilo načíst:`, err);
  const stage = err instanceof LoadError ? err.stage : fallback;
  track('file_error', { mode: getAppMode(), size, stage });
  const file = `<strong>${escapeHtml(name)}</strong>`;
  const detail = escapeHtml(errorMessage(err));
  const [title, bodyHtml] =
    stage === 'read'
      ? ['Soubor se nepodařilo přečíst', `<p>Soubor ${file} se nepodařilo přečíst.</p><p>Podrobnosti: ${detail}</p>`]
      : stage === 'parse'
        ? [
            'Neplatný soubor',
            `<p>Soubor ${file} se nepodařilo načíst. Zkontrolujte, že jde o platný JVF DTM soubor.</p>` +
              `<p>Podrobnosti: ${detail}</p>`,
          ]
        : stage === 'data'
          ? ['Data verze se nepodařilo načíst', `<p>Soubor ${file} je v pořádku, ale nezobrazil se. ${detail}</p>`]
          : [
            'Soubor se nepodařilo zobrazit',
            `<p>Soubor ${file} se podařilo přečíst, ale nepodařilo se ho zobrazit. Jde o chybu aplikace — ${detail}</p>`,
          ];
  await showConfirm({ title, bodyHtml, buttons: [{ label: 'Rozumím', variant: 'primary' }] });
}

/**
 * Zpracuje načtené XML — jediný postup pro lokální soubor i ukázku:
 * protokol chyb → report; jinak přidat / nahradit, parser, režim aplikace,
 * verze a teprve pak předání dat (`onLoad` s režimem — u „Nahradit" smaže
 * načtená data až on, vratně). Vrací použitý
 * režim, nebo `null` (data se nenačetla). Výjimky propouští volajícímu jako
 * `LoadError` s fází: parser = `parse`, zobrazení (`onLoad`) = `render`.
 */
async function ingestXml(
  xml: string,
  name: string,
  mode: AddMode | undefined,
  onLoad: JvfLoadCallback,
  onErrorProtocol?: JvfErrorProtocolCallback,
): Promise<{ mode: AddMode; data: JvfDtm } | null> {
  // Protokol chyb (ServisJVFDTM) není mapová data — zobraz jako report.
  if (onErrorProtocol && isErrorProtocolXml(xml)) {
    const proto = inStage('parse', () => parseErrorProtocol(xml));
    inStage('render', () => onErrorProtocol(proto, name));
    return null;
  }
  const chosen = await chooseAddMode(name, mode);
  if (!chosen) return null;
  const data = inStage('parse', () => timed('parse', () => parseJvfDtm(xml)));
  // Data verze souboru (katalog, číselníky, vzhled) stahuje parser až teď —
  // dřív, než soubor přepne aktivní verzi a než se cokoli vykreslí.
  await ensureFileVersionData(data);
  // Soubor jiného režimu (UDM v JVF a naopak) → nabídnout přepnutí.
  if (!(await ensureAppModeForFile(data, name))) return null;
  if (!(await validateFileVersion(data, name))) return null;
  // Nahradit až po úspěšném načtení — chybný soubor data nesmaže.
  inStage('render', () => onLoad(data, name, chosen));
  return { mode: chosen, data };
}

/**
 * Načte lokální soubor (z file inputu nebo drag & drop) a zpracuje ho
 * parserem — jediný sdílený kód-path pro oba způsoby načtení. Vrací
 * Promise, aby šlo více souborů (multi-výběr / multi-drop) zpracovat
 * sekvenčně bez závodění o loading overlay. `mode` = přidat / nahradit bez
 * dotazu (další soubory dávky); výsledek je použitý režim, nebo `null`
 * (soubor se nenačetl).
 */
export function loadJvfFile(
  file: File,
  onLoad: JvfLoadCallback,
  onErrorProtocol?: JvfErrorProtocolCallback,
  mode?: AddMode,
): Promise<AddMode | null> {
  const loadingOverlay = document.getElementById('loading-overlay') as HTMLDivElement;
  loadingOverlay.style.display = 'flex';

  return new Promise<AddMode | null>((resolve) => {
    let used: AddMode | null = null;
    const reader = new FileReader();
    reader.onload = async (e) => {
      try {
        const res = await ingestXml(e.target?.result as string, file.name, mode, onLoad, onErrorProtocol);
        if (!res) return;
        used = res.mode;
        // Bez názvu souboru — režim, verze, hrubá velikost a extent dat (S-JTSK; metry se souhlasem, jinak 1 km).
        track('file_load', {
          mode: getAppMode(),
          version: res.data.verze,
          size: sizeBucket(file.size),
          ...loadedExtent(res.data),
        });
      } catch (err) {
        // Overlay pryč dřív, než se ukáže hláška (jinak by ji zakrýval).
        loadingOverlay.style.display = 'none';
        await reportLoadError(file.name, err, sizeBucket(file.size), 'parse');
      } finally {
        loadingOverlay.style.display = 'none';
        resolve(used);
      }
    };

    reader.onerror = async () => {
      loadingOverlay.style.display = 'none';
      await reportLoadError(file.name, reader.error ?? 'Chyba při čtení souboru.', sizeBucket(file.size), 'read');
      resolve(null);
    };

    reader.readAsText(file, 'UTF-8');
  });
}

/**
 * Načte více souborů jako samostatné projekty (multi-výběr, multi-drop):
 * dotaz přidat / nahradit jen u prvního načteného, další se přidají.
 * Sekvenčně — loading overlay a případné modaly se nesmí překrývat.
 */
export async function loadJvfFiles(
  files: readonly File[],
  onLoad: JvfLoadCallback,
  onErrorProtocol?: JvfErrorProtocolCallback,
): Promise<void> {
  let mode: AddMode | undefined;
  for (const file of files) {
    if (await loadJvfFile(file, onLoad, onErrorProtocol, mode)) mode = 'add';
  }
}

export function setupFileUpload(
  onLoad: JvfLoadCallback,
  onErrorProtocol?: JvfErrorProtocolCallback
): void {
  const btnUpload = document.getElementById('btn-upload') as HTMLButtonElement;
  const fileInput = document.getElementById('file-input') as HTMLInputElement;
  const loadingOverlay = document.getElementById('loading-overlay') as HTMLDivElement;
  const btnMenu = document.getElementById('btn-upload-menu') as HTMLButtonElement | null;
  const menu = document.getElementById('upload-menu') as HTMLDivElement | null;

  btnUpload.addEventListener('click', () => {
    fileInput.click();
  });
  // Další spouštěče nahrání — ikona ve vodotisku prázdného panelu vrstev
  // (překresluje se, proto delegovaně).
  document.addEventListener('click', (e) => {
    if ((e.target as Element | null)?.closest('[data-upload-trigger]')) fileInput.click();
  });

  fileInput.addEventListener('change', async () => {
    const files = Array.from(fileInput.files ?? []);
    // Reset hned, aby šel stejný soubor vybrat znovu
    fileInput.value = '';
    await loadJvfFiles(files, onLoad, onErrorProtocol);
  });

  // Dropdown s ukázkovými soubory (fixtures) — fetchne XML ze statického
  // `public/fixtures/` a předá ho parseru stejnou cestou jako file upload.
  if (btnMenu && menu) {
    const closeMenu = (): void => {
      menu.setAttribute('hidden', '');
      btnMenu.setAttribute('aria-expanded', 'false');
    };
    const openMenu = (): void => {
      menu.removeAttribute('hidden');
      btnMenu.setAttribute('aria-expanded', 'true');
    };

    btnMenu.addEventListener('click', (e) => {
      e.stopPropagation();
      if (menu.hasAttribute('hidden')) openMenu();
      else closeMenu();
    });

    // Zavřít při kliknutí mimo
    document.addEventListener('click', (e) => {
      if (menu.hasAttribute('hidden')) return;
      const target = e.target as Node | null;
      if (target && !menu.contains(target) && target !== btnMenu) {
        closeMenu();
      }
    });

    // Escape také zavře
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !menu.hasAttribute('hidden')) {
        closeMenu();
      }
    });

    const items = menu.querySelectorAll<HTMLButtonElement>('.upload-menu-item');
    items.forEach((item) => {
      item.addEventListener('click', async () => {
        const sample = item.dataset['sample'];
        if (!sample) return;
        closeMenu();
        await loadSample(sample, onLoad, loadingOverlay, onErrorProtocol);
      });
    });
  }
}

/**
 * Načte ukázkový JVF XML ze `public/fixtures/<name>` a zpracuje ho parserem.
 * Stejný kód-path jako `FileReader.onload` u lokálního file upload.
 */
async function loadSample(
  name: string,
  onLoad: JvfLoadCallback,
  loadingOverlay: HTMLDivElement,
  onErrorProtocol?: JvfErrorProtocolCallback
): Promise<void> {
  loadingOverlay.style.display = 'flex';
  try {
    // Stažení ukázky — chyba sítě / HTTP je chyba čtení (`read`).
    let xml: string;
    try {
      // Absolutně od `BASE_URL` — stránka může být na /udm, /zxml.
      const resp = await fetch(`${import.meta.env.BASE_URL}fixtures/${name}`);
      if (!resp.ok) throw new Error(`HTTP ${resp.status} — soubor nenalezen`);
      xml = await resp.text();
    } catch (err) {
      loadingOverlay.style.display = 'none';
      await reportLoadError(name, err, 'sample', 'read');
      return;
    }
    if (await ingestXml(xml, name, undefined, onLoad, onErrorProtocol)) {
      // Ukázky jsou veřejná demo data — extent se neposílá (jen uživatelské projekty).
      track('sample_load', { sample: name, mode: getAppMode() });
    }
  } catch (err) {
    loadingOverlay.style.display = 'none';
    await reportLoadError(name, err, 'sample', 'parse');
  } finally {
    loadingOverlay.style.display = 'none';
  }
}
