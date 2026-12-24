import { beforeEach, describe, expect, it, vi } from 'vitest';
import { dtm, objektovyTyp, zaznam } from '../testing/dtm';
import {
  ATTR_EMPTY,
  LEVEL_NONE,
  attrValueKey,
  clearAttributeFilter,
  countFilteredRecords,
  filterDtmForExport,
  getAttributeFilter,
  getContentPartFilter,
  isAttributeVisible,
  isContentPartVisible,
  isFeatureFilterActive,
  isLevelVisible,
  isProjectVisible,
  levelKeyLabel,
  matchesFeatureFilter,
  resetFeatureFilter,
  resolveLevelKey,
  setAttributeFilter,
  setContentPartFilter,
  setLevelVisible,
  setProjectVisible,
  subscribeFeatureFilter,
} from './featureFilter';
import { addProject, clearProjects } from './projects';

beforeEach(() => {
  resetFeatureFilter();
  clearProjects();
});

/** Záznam s úrovní umístění ZPS (číslo i text, jak je vrací parser). */
const naUrovni = (level: number | string | null, attributes: Record<string, string | number> = {}) =>
  zaznam({ attributes: level === null ? attributes : { UrovenUmisteniObjektuZPS: level, ...attributes } });

describe('úroveň umístění', () => {
  it('resolveLevelKey: ZPS / TI / DI atribut, text i číslo, bez atributu → LEVEL_NONE', () => {
    expect(resolveLevelKey(naUrovni(0))).toBe('0');
    expect(resolveLevelKey(naUrovni(-2))).toBe('-2');
    expect(resolveLevelKey(naUrovni('1'))).toBe('1');
    expect(resolveLevelKey(zaznam({ attributes: { UrovenUmisteniObjektuTI: -1 } }))).toBe('-1');
    expect(resolveLevelKey(zaznam({ attributes: { UrovenUmisteniObjektuDI: 3 } }))).toBe('3');
    expect(resolveLevelKey(naUrovni(null))).toBe(LEVEL_NONE);
    expect(resolveLevelKey(naUrovni(''))).toBe(LEVEL_NONE);
    expect(resolveLevelKey(naUrovni('x'))).toBe(LEVEL_NONE);
  });

  it('levelKeyLabel', () => {
    expect(levelKeyLabel('1')).toBe('+1');
    expect(levelKeyLabel('0')).toBe('0');
    // záporná úroveň s typografickým minus (U+2212), klíč filtru zůstává `-1`
    expect(levelKeyLabel('-1')).toBe('−1');
    expect(levelKeyLabel('-3')).toBe('−3');
    expect(levelKeyLabel(LEVEL_NONE)).toBe('bez úrovně');
  });

  it('výchozí stav: každá úroveň viditelná, i bez klíče', () => {
    expect(isLevelVisible('0')).toBe(true);
    expect(isLevelVisible(LEVEL_NONE)).toBe(true);
    expect(isLevelVisible(undefined)).toBe(true);
  });

  it('setLevelVisible skryje jen danou úroveň; undefined = LEVEL_NONE', () => {
    setLevelVisible('-1', false);
    expect(isLevelVisible('-1')).toBe(false);
    expect(isLevelVisible('0')).toBe(true);
    expect(isLevelVisible(undefined)).toBe(true);
    setLevelVisible(LEVEL_NONE, false);
    expect(isLevelVisible(undefined)).toBe(false);
    setLevelVisible('-1', true);
    expect(isLevelVisible('-1')).toBe(true);
  });

  it('setLevelVisible oznamuje jen skutečnou změnu', () => {
    const listener = vi.fn();
    const off = subscribeFeatureFilter(listener);
    setLevelVisible('0', true);
    expect(listener).not.toHaveBeenCalled();
    setLevelVisible('0', false);
    setLevelVisible('0', false);
    expect(listener).toHaveBeenCalledTimes(1);
    setLevelVisible('0', true);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });
});

