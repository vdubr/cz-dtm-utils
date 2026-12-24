import { describe, expect, it } from 'vitest';
import { APP_MODE_IDS, LEGACY_APP_MODE_IDS, isAppModeId, normalizeAppModeId } from './appModeIds';

describe('appModeIds', () => {
  it('pořadí nástrojů ve spouštěči', () => {
    expect(APP_MODE_IDS).toEqual(['jvf', 'udm', 'zxml']);
  });

  it('isAppModeId jen pro současná id', () => {
    expect(isAppModeId('jvf')).toBe(true);
    expect(isAppModeId('zxml')).toBe(true);
    expect(isAppModeId('jzm')).toBe(false);
    expect(isAppModeId('JVF')).toBe(false);
    expect(isAppModeId('')).toBe(false);
  });

  it('normalizeAppModeId: současné id beze změny, starší převede, neznámé → null', () => {
    expect(normalizeAppModeId('jvf')).toBe('jvf');
    expect(normalizeAppModeId('udm')).toBe('udm');
    expect(normalizeAppModeId('zxml')).toBe('zxml');
    expect(normalizeAppModeId('jzm')).toBe('zxml');
    expect(normalizeAppModeId('ZXML')).toBeNull();
    expect(normalizeAppModeId('')).toBeNull();
    expect(normalizeAppModeId('toString')).toBeNull();
  });

  it('každé starší id vede na současné', () => {
    for (const target of Object.values(LEGACY_APP_MODE_IDS)) expect(isAppModeId(target)).toBe(true);
  });
});
