// Jednoduchý markdown → HTML parser pro CHANGELOG.md (bez DOM a bez importu
// `CHANGELOG.md?raw` — ten drží `ui/changelog.ts`). Pokrývá jen podmnožinu
// markdownu, kterou používáme:
//   - nadpisy `## …` a `### …`
//   - odrážky `- …` a jedna úroveň vnořených odrážek (`  - …`, odsazení
//     ≥ 2 mezery); hlubší vnoření se přidá do téže vnořené úrovně
//   - citace `> …` (souvislé řádky = jeden `<blockquote>`, prázdné `>`
//     dělí odstavce)
//   - `**bold**`, `` `code` ``, `[text](url)` — uvnitř kódu se nic nepřevádí
// Unit testy v `changelogParse.test.ts`.

import { escapeHtml } from './text.js';

export interface ParsedVersion {
  /** Heading text — typicky `[2026.04.30] - 2026-04-30` nebo `[Unreleased]`. */
  heading: string;
  /** HTML obsah sekce (bez heading). */
  bodyHtml: string;
}

/** Zástupný znak pro úseky kódu po dobu ostatních náhrad (v textu se nevyskytuje). */
const CODE_MARK = '\u0000';

/** Inline markdown formátování — bold, code, links. Aplikováno na escapovaný text. */
export function formatInline(s: string): string {
  // `code` — nejdřív schovat, aby se uvnitř nepřevádělo tučné ani odkazy.
  const codes: string[] = [];
  s = s.replace(/`([^`]+)`/g, (_, code: string) => {
    codes.push(code);
    return `${CODE_MARK}${codes.length - 1}${CODE_MARK}`;
  });
  // [text](url) — link (escapuj url i text předem)
  s = s.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, text, url) => {
    const safeUrl = String(url).replace(/"/g, '&quot;');
    return `<a href="${safeUrl}" target="_blank" rel="noopener noreferrer">${text}</a>`;
  });
  // **bold**
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  return s.replace(new RegExp(`${CODE_MARK}(\\d+)${CODE_MARK}`, 'g'), (_, i: string) => `<code>${codes[Number(i)]}</code>`);
}

const inline = (text: string): string => formatInline(escapeHtml(text));

/** Položka seznamu: řádky textu a vnořené položky (každá = řádky textu). */
interface ListItem {
  text: string[];
  nested: string[][];
}

/** Rozparsuj jednu sekci od `## ` do dalšího `## ` (bez tohoto headingu). */
function parseSectionBody(rawBody: string): string {
  const lines = rawBody.split('\n');
  const out: string[] = [];
  let list: ListItem[] | null = null;
  /** Řádky textu, ke kterým se připojí pokračování odrážky (poslední položka). */
  let lastItemText: string[] | null = null;
  /** Odstavce otevřené citace (každý = řádky textu). */
  let quote: string[][] | null = null;
  let pendingPara: string[] = [];

  const flushPara = (): void => {
    const text = pendingPara.join(' ').trim();
    if (text.length > 0) out.push(`<p>${inline(text)}</p>`);
    pendingPara = [];
  };
  const closeList = (): void => {
    if (!list) return;
    out.push('<ul>');
    for (const item of list) {
      const text = inline(item.text.join(' '));
      if (item.nested.length === 0) {
        out.push(`<li>${text}</li>`);
        continue;
      }
      out.push(`<li>${text}`, '<ul>');
      for (const sub of item.nested) out.push(`<li>${inline(sub.join(' '))}</li>`);
      out.push('</ul>', '</li>');
    }
    out.push('</ul>');
    list = null;
    lastItemText = null;
  };
  const closeQuote = (): void => {
    if (!quote) return;
    const paras = quote.filter((p) => p.length > 0).map((p) => `<p>${inline(p.join(' '))}</p>`);
    if (paras.length > 0) out.push(`<blockquote>${paras.join('')}</blockquote>`);
    quote = null;
  };
  const closeBlocks = (): void => {
    flushPara();
    closeList();
    closeQuote();
  };

  for (const lineRaw of lines) {
    const line = lineRaw.trimEnd();

    if (line.startsWith('### ')) {
      closeBlocks();
      out.push(`<h4>${inline(line.slice(4).trim())}</h4>`);
      continue;
    }

    const quoteMatch = /^\s*>\s?(.*)$/.exec(line);
    if (quoteMatch) {
      flushPara();
      closeList();
      quote ??= [[]];
      const text = quoteMatch[1]!.trim();
      if (text === '') quote.push([]);
      else quote[quote.length - 1]!.push(text);
      continue;
    }

    const bulletMatch = /^(\s*)-\s+(.*)$/.exec(line);
    if (bulletMatch) {
      flushPara();
      closeQuote();
      const text = [bulletMatch[2]!];
      const parent = list?.[list.length - 1];
      if (parent && bulletMatch[1]!.length >= 2) {
        parent.nested.push(text);
      } else {
        (list ??= []).push({ text, nested: [] });
      }
      lastItemText = text;
      continue;
    }

    if (line.trim() === '') {
      closeBlocks();
      continue;
    }

    // Pokračování odrážky (odsazený řádek) — připoj k poslední položce
    // (i vnořené).
    if (lastItemText && /^\s+/.test(lineRaw)) {
      lastItemText.push(line.trim());
      continue;
    }

    // Jinak: prostý text → odstavec.
    closeList();
    closeQuote();
    pendingPara.push(line.trim());
  }

  closeBlocks();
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
