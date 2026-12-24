/**
 * Detail záznamu v Přehledu prvků: projekt, společné atributy, atributy
 * objektu s popisky číselníků podle verze projektu, souhrn geometrie
 * a nadmořská výška. Staví jen prvky stránky (DOM), nic při importu nečte.
 */
import type { ZaznamObjektu } from 'jvf-parser';
import { labelForAttribute } from 'jvf-parser';
import { getActiveVersion } from '../state/activeVersion.js';
import { extractElevations } from '../state/featureListLogic.js';
import { getProject, resolveProjectKey } from '../state/projects.js';

/** Formát výšky na 2 desetinná místa, česká desetinná čárka. */
function fmtElevation(v: number): string {
  return v.toFixed(2).replace('.', ',');
}

export function renderAttributes(z: ZaznamObjektu): HTMLElement {
  const wrap = document.createElement('div');
  wrap.className = 'feature-detail-inner';

  // Projekt (soubor), do kterého záznam patří — s barevnou tečkou projektu
  // (stejná barva jako v sekci Projekty).
  const ownProject = getProject(resolveProjectKey(z) ?? '');
  if (ownProject) {
    const projectLine = document.createElement('div');
    projectLine.className = 'feature-detail-meta feature-detail-project';
    const dot = document.createElement('span');
    dot.className = 'project-dot';
    dot.style.background = ownProject.color;
    projectLine.append(dot, `Projekt: ${ownProject.nazev}`);
    wrap.appendChild(projectLine);
  }

  // CommonAttributes
  const common = z.commonAttributes ?? {};
  const commonEntries = Object.entries(common).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (commonEntries.length > 0) {
    const h = document.createElement('div');
    h.className = 'feature-detail-section-title';
    h.textContent = 'Společné atributy';
    wrap.appendChild(h);
    wrap.appendChild(buildKVTable(commonEntries));
  }

  // Specific attributes
  const attrs = z.attributes ?? {};
  const attrEntries = Object.entries(attrs).filter(([, v]) => v !== undefined && v !== null && v !== '');
  if (attrEntries.length > 0) {
    const h = document.createElement('div');
    h.className = 'feature-detail-section-title';
    h.textContent = 'Atributy objektu';
    wrap.appendChild(h);
    // Popisky číselníků podle verze projektu záznamu (více projektů různých verzí).
    const projectId = resolveProjectKey(z);
    const version = (projectId ? getProject(projectId)?.dtm.verze : undefined) ?? getActiveVersion();
    wrap.appendChild(buildKVTable(attrEntries, true, version));
  }

  // Geometrie summary
  const geomCount = z.geometrie?.length ?? 0;
  const geomLine = document.createElement('div');
  geomLine.className = 'feature-detail-meta';
  if (geomCount === 0) {
    geomLine.textContent = 'Žádná geometrie';
  } else {
    const types = z.geometrie.map((g) => g.type).join(', ');
    geomLine.textContent = `${geomCount} ${geomCount === 1 ? 'geometrie' : 'geometrie'} (${types})`;
  }
  wrap.appendChild(geomLine);

  // Nadmořská výška (Z) — z geometrie záznamu. Bod má jednu hodnotu, linie/plochy
  // rozsah. Zobrazí se jen pokud má geometrie Z-složku (3D).
  const elevations = extractElevations(z);
  if (elevations.length > 0) {
    const min = Math.min(...elevations);
    const max = Math.max(...elevations);
    const elevLine = document.createElement('div');
    elevLine.className = 'feature-detail-meta';
    elevLine.textContent =
      min === max
        ? `Nadmořská výška: ${fmtElevation(min)} m`
        : `Nadmořská výška: ${fmtElevation(min)}–${fmtElevation(max)} m`;
    wrap.appendChild(elevLine);
  }

  if (commonEntries.length === 0 && attrEntries.length === 0 && geomCount === 0) {
    const empty = document.createElement('div');
    empty.className = 'feature-detail-empty';
    empty.textContent = 'Žádné atributy.';
    wrap.appendChild(empty);
  }

  return wrap;
}

/**
 * @param translate Pokud `true`, u číselníkových atributů doplní za kód
 *   český popisek z číselníku DTM (`kód — text`). Zapíná se jen pro sekci
 *   „Atributy objektu" (A5), ne pro „Společné atributy" (identifikátory/data).
 */
function buildKVTable(
  entries: [string, unknown][],
  translate = false,
  version: string = getActiveVersion(),
): HTMLElement {
  const tbl = document.createElement('table');
  tbl.className = 'feature-detail-table';
  const tbody = document.createElement('tbody');
  for (const [k, v] of entries) {
    const tr = document.createElement('tr');
    const tdK = document.createElement('td');
    tdK.className = 'kv-key';
    tdK.textContent = k;
    const tdV = document.createElement('td');
    tdV.className = 'kv-value';
    const label = translate && v !== null ? labelForAttribute(k, v, version) : undefined;
    tdV.textContent = label !== undefined ? `${String(v)} — ${label}` : String(v);
    tr.append(tdK, tdV);
    tbody.appendChild(tr);
  }
  tbl.appendChild(tbody);
  return tbl;
}
