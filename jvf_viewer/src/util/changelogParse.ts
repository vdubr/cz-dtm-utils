// Jednoduchý markdown → HTML parser pro CHANGELOG.md (bez DOM a bez importu
// `CHANGELOG.md?raw` — ten drží `ui/changelog.ts`). Pokrývá jen podmnožinu
// markdownu, kterou používáme:
//   - nadpisy `## …` a `### …`
//   - odrážky `- …`
//   - `**bold**`, `` `code` ``, `[text](url)`
// Unit testy v `changelogParse.test.ts`.

import { escapeHtml } from './text.js';

export interface ParsedVersion {
  /** Heading text — typicky `[2026.04.30] - 2026-04-30` nebo `[Unreleased]`. */
  heading: string;
  /** HTML obsah sekce (bez heading). */
  bodyHtml: string;
}

/** Inline markdown formátování — bold, code, links. Aplikováno na escapovaný text. */
export function formatInline(s: string): string {
  // [text](url) — link (escapuj url i text předem)
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text, url) => {
    const safeUrl = String(url).replace(/"/g, '&quot;');
    return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  });
  // **bold**
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  // `code`
  s = s.replace(/`([^`]+)`/g, '<code>$1</code>');
  return s;
}

/** Rozparsuj jednu sekci od `## ` do dalšího `## ` (bez tohoto headingu). */
function parseSectionBody(rawBody: string): string {
  const lines = rawBody.split('\n');
  const out: string[] = [];
  let inList = false;
  let pendingPara: string[] = [];

  const flushPara = (): void => {
    if (pendingPara.length > 0) {
      const text = pendingPara.join(' ').trim();
      if (text.length > 0) {
        out.push(`<p>${formatInline(escapeHtml(text))}</p>`);
      }
      pendingPara = [];
    }
  };
  const closeList = (): void => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const lineRaw of lines) {
    const line = lineRaw.trimEnd();

    if (line.startsWith('### ')) {
      flushPara();
      closeList();
      const text = line.slice(4).trim();
      out.push(`<h4>${formatInline(escapeHtml(text))}</h4>`);
      continue;
    }

    const bulletMatch = /^\s*-\s+(.*)$/.exec(line);
    if (bulletMatch) {
      flushPara();
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${formatInline(escapeHtml(bulletMatch[1]))}</li>`);
      continue;
    }

    if (line.trim() === '') {
      flushPara();
      closeList();
      continue;
    }

    // Pokračování bullet (indent) — připoj k poslednímu li.
    if (inList && /^\s+/.test(lineRaw)) {
      const last = out.pop();
      if (last && last.endsWith('</li>')) {
        const inner = last.slice(4, -5);
        out.push(`<li>${inner} ${formatInline(escapeHtml(line.trim()))}</li>`);
        continue;
      } else if (last) {
        out.push(last);
      }
    }

    // Jinak: prostý text → odstavec.
    closeList();
    pendingPara.push(line.trim());
  }

  flushPara();
  closeList();
  return out.join('\n');
}

/** Najdi všechny `## …` sekce v changelogu. */
export function parseChangelog(raw: string): ParsedVersion[] {
  const lines = raw.split('\n');
  const versions: ParsedVersion[] = [];
  let currentHeading: string | null = null;
  let currentBody: string[] = [];

  const flush = (): void => {
    if (currentHeading !== null) {
      versions.push({
        heading: currentHeading,
        bodyHtml: parseSectionBody(currentBody.join('\n')),
      });
    }
  };

  for (const line of lines) {
    if (line.startsWith('## ')) {
      flush();
      currentHeading = line.slice(3).trim();
      currentBody = [];
    } else if (currentHeading !== null) {
      currentBody.push(line);
    }
    // Před první `## ` (úvodní text souboru) ignorujeme.
  }
  flush();

  return versions;
}
