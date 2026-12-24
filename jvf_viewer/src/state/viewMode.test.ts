import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getIs3dActive,
  notifyViewModeApplied,
  onViewModeApplied,
  onViewModeChange,
  setIs3dActive,
} from './viewMode';

/** Modul nemá `reset*` — výchozí stav (2D) se nastaví ručně. */
beforeEach(() => {
  setIs3dActive(false);
});

describe('viewMode — stav', () => {
  it('výchozí stav je 2D', () => {
    expect(getIs3dActive()).toBe(false);
  });

  it('setIs3dActive přepíná příznak', () => {
    setIs3dActive(true);
    expect(getIs3dActive()).toBe(true);
    setIs3dActive(false);
    expect(getIs3dActive()).toBe(false);
  });
});

describe('viewMode — onViewModeChange', () => {
  it('oznamuje jen skutečnou změnu, s novou hodnotou', () => {
    const listener = vi.fn();
    const off = onViewModeChange(listener);
    setIs3dActive(false);
    expect(listener).not.toHaveBeenCalled();
    setIs3dActive(true);
    setIs3dActive(true);
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith(true);
    setIs3dActive(false);
    expect(listener).toHaveBeenCalledTimes(2);
    expect(listener).toHaveBeenLastCalledWith(false);
    off();
  });

  it('posluchač vidí už nový stav přes getIs3dActive', () => {
    let seen: boolean | null = null;
    const off = onViewModeChange(() => { seen = getIs3dActive(); });
    setIs3dActive(true);
    expect(seen).toBe(true);
    off();
  });

  it('po odhlášení posluchač nic nedostane', () => {
    const listener = vi.fn();
    const off = onViewModeChange(listener);
    off();
    setIs3dActive(true);
    expect(listener).not.toHaveBeenCalled();
  });

  it('změna příznaku nevolá posluchače onViewModeApplied', () => {
    const applied = vi.fn();
    const off = onViewModeApplied(applied);
    setIs3dActive(true);
    expect(applied).not.toHaveBeenCalled();
    off();
  });
});

describe('viewMode — onViewModeApplied', () => {
  it('notifyViewModeApplied volá posluchače v pořadí přihlášení', () => {
    const order: string[] = [];
    const offA = onViewModeApplied(() => order.push('chyby'));
    const offB = onViewModeApplied(() => order.push('prvky'));
    notifyViewModeApplied();
    expect(order).toEqual(['chyby', 'prvky']);
    offA();
    offB();
  });

  it('po odhlášení posluchač nic nedostane', () => {
    const listener = vi.fn();
    const off = onViewModeApplied(listener);
    off();
    notifyViewModeApplied();
    expect(listener).not.toHaveBeenCalled();
  });
});
