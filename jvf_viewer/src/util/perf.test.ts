import { afterEach, describe, expect, it } from 'vitest';
import { startMeasure, timed } from './perf';

const jvfMeasures = (): PerformanceEntry[] =>
  performance.getEntriesByType('measure').filter((m) => m.name.startsWith('jvf:'));

afterEach(() => {
  performance.clearMeasures();
  performance.clearMarks();
});

describe('timed', () => {
  it('vrátí výsledek a zapíše značku jvf:<name>; startovní značku uklidí', () => {
    expect(timed('parse', () => 42)).toBe(42);
    expect(jvfMeasures().map((m) => m.name)).toEqual(['jvf:parse']);
    expect(performance.getEntriesByType('mark')).toHaveLength(0);
  });

  it('změří i úsek, který vyhodí výjimku, a výjimku propustí', () => {
    expect(() => timed('topology', () => { throw new Error('x'); })).toThrow('x');
    expect(jvfMeasures().map((m) => m.name)).toEqual(['jvf:topology']);
  });
});

describe('startMeasure', () => {
  it('ukončení zapíše značku jen jednou', () => {
    const end = startMeasure('render2d');
    end();
    end();
    expect(jvfMeasures().map((m) => m.name)).toEqual(['jvf:render2d']);
  });

  it('souběžná měření téhož jména se nepletou', () => {
    const a = startMeasure('rebuild');
    const b = startMeasure('rebuild');
    b();
    a();
    expect(jvfMeasures()).toHaveLength(2);
  });
});
