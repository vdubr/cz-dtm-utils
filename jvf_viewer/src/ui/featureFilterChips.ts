/**
 * Čipy filtrů Přehledu prvků — úrovně umístění, projekty a obsahové části.
 * Jsou to dimenze společného filtru prvků (`state/featureFilter.ts`); změna
 * se přes posluchače promítne do panelu, 2D mapy i 3D scény. Prvky stránky,
 * do kterých se čipy kreslí, dostávají funkce parametrem (nic se nečte při
 * importu).
 */
import type { ObjektovyTyp } from 'jvf-parser';
import { compareContentParts, contentPartTitle } from '../state/contentParts.js';
import { collectPresentLevelKeys } from '../state/featureListLogic.js';
import {
  LEVEL_NONE,
  getContentPartFilter,
  isContentPartVisible,
  setContentPartFilter,
  isLevelVisible,
  isProjectVisible,
  levelKeyLabel,
  setLevelVisible,
  setProjectVisible,
} from '../state/featureFilter.js';
import { getProjects, isMultiProject } from '../state/projects.js';
import { buildPartLabel } from './partLabel.js';

/** Filtr obsahové části: `'all'` nebo kód části (ZPS, ZPSUDM, ZDT, …). */
type ContentFilter = 'all' | string;

/** Prochází typ filtrem obsahové části (společný stav s 2D a 3D)? */
export function matchesFilter(ot: ObjektovyTyp): boolean {
  return isContentPartVisible(String(ot.obsahovaCast));
}

// ── Filtr úrovní umístění (LEVEL) ─────────────────────────────────────────────

/**
 * Vykreslí chips filtru úrovní umístění podle aktuálních dat. Řádek je
 * vidět vždy, když jsou data (i s jedinou úrovní — jednotné ovládání ve
 * všech režimech, uživatel vidí, na jaké úrovni data jsou). Aktivní chip =
 * úroveň viditelná; klik přepíná.
 * Filtr se promítá do tabulky (odběr v `initFeaturesPanel`), 2D mapy
 * i 3D scény (`view/viewSync.ts`).
 */
export function renderLevelChips(levelFilterEl: HTMLDivElement, currentObjekty: ObjektovyTyp[]): void {
  const keys = collectPresentLevelKeys(currentObjekty);
  if (keys.length === 0) {
    levelFilterEl.style.display = 'none';
    levelFilterEl.innerHTML = '';
    return;
  }
  levelFilterEl.style.display = '';
  levelFilterEl.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'features-level-label';
  label.textContent = 'Úroveň:';
  levelFilterEl.appendChild(label);

  for (const key of keys) {
    const chip = document.createElement('button');
    const visible = isLevelVisible(key);
    chip.className = `level-chip${visible ? ' active' : ''}`;
    chip.textContent = levelKeyLabel(key);
    chip.title = key === LEVEL_NONE
      ? 'Záznamy bez atributu úrovně umístění'
      : `Úroveň umístění ${levelKeyLabel(key)} (UrovenUmisteniObjektuZPS/TI/DI)`;
    chip.addEventListener('click', () => {
      setLevelVisible(key, !isLevelVisible(key));
    });
    levelFilterEl.appendChild(chip);
  }
}

// ── Filtr projektů ────────────────────────────────────────────────────────────

/**
 * Vykreslí chips filtru projektů — zobrazí se jen při ≥2 načtených
 * projektech (stejný vzor jako level chips). Aktivní chip = projekt
 * viditelný; klik přepíná. Filtr se promítá do tabulky, 2D mapy i 3D
 * scény přes `state/featureFilter.ts` (dimenze projekt).
 */