describe('projekt', () => {
  it('výchozí stav a skrytí projektu; null se nikdy neskrývá', () => {
    expect(isProjectVisible('P1')).toBe(true);
    setProjectVisible('P1', false);
    expect(isProjectVisible('P1')).toBe(false);
    expect(isProjectVisible('P2')).toBe(true);
    expect(isProjectVisible(null)).toBe(true);
    expect(isProjectVisible(undefined)).toBe(true);
    setProjectVisible('P1', true);
    expect(isProjectVisible('P1')).toBe(true);
  });

  it('setProjectVisible oznamuje jen skutečnou změnu', () => {
    const listener = vi.fn();
    const off = subscribeFeatureFilter(listener);
    setProjectVisible('P1', true);
    expect(listener).not.toHaveBeenCalled();
    setProjectVisible('P1', false);
    setProjectVisible('P1', false);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });
});

describe('obsahová část', () => {
  it('výchozí stav: prázdný výběr = všechny části', () => {
    expect(getContentPartFilter().size).toBe(0);
    expect(isContentPartVisible('ZPS')).toBe(true);
  });

  it('výběr více částí; prvek bez části se neskrývá', () => {
    setContentPartFilter(['ZPS', 'TI']);
    expect([...getContentPartFilter()]).toEqual(['ZPS', 'TI']);
    expect(isContentPartVisible('ZPS')).toBe(true);
    expect(isContentPartVisible('TI')).toBe(true);
    expect(isContentPartVisible('DI')).toBe(false);
    expect(isContentPartVisible(null)).toBe(true);
    expect(isContentPartVisible(undefined)).toBe(true);
    setContentPartFilter([]);
    expect(isContentPartVisible('DI')).toBe(true);
  });

  it('setContentPartFilter oznamuje jen změnu množiny (pořadí ani duplicity nerozhodují)', () => {
    const listener = vi.fn();
    const off = subscribeFeatureFilter(listener);
    setContentPartFilter([]);
    expect(listener).not.toHaveBeenCalled();
    setContentPartFilter(['ZPS', 'TI']);
    setContentPartFilter(['TI', 'ZPS', 'TI']);
    expect(listener).toHaveBeenCalledTimes(1);
    setContentPartFilter(['TI']);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });
});

describe('hodnota atributu', () => {
  it('attrValueKey: text oříznutý, čísla a bool textem, chybějící → ATTR_EMPTY', () => {
    expect(attrValueKey(' PS 02-01-71 ')).toBe('PS 02-01-71');
    expect(attrValueKey(1021193)).toBe('1021193');
    expect(attrValueKey(false)).toBe('false');
    expect(attrValueKey(null)).toBe(ATTR_EMPTY);
    expect(attrValueKey(undefined)).toBe(ATTR_EMPTY);
    expect(attrValueKey('   ')).toBe(ATTR_EMPTY);
  });

  it('setAttributeFilter / clearAttributeFilter — stav', () => {
    expect(getAttributeFilter()).toBeNull();
    setAttributeFilter('CisStaOb', ['1', ATTR_EMPTY]);
    const f = getAttributeFilter();
    expect(f?.name).toBe('CisStaOb');
    expect([...(f?.values ?? [])]).toEqual(['1', ATTR_EMPTY]);
    clearAttributeFilter();
    expect(getAttributeFilter()).toBeNull();
  });

  it('isAttributeVisible: bez filtru vždy; s filtrem podle klíče hodnoty (číslo = text)', () => {
    expect(isAttributeVisible(null)).toBe(true);
    setAttributeFilter('CisStaOb', ['1021193']);
    expect(isAttributeVisible({ CisStaOb: 1021193 })).toBe(true);
    expect(isAttributeVisible({ CisStaOb: '1021193' })).toBe(true);
    expect(isAttributeVisible({ CisStaOb: 'jiné' })).toBe(false);
    expect(isAttributeVisible({})).toBe(false);
    expect(isAttributeVisible(null)).toBe(false);
    setAttributeFilter('CisStaOb', [ATTR_EMPTY]);
    expect(isAttributeVisible({})).toBe(true);
    expect(isAttributeVisible(undefined)).toBe(true);
  });

  it('setAttributeFilter oznamuje jen změnu; clearAttributeFilter jen při aktivním filtru', () => {
    const listener = vi.fn();
    const off = subscribeFeatureFilter(listener);
    clearAttributeFilter();
    expect(listener).not.toHaveBeenCalled();
    setAttributeFilter('A', ['1', '2']);
    setAttributeFilter('A', ['2', '1']);
    expect(listener).toHaveBeenCalledTimes(1);
    setAttributeFilter('B', ['1', '2']); // jiný atribut, stejné hodnoty
    expect(listener).toHaveBeenCalledTimes(2);
    setAttributeFilter('B', ['1']);
    expect(listener).toHaveBeenCalledTimes(3);
    clearAttributeFilter();
    expect(listener).toHaveBeenCalledTimes(4);
    off();
  });
});

