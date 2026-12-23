import { describe, expect, it } from 'vitest';
import { CONTENT_PART_ORDER, compareContentParts, contentPartTitle } from './contentParts';

describe('compareContentParts', () => {
  it('známé části podle CONTENT_PART_ORDER', () => {
    const shuffled = [...CONTENT_PART_ORDER].reverse();
    expect(shuffled.sort(compareContentParts)).toEqual([...CONTENT_PART_ORDER]);
  });

  it('neznámé části na konec, mezi sebou abecedně (česky)', () => {
    expect(['Zeta', 'TI', 'Čáry', 'ZPS', 'Alfa'].sort(compareContentParts)).toEqual([
      'ZPS',
      'TI',
      'Alfa',
      'Čáry',
      'Zeta',
    ]);
  });

  it('rovnost', () => {
    expect(compareContentParts('ZPS', 'ZPS')).toBe(0);
    expect(compareContentParts('X', 'X')).toBe(0);
  });
});

describe('contentPartTitle', () => {
  it('český název, neznámá část = kód', () => {
    expect(contentPartTitle('ZPS')).toBe('Základní prostorová situace');
    expect(contentPartTitle('SKLEP')).toBe('Data ze starších dokumentací (SŽ)');
    expect(contentPartTitle('XYZ')).toBe('XYZ');
  });

  it('PSPI je v pořadí, ale nemá český název', () => {
    // dnešní chování — viz resume T3
    expect(CONTENT_PART_ORDER).toContain('PSPI');
    expect(contentPartTitle('PSPI')).toBe('PSPI');
  });
});
