import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isLayerVisible,
  resetLayerVisibility,
  setLayerVisible,
  subscribeLayerVisibility,
  toggleLayerVisible,
} from './layerVisibility';

beforeEach(() => {
  resetLayerVisibility();
});

describe('layerVisibility — stav', () => {
  it('výchozí stav: každá vrstva viditelná (i neznámá)', () => {
    expect(isLayerVisible('BudovaPlocha')).toBe(true);
    expect(isLayerVisible('')).toBe(true);
  });

  it('setLayerVisible skryje a znovu zobrazí jen danou vrstvu', () => {
    setLayerVisible('BudovaPlocha', false);
    expect(isLayerVisible('BudovaPlocha')).toBe(false);
    expect(isLayerVisible('LesPlocha')).toBe(true);
    setLayerVisible('BudovaPlocha', true);
    expect(isLayerVisible('BudovaPlocha')).toBe(true);
  });

  it('klíče vrstev s prefixem projektu jsou nezávislé', () => {
    setLayerVisible('P1:BudovaPlocha', false);
    expect(isLayerVisible('P1:BudovaPlocha')).toBe(false);
    expect(isLayerVisible('P2:BudovaPlocha')).toBe(true);
    expect(isLayerVisible('BudovaPlocha')).toBe(true);
  });

  it('toggleLayerVisible přepíná tam a zpět', () => {
    toggleLayerVisible('LesPlocha');
    expect(isLayerVisible('LesPlocha')).toBe(false);
    toggleLayerVisible('LesPlocha');
    expect(isLayerVisible('LesPlocha')).toBe(true);
  });

  it('resetLayerVisibility zobrazí všechny vrstvy', () => {
    setLayerVisible('A', false);
    setLayerVisible('B', false);
    resetLayerVisibility();
    expect(isLayerVisible('A')).toBe(true);
    expect(isLayerVisible('B')).toBe(true);
  });
});

describe('layerVisibility — posluchači', () => {
  it('setLayerVisible oznamuje jen skutečnou změnu', () => {
    const listener = vi.fn();
    const off = subscribeLayerVisibility(listener);
    setLayerVisible('A', true); // už viditelná
    expect(listener).not.toHaveBeenCalled();
    setLayerVisible('A', false);
    setLayerVisible('A', false); // už skrytá
    expect(listener).toHaveBeenCalledTimes(1);
    setLayerVisible('A', true);
    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });

  it('toggleLayerVisible oznamuje každé přepnutí', () => {
    const listener = vi.fn();
    const off = subscribeLayerVisibility(listener);
    toggleLayerVisible('A');
    toggleLayerVisible('A');
    expect(listener).toHaveBeenCalledTimes(2);
    off();
  });

  it('resetLayerVisibility oznamuje jen, když bylo něco skryté', () => {
    const listener = vi.fn();
    const off = subscribeLayerVisibility(listener);
    resetLayerVisibility();
    expect(listener).not.toHaveBeenCalled();
    setLayerVisible('A', false);
    listener.mockClear();
    resetLayerVisibility();
    expect(listener).toHaveBeenCalledTimes(1);
    off();
  });

  it('po odhlášení posluchač nic nedostane, ostatní ano', () => {
    const a = vi.fn();
    const b = vi.fn();
    const offA = subscribeLayerVisibility(a);
    const offB = subscribeLayerVisibility(b);
    offA();
    setLayerVisible('A', false);
    expect(a).not.toHaveBeenCalled();
    expect(b).toHaveBeenCalledTimes(1);
    offB();
  });
});
