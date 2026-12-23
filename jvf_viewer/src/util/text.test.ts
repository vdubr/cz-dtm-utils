import { describe, expect, it } from 'vitest';
import { escapeHtml, joinCs, plural } from './text';

describe('joinCs', () => {
  it('prázdný výčet a jeden člen', () => {
    expect(joinCs([])).toBe('');
    expect(joinCs(['A'])).toBe('A');
  });

  it('dva a více členů spojí čárkami a „a" před posledním', () => {
    expect(joinCs(['A', 'B'])).toBe('A a B');
    expect(joinCs(['A', 'B', 'C'])).toBe('A, B a C');
  });

  it('vlastní spojka posledního členu', () => {
    expect(joinCs(['A', 'B', 'C'], ' i ')).toBe('A, B i C');
    expect(joinCs(['A', 'B'], ' nebo ')).toBe('A nebo B');
  });
});

describe('escapeHtml', () => {
  it('escapuje všech pět znaků', () => {
    expect(escapeHtml(`<a href="x">Tom & 'Jerry'</a>`)).toBe(
      '&lt;a href=&quot;x&quot;&gt;Tom &amp; &#39;Jerry&#39;&lt;/a&gt;',
    );
  });

  it('text bez speciálních znaků nechá beze změny (včetně diakritiky)', () => {
    expect(escapeHtml('Žluťoučký kůň')).toBe('Žluťoučký kůň');
    expect(escapeHtml('')).toBe('');
  });

  it('už escapovaný text escapuje znovu (ampersand)', () => {
    expect(escapeHtml('&amp;')).toBe('&amp;amp;');
  });
});

describe('plural', () => {
  const tvar = (n: number) => plural(n, 'prvek', 'prvky', 'prvků');

  it('1 → one, 2–4 → few, 0 a 5+ → many', () => {
    expect(tvar(1)).toBe('prvek');
    expect(tvar(2)).toBe('prvky');
    expect(tvar(4)).toBe('prvky');
    expect(tvar(0)).toBe('prvků');
    expect(tvar(5)).toBe('prvků');
    expect(tvar(100)).toBe('prvků');
  });

  it('desetinná a záporná čísla', () => {
    // tvar „few" je interval (1; 5), ne jen celá čísla 2–4; 21, 22 → „many"
    expect(tvar(1.5)).toBe('prvky');
    expect(tvar(-1)).toBe('prvků');
    expect(tvar(21)).toBe('prvků');
    expect(tvar(22)).toBe('prvků');
  });
});
