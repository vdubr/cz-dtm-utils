import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isChangesetZapis,
  isHighlightZapis,
  isShowZapis,
  setChangesetFlags,
  setHighlightZapis,
  setShowZapis,
  shouldHighlightZapis,
  subscribeChangesetToggle,
} from './changesetToggle';

/** Modul nemá `reset*` — výchozí stav (vše skryté, „Obarvit změny" zapnuté) se nastaví ručně (R6). */
beforeEach(() => {
  setChangesetFlags({ highlight: true, show: { i: false, u: false, d: false } });
});

describe('isChangesetZapis', () => {
  it('jen i / u / d', () => {
    expect(isChangesetZapis('i')).toBe(true);
    expect(isChangesetZapis('u')).toBe(true);
    expect(isChangesetZapis('d')).toBe(true);
    expect(isChangesetZapis('r')).toBe(false);
    expect(isChangesetZapis('I')).toBe(false);
    expect(isChangesetZapis(undefined)).toBe(false);
    expect(isChangesetZapis(null)).toBe(false);
  });
});

describe('changesetToggle — stav', () => {
  it('výchozí stav: žádný typ zobrazený, zvýraznění zapnuté', () => {
    expect(isShowZapis('i')).toBe(false);
    expect(isShowZapis('u')).toBe(false);
    expect(isShowZapis('d')).toBe(false);
    expect(isHighlightZapis()).toBe(true);
  });

  it('setShowZapis mění jen daný typ', () => {
    setShowZapis('u', true);
    expect(isShowZapis('u')).toBe(true);
    expect(isShowZapis('i')).toBe(false);
    expect(isShowZapis('d')).toBe(false);
    setShowZapis('u', false);
    expect(isShowZapis('u')).toBe(false);
  });

  it('setHighlightZapis', () => {
    setHighlightZapis(false);
    expect(isHighlightZapis()).toBe(false);
    setHighlightZapis(true);
    expect(isHighlightZapis()).toBe(true);
  });

  it('setChangesetFlags nastaví víc flagů najednou, chybějící nechá', () => {
    setChangesetFlags({ show: { i: true, d: true } });
    expect([isShowZapis('i'), isShowZapis('u'), isShowZapis('d')]).toEqual([true, false, true]);
    expect(isHighlightZapis()).toBe(true);
    setChangesetFlags({ highlight: false });
    expect(isHighlightZapis()).toBe(false);
    expect([isShowZapis('i'), isShowZapis('u'), isShowZapis('d')]).toEqual([true, false, true]);
  });

  it('shouldHighlightZapis = typ zobrazený a zvýraznění zapnuté', () => {
    expect(shouldHighlightZapis('i')).toBe(false); // nezobrazený
    setShowZapis('i', true);
    expect(shouldHighlightZapis('i')).toBe(true);
    expect(shouldHighlightZapis('u')).toBe(false);
    setHighlightZapis(false);
    expect(shouldHighlightZapis('i')).toBe(false);
  });
});

describe('changesetToggle — posluchači', () => {
  it('setShowZapis oznamuje jen skutečnou změnu', () => {
    const listener = vi.fn();
    const off = subscribeChangesetToggle(listener);
    setShowZapis('i', false);
    expect(listener).not.toHaveBeenCalled();
    setShowZapis('i', true);
    setShowZapis('i', true);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('setHighlightZapis oznamuje jen skutečnou změnu', () => {
    const listener = vi.fn();
    const off = subscribeChangesetToggle(listener);
    setHighlightZapis(true);
    expect(listener).not.toHaveBeenCalled();
    setHighlightZapis(false);
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('setChangesetFlags oznámí víc změn jen jednou a beze změny vůbec', () => {
    const listener = vi.fn();
    const off = subscribeChangesetToggle(listener);
    setChangesetFlags({ highlight: false, show: { i: true, u: true, d: true } });
    expect(listener).toHaveBeenCalledTimes(1);
    setChangesetFlags({ highlight: false, show: { i: true, u: true, d: true } });
    setChangesetFlags({});
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('po odhlášení posluchač nic nedostane', () => {
    const listener = vi.fn();
    const off = subscribeChangesetToggle(listener);
    off();
    setShowZapis('d', true);
    expect(listener).not.toHaveBeenCalled();
  });
});
