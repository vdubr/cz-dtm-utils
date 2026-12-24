import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearSelection, getSelection, setSelection, subscribeSelection } from './selection';

const PRVEK = { elementName: 'BudovaPlocha', objectId: 'B1', source: 'features' } as const;
const CHYBA = { elementName: 'HraniceStavby', objectId: 'H7', source: 'errors' } as const;

beforeEach(() => {
  clearSelection();
});

describe('selection — stav', () => {
  it('výchozí stav: nic vybráno', () => {
    expect(getSelection()).toBeNull();
  });

  it('setSelection uloží výběr (kopii, ne předaný objekt)', () => {
    const sel = { ...PRVEK };
    setSelection(sel);
    expect(getSelection()).toEqual(PRVEK);
    expect(getSelection()).not.toBe(sel);
  });

  it('nový výběr nahradí předchozí — i z jiného panelu (vyhrává poslední)', () => {
    setSelection(CHYBA);
    setSelection(PRVEK);
    expect(getSelection()).toEqual(PRVEK);
  });

  it('clearSelection bez zdroje zruší jakýkoli výběr', () => {
    setSelection(CHYBA);
    clearSelection();
    expect(getSelection()).toBeNull();
  });

  it('clearSelection se zdrojem zruší jen výběr z daného panelu', () => {
    setSelection(PRVEK);
    clearSelection('errors');
    expect(getSelection()).toEqual(PRVEK);
    clearSelection('features');
    expect(getSelection()).toBeNull();
  });

  it('setSelection(null) výběr zruší', () => {
    setSelection(PRVEK);
    setSelection(null);
    expect(getSelection()).toBeNull();
  });
});

describe('selection — posluchači', () => {
  it('volá se jen při změně, s novým výběrem', () => {
    const listener = vi.fn();
    const off = subscribeSelection(listener);
    setSelection(PRVEK);
    setSelection({ ...PRVEK }); // stejný výběr → bez oznámení
    clearSelection('errors'); // jiný zdroj → beze změny
    clearSelection('features');
    clearSelection(); // už nic vybráno
    expect(listener.mock.calls).toEqual([[PRVEK], [null]]);
    off();
    setSelection(CHYBA);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('stejné id v jiném panelu je změna', () => {
    const listener = vi.fn();
    subscribeSelection(listener);
    setSelection(PRVEK);
    setSelection({ ...PRVEK, source: 'errors' });
    expect(listener).toHaveBeenCalledTimes(2);
  });
});
