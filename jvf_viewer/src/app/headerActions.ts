/**
 * Tlačítka v hlavičce a nad mapou: kontrola topologie, Přehled prvků,
 * export do CAD, zavírací tlačítka bočních panelů, navigační panel na úzkém
 * displeji a zpětná vazba nad mapou. Prvky stránky se hledají až při
 * nastavení (`setupHeaderActions`, `setupFeedbackButton`), ne při importu.
 */
import { runAllChecks } from 'jvf-topology';
import { track } from '../analytics.js';
import { appModeDef, getAppMode } from '../state/appMode.js';
import { hasSentFeedback } from '../state/feedbackSent.js';
import { getProjectCount, getProjects, isMultiProject } from '../state/projects.js';
import { hideErrors, isPanelVisible, showErrors } from '../ui/errorPanel.js';
import { openExportCadDialog } from '../ui/exportCad.js';
import { hideFeatures, isFeaturesPanelVisible, showFeatures } from '../ui/featuresPanel.js';
import { openFeedbackModal } from '../ui/feedbackModal.js';
import { timed } from '../util/perf.js';
import { getCurrentObjekty } from './projectsController.js';

/** Tlačítka hlavičky a funkce nad nimi pro zbytek aplikace (`main.ts`). */
export interface HeaderActions {
  btnValidate: HTMLButtonElement;
  btnFeatures: HTMLButtonElement;
  /** Tlačítka podle toho, jestli jsou načtená data (volá přestavba vieweru). */
  updateHeaderButtons: (hasData: boolean) => void;
  /** Otevře Přehled prvků, je-li zavřený (klik na prvek v mapě). */
  ensureFeaturesPanelOpen: () => void;
}

/** Tlačítko Zpětná vazba nad mapou (volá `main.ts` jednou). */
export function setupFeedbackButton(): void {
  // Tlačítko Zpětná vazba nad mapou: kdo už odpověděl, tomu se neukáže;
  // ostatním zmizí po 2 minutách (ve spouštěči a v O aplikaci zůstává).
  const FEEDBACK_BTN_MS = 2 * 60_000;
  const btnMapFeedback = document.getElementById('btn-feedback');
  btnMapFeedback?.addEventListener('click', () => openFeedbackModal('map'));
  if (btnMapFeedback) {
    if (hasSentFeedback()) btnMapFeedback.hidden = true;
    else setTimeout(() => (btnMapFeedback.hidden = true), FEEDBACK_BTN_MS);
  }
}

/**
 * Tlačítka kontroly, Přehledu prvků a exportu, zavírací tlačítka bočních
 * panelů a navigační panel na úzkém displeji (volá `main.ts` jednou).
 */
