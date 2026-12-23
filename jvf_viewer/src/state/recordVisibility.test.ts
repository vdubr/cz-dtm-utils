import { beforeEach, describe, expect, it } from 'vitest';
import { isRecordVisible, type RecordTags } from './recordVisibility';
import { setChangesetFlags, setShowZapis } from './changesetToggle';
import {
  LEVEL_NONE,
  resetFeatureFilter,
  setAttributeFilter,
  setContentPartFilter,
  setLevelVisible,
  setProjectVisible,
} from './featureFilter';
import { resetLayerVisibility, setLayerVisible } from './layerVisibility';

const IN_3D = { includeLayer: true } as const;
const IN_2D = { includeLayer: false } as const;

/** Záznam se všemi značkami (vrstva, nový, úroveň 0, projekt P1, ZPS, atribut). */
const tags = (over: Partial<RecordTags> = {}): RecordTags => ({
  layerKey: 'BudovaPlocha',
  zapis: 'i',
  level: '0',
  projectId: 'P1',
  part: 'ZPS',
  attrs: { CisStaOb: 'SO 01' },
  ...over,
});

beforeEach(() => {
  resetLayerVisibility();
  resetFeatureFilter();
  // Výchozí stav po načtení changesetu: všechny typy změn zobrazené.
  setChangesetFlags({ highlight: true, show: { i: true, u: true, d: true } });
});

describe('isRecordVisible — bez aktivních přepínačů', () => {
  it('záznam se značkami je vidět ve 2D i 3D', () => {
    expect(isRecordVisible(tags(), IN_3D)).toBe(true);
    expect(isRecordVisible(tags(), IN_2D)).toBe(true);
  });

  it('záznam bez značek je vidět vždy (i při aktivních filtrech)', () => {
    setLayerVisible('BudovaPlocha', false);
    setLevelVisible(LEVEL_NONE, false);
    setContentPartFilter(['TI']);
    setAttributeFilter('CisStaOb', ['SO 02']);
    expect(isRecordVisible(undefined, IN_3D)).toBe(true);
    expect(isRecordVisible(undefined, IN_2D)).toBe(true);
  });
});

describe('isRecordVisible — jednotlivé dimenze', () => {
  it('vrstva: jen s includeLayer (3D); ve 2D ji nese OL vrstva', () => {
    setLayerVisible('BudovaPlocha', false);
    expect(isRecordVisible(tags(), IN_3D)).toBe(false);
    expect(isRecordVisible(tags(), IN_2D)).toBe(true);
    expect(isRecordVisible(tags({ layerKey: 'LesPlocha' }), IN_3D)).toBe(true);
    // Bez klíče vrstvy vrstva záznam neskrývá.
    expect(isRecordVisible(tags({ layerKey: undefined }), IN_3D)).toBe(true);
  });

  it('vrstva s prefixem projektu: skrytí v jednom projektu neskryje druhý', () => {
    setLayerVisible('P1:BudovaPlocha', false);
    expect(isRecordVisible(tags({ layerKey: 'P1:BudovaPlocha' }), IN_3D)).toBe(false);
    expect(isRecordVisible(tags({ layerKey: 'P2:BudovaPlocha' }), IN_3D)).toBe(true);
  });

  it('typ změny vypnutý v kartě Změny skryje jen záznamy toho typu', () => {
    setShowZapis('d', false);
    expect(isRecordVisible(tags({ zapis: 'd' }), IN_2D)).toBe(false);
    expect(isRecordVisible(tags({ zapis: 'd' }), IN_3D)).toBe(false);
    expect(isRecordVisible(tags({ zapis: 'i' }), IN_2D)).toBe(true);
    // Nezměněný záznam (r) ani záznam bez zápisu přepínače neskrývají.
    expect(isRecordVisible(tags({ zapis: 'r' }), IN_2D)).toBe(true);
    expect(isRecordVisible(tags({ zapis: undefined }), IN_2D)).toBe(true);
  });

  it('všechny typy změn vypnuté → skryté i/u/d, nezměněné vidět', () => {
    setChangesetFlags({ show: { i: false, u: false, d: false } });
    for (const z of ['i', 'u', 'd']) expect(isRecordVisible(tags({ zapis: z }), IN_3D)).toBe(false);
    expect(isRecordVisible(tags({ zapis: 'r' }), IN_3D)).toBe(true);
  });

  it('úroveň umístění; záznam bez úrovně patří do „bez úrovně"', () => {
    setLevelVisible('0', false);
    expect(isRecordVisible(tags(), IN_2D)).toBe(false);
    expect(isRecordVisible(tags({ level: '-1' }), IN_2D)).toBe(true);
    expect(isRecordVisible(tags({ level: undefined }), IN_2D)).toBe(true);
    setLevelVisible(LEVEL_NONE, false);
    expect(isRecordVisible(tags({ level: undefined }), IN_2D)).toBe(false);
    expect(isRecordVisible(tags({ level: LEVEL_NONE }), IN_2D)).toBe(false);
  });

  it('projekt; záznam bez provenience se neskrývá', () => {
    setProjectVisible('P1', false);
    expect(isRecordVisible(tags(), IN_2D)).toBe(false);
    expect(isRecordVisible(tags({ projectId: 'P2' }), IN_2D)).toBe(true);
    expect(isRecordVisible(tags({ projectId: null }), IN_2D)).toBe(true);
  });

  it('obsahová část; prvek bez části se neskrývá', () => {
    setContentPartFilter(['TI']);
    expect(isRecordVisible(tags(), IN_2D)).toBe(false);
    expect(isRecordVisible(tags({ part: 'TI' }), IN_2D)).toBe(true);
    expect(isRecordVisible(tags({ part: undefined }), IN_2D)).toBe(true);
  });

  it('hodnota atributu (číslo i text porovnané textově, prázdná hodnota)', () => {
    setAttributeFilter('CisStaOb', ['SO 01', '42']);
    expect(isRecordVisible(tags(), IN_2D)).toBe(true);
    expect(isRecordVisible(tags({ attrs: { CisStaOb: 42 } }), IN_2D)).toBe(true);
    expect(isRecordVisible(tags({ attrs: { CisStaOb: 'SO 02' } }), IN_2D)).toBe(false);
    // Bez atributu = prázdná hodnota, která ve filtru není.
    expect(isRecordVisible(tags({ attrs: {} }), IN_2D)).toBe(false);
    expect(isRecordVisible(tags({ attrs: undefined }), IN_2D)).toBe(false);
  });
});

describe('isRecordVisible — průnik dimenzí', () => {
  it('záznam je vidět, jen když projde všemi dimenzemi', () => {
    setLevelVisible('1', false);
    setContentPartFilter(['ZPS']);
    setShowZapis('u', false);
    expect(isRecordVisible(tags(), IN_3D)).toBe(true);
    expect(isRecordVisible(tags({ level: '1' }), IN_3D)).toBe(false);
    expect(isRecordVisible(tags({ part: 'DI' }), IN_3D)).toBe(false);
    expect(isRecordVisible(tags({ zapis: 'u' }), IN_3D)).toBe(false);
  });

  it('zobrazení jedné dimenze neodkryje záznam skrytý jinou', () => {
    setLayerVisible('BudovaPlocha', false);
    setLevelVisible('0', false);
    setLevelVisible('0', true); // úroveň zpět
    expect(isRecordVisible(tags(), IN_3D)).toBe(false); // vrstva pořád skrytá
    setLayerVisible('BudovaPlocha', true);
    expect(isRecordVisible(tags(), IN_3D)).toBe(true);
  });
});
