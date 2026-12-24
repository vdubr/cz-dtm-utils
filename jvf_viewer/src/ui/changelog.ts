// Sekce „Historie verzí" z CHANGELOG.md (importovaného při buildu přes `?raw`).
// Markdown → HTML převádí jednoduchý parser bez závislostí v
// `util/changelogParse.ts` (nadpisy, odrážky i vnořené, citace, tučné, kód,
// odkazy).
//
// Výstup je vložen do info modalu jako sekce „Historie verzí". Prvních N
// verzí (default 3) se vykreslí rozbalených, zbytek pod expand toggle.

import changelogRaw from '../../../CHANGELOG.md?raw';
import { escapeHtml } from '../util/text.js';
import { formatInline, parseChangelog, type ParsedVersion } from '../util/changelogParse.js';

const VERSIONS_VISIBLE_BY_DEFAULT = 3;

/**
 * Vrať HTML pro sekci „Historie verzí" do info modalu.
 * První `VERSIONS_VISIBLE_BY_DEFAULT` verze rozbalené; zbytek pod `<details>`.
 */
export function buildChangelogHtml(): string {
  // Vydaná verze nevypisuje nevydané změny (`[Unreleased]`).
  const releaseBuild = typeof __RELEASE_BUILD__ !== 'undefined' && __RELEASE_BUILD__;
  const versions = parseChangelog(changelogRaw).filter((v) => !(releaseBuild && /unreleased/i.test(v.heading)));
  if (versions.length === 0) {
    return '<p class="empty-hint">Changelog není k dispozici.</p>';
  }

  const renderVersion = (v: ParsedVersion): string => {
    // Heading očekáváme ve tvaru `[VERZE] - DATUM` nebo `[Unreleased]`.
    const headingClean = formatInline(escapeHtml(v.heading));
    return `
      <section class="changelog-version">
        <h3 class="changelog-version-heading">${headingClean}</h3>
        ${v.bodyHtml}
      </section>
    `;
  };

  const visible = versions.slice(0, VERSIONS_VISIBLE_BY_DEFAULT).map(renderVersion).join('\n');
  const hidden = versions.slice(VERSIONS_VISIBLE_BY_DEFAULT);

  let hiddenHtml = '';
  if (hidden.length > 0) {
    hiddenHtml = `
      <details class="changelog-older">
        <summary>Starší verze (${hidden.length})</summary>
        ${hidden.map(renderVersion).join('\n')}
      </details>
    `;
  }

  return `
    <div class="changelog">
      ${visible}
      ${hiddenHtml}
    </div>
  `;
}
