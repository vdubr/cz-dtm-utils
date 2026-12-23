import { describe, expect, it } from 'vitest';
import changelogRaw from '../../../CHANGELOG.md?raw';
import { formatInline, parseChangelog } from './changelogParse';

const SAMPLE = [
  '# Changelog',
  '',
  'Úvodní text před první verzí se ignoruje.',
  '',
  '## [Unreleased]',
  '',
  '### Přidáno',
  '- **Nová funkce** s `kódem`',
  '- Pokračování odrážky',
  '  na dalším řádku',
  '  - vnořená odrážka',
  '',
  '## [2026.12.9] - 2026-12-09',
  '### Opraveno',
  '- Oprava <script>alert(1)</script> & "uvozovky"',
  '',
  'Odstavec první řádek',
  'a druhý řádek.',
  '',
  '## [2026.12.6] - 2026-12-06',
].join('\n');

describe('parseChangelog — vzorový markdown', () => {
  const versions = parseChangelog(SAMPLE);

  it('nadpisy verzí v pořadí souboru, úvod před první verzí se ignoruje', () => {
    expect(versions.map((v) => v.heading)).toEqual(['[Unreleased]', '[2026.12.9] - 2026-12-09', '[2026.12.6] - 2026-12-06']);
    expect(versions.some((v) => v.bodyHtml.includes('Úvodní text'))).toBe(false);
  });

  it('sekce ### → <h4>, odrážky → <ul><li>, tučné a kód', () => {
    expect(versions[0]!.bodyHtml).toBe(
      [
        '<h4>Přidáno</h4>',
        '<ul>',
        '<li><strong>Nová funkce</strong> s <code>kódem</code></li>',
        '<li>Pokračování odrážky na dalším řádku</li>',
        '<li>vnořená odrážka</li>',
        '</ul>',
      ].join('\n'),
    );
  });

  it('vnořená odrážka se zploští do stejného seznamu', () => {
    // dnešní chování — viz resume T7: parser vnoření nezná, `  - …` je další <li>
    expect(versions[0]!.bodyHtml.match(/<ul>/g)).toHaveLength(1);
  });

  it('escapování HTML v textu odrážky; odstavec z více řádků', () => {
    expect(versions[1]!.bodyHtml).toBe(
      [
        '<h4>Opraveno</h4>',
        '<ul>',
        '<li>Oprava &lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;uvozovky&quot;</li>',
        '</ul>',
        '<p>Odstavec první řádek a druhý řádek.</p>',
      ].join('\n'),
    );
  });

  it('verze bez obsahu má prázdné tělo', () => {
    expect(versions[2]!.bodyHtml).toBe('');
  });

  it('bez nadpisu ## → žádná verze', () => {
    expect(parseChangelog('')).toEqual([]);
    expect(parseChangelog('# Changelog\n\njen úvod')).toEqual([]);
  });

  it('citace (>) se vypíše jako odstavec s escapovaným znakem', () => {
    // dnešní chování — viz resume T7: blockquote parser nezná
    const [v] = parseChangelog('## [X]\n> Poznámka **UDM**\n> druhý řádek');
    expect(v!.bodyHtml).toBe('<p>&gt; Poznámka <strong>UDM</strong> &gt; druhý řádek</p>');
  });
});

describe('formatInline', () => {
  it('odkaz, tučné, kód', () => {
    expect(formatInline('[Keep a Changelog](https://keepachangelog.com/cs/)')).toBe(
      '<a href="https://keepachangelog.com/cs/" target="_blank" rel="noopener noreferrer">Keep a Changelog</a>',
    );
    expect(formatInline('**a** a `b`')).toBe('<strong>a</strong> a <code>b</code>');
  });

  it('tučné uvnitř kódu se také převede (pořadí náhrad)', () => {
    // dnešní chování — viz resume T7
    expect(formatInline('`**x**`')).toBe('<code><strong>x</strong></code>');
  });

  it('uvozovky v URL odkazu se escapují', () => {
    expect(formatInline('[t](a"b)')).toBe('<a href="a&quot;b" target="_blank" rel="noopener noreferrer">t</a>');
  });
});

describe('skutečný CHANGELOG.md', () => {
  const versions = parseChangelog(changelogRaw);

  it('má aspoň 5 verzí', () => {
    expect(versions.length).toBeGreaterThanOrEqual(5);
  });

  it('první vydaná verze má tvar [YYYY.M.D] - YYYY-MM-DD', () => {
    const released = versions.find((v) => !/unreleased/i.test(v.heading));
    expect(released?.heading).toMatch(/^\[\d{4}\.[1-9]\d?\.[1-9]\d?(?:-\d+)?\] - \d{4}-\d{2}-\d{2}$/);
  });

  it('každá vydaná verze má obsah', () => {
    for (const v of versions) {
      if (/unreleased/i.test(v.heading)) continue;
      expect(v.bodyHtml, v.heading).not.toBe('');
    }
  });
});
