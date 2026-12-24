import { describe, expect, it } from 'vitest';
import { nextRovingIndex, resolveFocusKey } from './rovingFocus';

describe('nextRovingIndex — šipky, Home, End', () => {
  it('šipka dolů / nahoru = další / předchozí položka', () => {
    expect(nextRovingIndex('ArrowDown', 2, 5)).toBe(3);
    expect(nextRovingIndex('ArrowUp', 2, 5)).toBe(1);
  });

  it('na koncích seznamu se nepřetáčí', () => {
    expect(nextRovingIndex('ArrowDown', 4, 5)).toBe(4);
    expect(nextRovingIndex('ArrowUp', 0, 5)).toBe(0);
  });

  it('Home / End = první / poslední', () => {
    expect(nextRovingIndex('Home', 3, 5)).toBe(0);
    expect(nextRovingIndex('End', 1, 5)).toBe(4);
  });

  it('položka mimo seznam (-1, např. skrytá) → šipky začnou od první', () => {
    expect(nextRovingIndex('ArrowDown', -1, 5)).toBe(0);
    expect(nextRovingIndex('ArrowUp', -1, 5)).toBe(0);
  });

  it('prázdný seznam a jiné klávesy → null', () => {
    expect(nextRovingIndex('ArrowDown', 0, 0)).toBeNull();
    expect(nextRovingIndex('End', -1, 0)).toBeNull();
    expect(nextRovingIndex('ArrowRight', 1, 5)).toBeNull();
    expect(nextRovingIndex('Enter', 1, 5)).toBeNull();
    expect(nextRovingIndex('PageDown', 1, 5)).toBeNull();
  });
});

describe('resolveFocusKey — fokus po přestavbě seznamu (R5)', () => {
  const before = ['g:A', 'r:A1', 'r:A2', 'g:B', 'r:B1'];

  it('položka v seznamu zůstala → stejný klíč', () => {
    expect(resolveFocusKey('r:A2', before, ['g:A', 'r:A1', 'r:A2', 'g:B'])).toBe('r:A2');
  });

  it('položka zmizela (filtr) → nejbližší předchozí, která zůstala', () => {
    expect(resolveFocusKey('r:A2', before, ['g:A', 'g:B', 'r:B1'])).toBe('g:A');
    expect(resolveFocusKey('r:B1', before, ['g:A', 'r:A1'])).toBe('r:A1');
  });

  it('nic předchozího nezůstalo → nejbližší následující', () => {
    expect(resolveFocusKey('r:A1', before, ['r:A2', 'g:B'])).toBe('r:A2');
  });

  it('bez předchozí položky nebo klíč neznámý → první dostupná', () => {
    expect(resolveFocusKey(null, [], ['g:B', 'r:B1'])).toBe('g:B');
    expect(resolveFocusKey('x', before, ['g:B', 'r:B1'])).toBe('g:B');
    // Ze starého pořadí nezbylo nic → první dostupná v novém.
    expect(resolveFocusKey('r:A1', before, ['g:C'])).toBe('g:C');
  });

  it('prázdný seznam → null', () => {
    expect(resolveFocusKey('r:A1', before, [])).toBeNull();
    expect(resolveFocusKey(null, [], [])).toBeNull();
  });
});
