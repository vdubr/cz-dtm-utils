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

  it('sekce ### → <h4>, odrážky → <ul><li>, tučné a kód, vnořená odrážka', () => {
    expect(versions[0]!.bodyHtml).toBe(
      [
        '<h4>Přidáno</h4>',
        '<ul>',
        '<li><strong>Nová funkce</strong> s <code>kódem</code></li>',
        '<li>Pokračování odrážky na dalším řádku',
        '<ul>',
        '<li>vnořená odrážka</li>',
        '</ul>',
        '</li>',
        '</ul>',
      ].join('\n'),
    );
  });

  it('vnořená odrážka (jedna úroveň) → vnořený <ul> uvnitř nadřazené <li>', () => {
    const [v] = parseChangelog(
      [
        '## [X]',
        '- Nadřazená',
        '  pokračování nadřazené',
        '  - první vnořená',
        '    pokračování vnořené',
        '  - druhá vnořená',
        '- Další bez vnoření',
      ].join('\n'),
    );
    expect(v!.bodyHtml).toBe(
      [
        '<ul>',
        '<li>Nadřazená pokračování nadřazené',
        '<ul>',
        '<li>první vnořená pokračování vnořené</li>',
        '<li>druhá vnořená</li>',
        '</ul>',
        '</li>',
        '<li>Další bez vnoření</li>',
        '</ul>',
      ].join('\n'),
    );
  });

  it('odsazená odrážka bez nadřazené položky začne běžný seznam', () => {
    const [v] = parseChangelog('## [X]\n  - jen odsazená');
    expect(v!.bodyHtml).toBe('<ul>\n<li>jen odsazená</li>\n</ul>');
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

  it('citace (>) z více řádků → jeden <blockquote>, formátování uvnitř', () => {
    const [v] = parseChangelog('## [X]\n> Poznámka **UDM**\n> druhý `řádek`');
    expect(v!.bodyHtml).toBe('<blockquote><p>Poznámka <strong>UDM</strong> druhý <code>řádek</code></p></blockquote>');
  });

  it('prázdný řádek citace (>) dělí odstavce; citace ukončí seznam i odstavec', () => {
    const [v] = parseChangelog('## [X]\n- bod\n> první\n>\n> druhý\n\nza citací');
    expect(v!.bodyHtml).toBe(
      [
        '<ul>',
        '<li>bod</li>',
        '</ul>',
        '<blockquote><p>první</p><p>druhý</p></blockquote>',
        '<p>za citací</p>',
      ].join('\n'),
    );
  });
});

describe('formatInline', () => {
  it('odkaz, tučné, kód', () => {
    expect(formatInline('[Keep a Changelog](https://keepachangelog.com/cs/)')).toBe(
      '<a href="https://keepachangelog.com/cs/" target="_blank" rel="noopener noreferrer">Keep a Changelog</a>',
    );
    expect(formatInline('**a** a `b`')).toBe('<strong>a</strong> a <code>b</code>');
  });

  it('uvnitř kódu se tučné ani odkaz nepřevádí', () => {
    expect(formatInline('`**x**`')).toBe('<code>**x**</code>');
    expect(formatInline('`[a](b)`')).toBe('<code>[a](b)</code>');
  });

  it('kód uvnitř tučného a odkazu zůstane kódem', () => {
    expect(formatInline('**Parser (`jvf-parser`) nově**')).toBe('<strong>Parser (<code>jvf-parser</code>) nově</strong>');
    expect(formatInline('[`a`](u)')).toBe('<a href="u" target="_blank" rel="noopener noreferrer"><code>a</code></a>');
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

  it('citace se nevypíše jako text se znakem „>"; vnořené odrážky jsou vnořený seznam', () => {
    for (const v of versions) expect(v.bodyHtml, v.heading).not.toMatch(/<(p|li)>&gt;/);
    expect(versions.some((v) => /<li>[^\n]*\n<ul>\n/.test(v.bodyHtml))).toBe(true);
  });

  it('každá vydaná verze má obsah', () => {
    for (const v of versions) {
      if (/unreleased/i.test(v.heading)) continue;
      expect(v.bodyHtml, v.heading).not.toBe('');
    }
  });
});