export function setupHeaderActions(): HeaderActions {
  // Setup validate button — toggle panel. Validace běží **per projekt**
  // (každý JVF soubor je samostatná dávka pro IS DMVS; meziprojektové
  // kontroly by hlásily false positives na sdílených hranicích navazujících
  // projektů). Nálezy všech projektů se slijí do jednoho panelu; při více
  // projektech se `objectId` prefixuje `{projectId}:`, aby zoom na objekt
  // našel správný prvek a nález nesl provenienci.
  const btnValidate = document.getElementById('btn-validate') as HTMLButtonElement;
  btnValidate.addEventListener('click', () => {
    if (isPanelVisible()) {
      hideErrors();
    } else {
      const projects = getProjects();
      if (projects.length === 0) return;
      // Mutual exclusion — pokud je otevřený features panel, zavři ho.
      if (isFeaturesPanelVisible()) hideFeatures();
      const multi = isMultiProject();
      const errors = timed('topology', () =>
        projects.flatMap((p) =>
          runAllChecks(p.dtm).map((e) =>
            multi && e.objectId ? { ...e, objectId: `${p.id}:${e.objectId}` } : e,
          ),
        ),
      );
      showErrors(errors);
      btnValidate.classList.add('active');
      track('topology_check', {
        mode: getAppMode(),
        result: errors.some((e) => e.severity === 'error') ? 'errors' : errors.length > 0 ? 'warnings' : 'ok',
      });
    }
  });

  // Setup features button — toggle „Přehled prvků" panel
  const btnFeatures = document.getElementById('btn-features') as HTMLButtonElement;
  btnFeatures.addEventListener('click', () => {
    if (isFeaturesPanelVisible()) {
      hideFeatures();
    } else {
      if (getProjectCount() === 0) return;
      // Mutual exclusion — pokud je otevřený error panel, zavři ho.
      if (isPanelVisible()) hideErrors();
      showFeatures(getCurrentObjekty());
      btnFeatures.classList.add('active');
      track('features_panel', { via: 'button' });
    }
  });

  // Zavírací tlačítko v hlavičce bočního panelu = stejné přepnutí jako tlačítko
  // v horní liště (`data-close-for` = id tlačítka).
  document.querySelectorAll<HTMLButtonElement>('.sheet-close-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset['closeFor'] ?? '')?.click();
    });
  });

  // Navigation drawer na úzkém displeji — tlačítko menu, scrim, Escape.
  const drawerBtn = document.getElementById('btn-drawer') as HTMLButtonElement | null;
  const drawerScrim = document.getElementById('drawer-scrim');
  function setDrawerOpen(open: boolean): void {
    document.body.classList.toggle('drawer-open', open);
    drawerBtn?.setAttribute('aria-expanded', String(open));
    if (drawerScrim) drawerScrim.hidden = !open;
  }
  drawerBtn?.addEventListener('click', () => setDrawerOpen(!document.body.classList.contains('drawer-open')));
  drawerScrim?.addEventListener('click', () => setDrawerOpen(false));
  document.addEventListener('keydown', (ev) => {
    if (ev.key === 'Escape' && document.body.classList.contains('drawer-open')) setDrawerOpen(false);
  });

  // Export do CAD (AutoCAD DXF ve vzhledu dialektu) — dialog + stažení souboru.
  const btnExportCad = document.getElementById('btn-export-cad') as HTMLButtonElement;
  btnExportCad.addEventListener('click', () => {
    void openExportCadDialog(getProjects());
  });

  /** Tlačítka v hlavičce podle toho, jestli jsou načtená data (volá přestavba vieweru). */
  function updateHeaderButtons(hasData: boolean): void {
    btnValidate.disabled = !hasData;
    btnValidate.title = hasData
      ? 'Spustit topologickou validaci dat a zobrazit panel s nálezy'
      : 'Nejprve nahrajte JVF soubor';
    btnFeatures.disabled = !hasData;
    btnFeatures.title = hasData
      ? 'Zobrazit přehled všech načtených objektů (klik na řádek = zoom + atributy)'
      : 'Nejprve nahrajte JVF soubor';
    btnExportCad.disabled = !hasData;
    btnExportCad.title = hasData
      ? `Exportovat projekt do AutoCADu (DXF) ve vzhledu ${appModeDef(getAppMode()).label} — hladiny, symboly, texty, atributy`
      : 'Nejprve nahrajte JVF soubor';
  }

  // ── Map → panel: klik na prvek v mapě (2D / 3D) vybere prvek v „Přehledu prvků" ──
  // Je-li panel zavřený, klik na prvek ho automaticky otevře (sjednocená otevírací
  // logika s tlačítkem btn-features — DRY, R1).
  function ensureFeaturesPanelOpen(): void {
    if (isFeaturesPanelVisible()) return;
    if (isPanelVisible()) hideErrors(); // mutual exclusion s error panelem
    showFeatures(getCurrentObjekty());
    btnFeatures.classList.add('active');
    track('features_panel', { via: 'map_click' });
  }

  return { btnValidate, btnFeatures, updateHeaderButtons, ensureFeaturesPanelOpen };
}