export function renderProjectChips(projectFilterEl: HTMLDivElement): void {
  const projects = getProjects();
  if (!isMultiProject()) {
    projectFilterEl.style.display = 'none';
    projectFilterEl.innerHTML = '';
    return;
  }
  projectFilterEl.style.display = '';
  projectFilterEl.innerHTML = '';

  const label = document.createElement('span');
  label.className = 'features-level-label';
  label.textContent = 'Projekt:';
  projectFilterEl.appendChild(label);

  for (const project of projects) {
    const chip = document.createElement('button');
    const visible = isProjectVisible(project.id);
    chip.className = `level-chip project-chip${visible ? ' active' : ''}`;
    chip.title = `Zobrazit / skrýt prvky projektu „${project.nazev}"`;

    const dot = document.createElement('span');
    dot.className = 'project-dot';
    dot.style.background = project.color;

    const nameEl = document.createElement('span');
    nameEl.className = 'project-chip-name';
    nameEl.textContent = project.nazev;

    chip.append(dot, nameEl);
    chip.addEventListener('click', () => {
      setProjectVisible(project.id, !isProjectVisible(project.id));
    });
    projectFilterEl.appendChild(chip);
  }
}

/**
 * Klik na tlačítko filtru obsahových částí: „Vše" výběr zruší, část se
 * přidá do výběru / odebere z něj (lze jich zaškrtnout více). Výběr všech
 * částí = „Vše". Je to dimenze společného filtru prvků
 * (`state/featureFilter.ts`) — změna se přes posluchače promítne do
 * tlačítek, souhrnu, tabulky, 2D mapy i 3D scény.
 */
function setFilter(filter: ContentFilter, parts: readonly string[]): void {
  if (filter === 'all') {
    setContentPartFilter([]);
    return;
  }
  const next = new Set(getContentPartFilter());
  if (next.has(filter)) next.delete(filter);
  else next.add(filter);
  setContentPartFilter(next.size === parts.length ? [] : [...next]);
}

/**
 * Vykreslí tlačítka filtru obsahových částí podle načtených dat — jen části,
 * které v datech jsou (JVF: ZPS/TI/DI/…, UDM navíc ZPSUDM/DIUDM/OST, ŽXML
 * ZDT/ZDD/H3D/ODSZ/SKLEP), v pořadí `CONTENT_PART_ORDER`. Řada je vidět
 * vždy, když jsou data (i s jedinou částí — jednotné ovládání ve všech
 * režimech). Části, které z dat zmizely, z výběru vypadnou.
 */
export function renderContentFilterChips(filtersEl: HTMLDivElement, currentObjekty: ObjektovyTyp[]): void {
  const counts = new Map<string, number>();
  for (const ot of currentObjekty) {
    const part = String(ot.obsahovaCast);
    counts.set(part, (counts.get(part) ?? 0) + ot.zaznamy.length);
  }
  const parts = [...counts.keys()].sort(compareContentParts);
  const selected = getContentPartFilter();
  const kept = [...selected].filter((p) => counts.has(p));
  if (kept.length !== selected.size) {
    setContentPartFilter(kept); // posluchač tlačítka překreslí znovu
    return;
  }
  const isActive = (filter: ContentFilter): boolean =>
    filter === 'all' ? selected.size === 0 : selected.has(filter);

  filtersEl.innerHTML = '';
  filtersEl.style.display = parts.length === 0 ? 'none' : '';
  const addChip = (filter: ContentFilter, label: string, title: string): void => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `features-filter-btn${isActive(filter) ? ' active' : ''}`;
    btn.setAttribute('aria-pressed', String(isActive(filter)));
    btn.dataset['filter'] = filter;
    if (filter === 'all') {
      btn.textContent = label;
    } else {
      // Obsahová část = název tlustě podtržený barvou části (jako ve vrstvách a legendě).
      btn.appendChild(buildPartLabel(filter, label));
    }
    btn.title = title;
    btn.addEventListener('click', () => setFilter(filter, parts));
    filtersEl.appendChild(btn);
  };
  addChip('all', 'Vše', 'Zobrazit všechny obsahové části');
  for (const part of parts) {
    const n = counts.get(part) ?? 0;
    addChip(part, part, `${contentPartTitle(part)} — ${n} ${n === 1 ? 'záznam' : n < 5 ? 'záznamy' : 'záznamů'}`);
  }
}
