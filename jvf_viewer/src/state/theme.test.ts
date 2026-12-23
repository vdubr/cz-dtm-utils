import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getTheme, setTheme, subscribeTheme } from './theme';

/** Modul nemá `reset*` — výchozí stav (světlý motiv) se nastaví ručně. */
beforeEach(() => {
  setTheme('light');
});

describe('theme — stav', () => {
  it('výchozí motiv je světlý', () => {
    expect(getTheme()).toBe('light');
  });

  it('setTheme přepíná motiv', () => {
    setTheme('dark');
    expect(getTheme()).toBe('dark');
    setTheme('light');
    expect(getTheme()).toBe('light');
  });
});

describe('theme — posluchači', () => {
  it('oznamuje jen skutečnou změnu, s novou hodnotou', () => {
    const listener = vi.fn();
    const off = subscribeTheme(listener);
    setTheme('light');
    expect(listener).not.toHaveBeenCalled();
    setTheme('dark');
    setTheme('dark');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(listener).toHaveBeenLastCalledWith('dark');
    off();
  });

  it('posluchač vidí už nový motiv přes getTheme', () => {
    let seen: string | null = null;
    const off = subscribeTheme(() => { seen = getTheme(); });
    setTheme('dark');
    expect(seen).toBe('dark');
    off();
  });

  it('po odhlášení posluchač nic nedostane', () => {
    const listener = vi.fn();
    const off = subscribeTheme(listener);
    off();
    setTheme('dark');
    expect(listener).not.toHaveBeenCalled();
  });
});
