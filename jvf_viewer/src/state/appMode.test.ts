import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dtm } from '../testing/dtm';
import {
  APP_MODES,
  DEFAULT_APP_MODE,
  appModeDef,
  appModeForDtm,
  appModeForVersion,
  appModeFromPath,
  appModeHref,
  getAppMode,
  isAppModeEnabled,
  onAppModeChange,
  setAppMode,
} from './appMode';

/** Režim je singleton — každý test začíná ve výchozím (v Node bez `window` = JVF). */
beforeEach(() => {
  setAppMode(DEFAULT_APP_MODE);
});

describe('appModeFromPath', () => {
  it('kořen → null (výchozí JVF řeší volající)', () => {
    expect(appModeFromPath('/')).toBeNull();
    expect(appModeFromPath('')).toBeNull();
  });

  it('cesty nástrojů dialektů, i s lomítkem a podcestou', () => {
    expect(appModeFromPath('/udm')).toBe('udm');
    expect(appModeFromPath('/zxml')).toBe('zxml');
    expect(appModeFromPath('/zxml/')).toBe('zxml');
    expect(appModeFromPath('/zxml/cokoli')).toBe('zxml');
  });

  it('starší adresa /jzm → zxml', () => {
    expect(appModeFromPath('/jzm')).toBe('zxml');
    expect(appModeFromPath('/jzm/')).toBe('zxml');
  });

  it('neznámá cesta → null', () => {
    expect(appModeFromPath('/neznamy')).toBeNull();
    expect(appModeFromPath('/about')).toBeNull();
    expect(appModeFromPath('/ZXML')).toBeNull();
  });

  it('/jvf → null: JVF žije na kořeni, ne na vlastní cestě', () => {
    expect(appModeFromPath('/jvf')).toBeNull();
  });
});

describe('definice režimů', () => {
  it('bez __APP_MODES__ (testy, vývoj) jsou zapnuté všechny nástroje', () => {
    expect(APP_MODES.map((m) => m.id)).toEqual(['jvf', 'udm', 'zxml']);
    expect(isAppModeEnabled('udm')).toBe(true);
    expect(isAppModeEnabled('zxml')).toBe(true);
  });

  it('appModeDef a appModeHref (BASE_URL = /)', () => {
    expect(appModeDef('jvf').path).toBe('');
    expect(appModeDef('zxml').label).toBe('ŽXML');
    expect(appModeHref('jvf')).toBe('/');
    expect(appModeHref('udm')).toBe('/udm');
    expect(appModeHref('zxml')).toBe('/zxml');
  });

  it('cesta každého nástroje se přečte zpět na týž nástroj', () => {
    for (const m of APP_MODES) {
      expect(appModeFromPath(appModeHref(m.id)) ?? DEFAULT_APP_MODE).toBe(m.id);
    }
  });

  it('appModeForVersion / appModeForDtm: dialekt → jeho nástroj, jinak JVF', () => {
    expect(appModeForVersion('1.4.3')).toBe('jvf');
    expect(appModeForVersion('1.5.0.1')).toBe('jvf');
    expect(appModeForVersion('udm-2.1.1')).toBe('udm');
    expect(appModeForVersion('zxml-1.5.1.6')).toBe('zxml');
    expect(appModeForVersion('zxml-1.4.2.1')).toBe('zxml');
    expect(appModeForVersion('neznama')).toBe('jvf');
    expect(appModeForDtm(dtm([], 'zxml-1.5.1.6'))).toBe('zxml');
  });
});

describe('aktuální režim', () => {
  it('výchozí režim v Node (bez window) je JVF', () => {
    expect(getAppMode()).toBe('jvf');
  });

  it('setAppMode změní režim a oznámí ho jen při změně', () => {
    const listener = vi.fn();
    const off = onAppModeChange(listener);
    setAppMode('jvf');
    expect(listener).not.toHaveBeenCalled();
    setAppMode('zxml');
    expect(getAppMode()).toBe('zxml');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenCalledWith('zxml');
    setAppMode('zxml');
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('po odhlášení posluchač nic nedostane', () => {
    const listener = vi.fn();
    const off = onAppModeChange(listener);
    off();
    setAppMode('udm');
    expect(listener).not.toHaveBeenCalled();
  });
});