describe('matchesFeatureFilter — průnik dimenzí', () => {
  it('bez filtru projde každý záznam (i bez úrovně a projektu)', () => {
    expect(matchesFeatureFilter(naUrovni(null))).toBe(true);
    expect(matchesFeatureFilter(naUrovni(1))).toBe(true);
  });

  it('úroveň × projekt × atribut', () => {
    const a = naUrovni(0, { CisStaOb: 'S1' });
    const b = naUrovni(-1, { CisStaOb: 'S1' });
    const c = naUrovni(0, { CisStaOb: 'S2' });
    const d = naUrovni(null, { CisStaOb: 'S1' });
    const e = naUrovni(0, { CisStaOb: 'S1' });
    const p1 = addProject('a.xml', dtm([objektovyTyp('BudovaPlocha', [a, b, c, d])]))!;
    const p2 = addProject('b.xml', dtm([objektovyTyp('BudovaPlocha', [e])]))!;

    setLevelVisible('-1', false);
    setProjectVisible(p2.id, false);
    setAttributeFilter('CisStaOb', ['S1']);

    expect(matchesFeatureFilter(a)).toBe(true);
    expect(matchesFeatureFilter(b)).toBe(false); // skrytá úroveň
    expect(matchesFeatureFilter(c)).toBe(false); // jiná hodnota atributu
    expect(matchesFeatureFilter(d)).toBe(true); // bez úrovně, LEVEL_NONE neskrytá
    expect(matchesFeatureFilter(e)).toBe(false); // skrytý projekt
    expect(p1.id).not.toBe(p2.id);

    setLevelVisible(LEVEL_NONE, false);
    expect(matchesFeatureFilter(d)).toBe(false);
  });

  it('záznam bez zaregistrovaného projektu skrytí projektu neovlivní', () => {
    setProjectVisible('P1', false);
    expect(matchesFeatureFilter(naUrovni(0))).toBe(true);
  });

  it('obsahová část matchesFeatureFilter neovlivní (je vlastností typu)', () => {
    setContentPartFilter(['TI']);
    expect(matchesFeatureFilter(naUrovni(0))).toBe(true);
  });
});

describe('filterDtmForExport a countFilteredRecords', () => {
  const build = () => {
    const zps0 = naUrovni(0);
    const zpsMinus1 = naUrovni(-1);
    const zpsBez = naUrovni(null);
    const ti0 = naUrovni(0);
    const zpsJenMinus1 = naUrovni(-1);
    const data = dtm([
      objektovyTyp('BudovaPlocha', [zps0, zpsMinus1, zpsBez], 'ZPS'),
      objektovyTyp('TrasaVedeni', [ti0], 'TI'),
      objektovyTyp('Schody', [zpsJenMinus1], 'ZPS'),
    ]);
    return { data, zps0, zpsBez, ti0 };
  };

  it('bez filtru: vše, ale vždy nová kopie (objekty i dtm)', () => {
    const { data } = build();
    const out = filterDtmForExport(data);
    expect(out).not.toBe(data);
    expect(out.objekty).not.toBe(data.objekty);
    expect(out.objekty.map((o) => o.zaznamy.length)).toEqual([3, 1, 1]);
    expect(out.verze).toBe(data.verze);
    expect(countFilteredRecords(data.objekty)).toBe(5);
  });

  it('úroveň: vynechá skryté záznamy a typy, které zůstanou prázdné; vstup nemění', () => {
    const { data, zps0, zpsBez, ti0 } = build();
    setLevelVisible('-1', false);
    const out = filterDtmForExport(data);
    expect(out.objekty.map((o) => o.elementName)).toEqual(['BudovaPlocha', 'TrasaVedeni']);
    expect(out.objekty[0]!.zaznamy).toEqual([zps0, zpsBez]);
    expect(out.objekty[1]!.zaznamy).toEqual([ti0]);
    expect(data.objekty[0]!.zaznamy).toHaveLength(3);
    expect(countFilteredRecords(data.objekty)).toBe(3);
  });

  it('obsahová část: jen typy vybraných částí', () => {
    const { data } = build();
    setContentPartFilter(['TI']);
    expect(filterDtmForExport(data).objekty.map((o) => o.elementName)).toEqual(['TrasaVedeni']);
    expect(countFilteredRecords(data.objekty)).toBe(1);
  });

  it('průnik části a úrovně', () => {
    const { data } = build();
    setContentPartFilter(['ZPS']);
    setLevelVisible(LEVEL_NONE, false);
    setLevelVisible('-1', false);
    const out = filterDtmForExport(data);
    expect(out.objekty.map((o) => [o.elementName, o.zaznamy.length])).toEqual([['BudovaPlocha', 1]]);
    expect(countFilteredRecords(data.objekty)).toBe(1);
  });
});

describe('isFeatureFilterActive a resetFeatureFilter', () => {
  it('aktivní při kterékoli dimenzi', () => {
    expect(isFeatureFilterActive()).toBe(false);
    setLevelVisible('0', false);
    expect(isFeatureFilterActive()).toBe(true);
    resetFeatureFilter();
    setProjectVisible('P1', false);
    expect(isFeatureFilterActive()).toBe(true);
    resetFeatureFilter();
    setContentPartFilter(['ZPS']);
    expect(isFeatureFilterActive()).toBe(true);
    resetFeatureFilter();
    setAttributeFilter('A', []);
    expect(isFeatureFilterActive()).toBe(true);
    resetFeatureFilter();
    expect(isFeatureFilterActive()).toBe(false);
  });

  it('reset vyčistí všechny dimenze najednou', () => {
    setLevelVisible('0', false);
    setProjectVisible('P1', false);
    setContentPartFilter(['ZPS']);
    setAttributeFilter('A', ['1']);
    resetFeatureFilter();
    expect(isLevelVisible('0')).toBe(true);
    expect(isProjectVisible('P1')).toBe(true);
    expect(getContentPartFilter().size).toBe(0);
    expect(getAttributeFilter()).toBeNull();
  });

  it('reset oznamuje jednou a jen při aktivním filtru', () => {
    const listener = vi.fn();
    const off = subscribeFeatureFilter(listener);
    resetFeatureFilter();
    expect(listener).not.toHaveBeenCalled();
    setLevelVisible('0', false);
    setProjectVisible('P1', false);
    listener.mockClear();
    resetFeatureFilter();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('po odhlášení posluchač nic nedostane', () => {
    const listener = vi.fn();
    const off = subscribeFeatureFilter(listener);
    off();
    setLevelVisible('0', false);
    setContentPartFilter(['ZPS']);
    resetFeatureFilter();
    expect(listener).not.toHaveBeenCalled();
  });
});
