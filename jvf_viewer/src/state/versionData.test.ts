import { describe, expect, it, vi } from 'vitest';
import { getEntityCatalog, loadVersionData } from 'jvf-parser';
import { VersionDataError, ensureVersionData, isVersionDataLoaded, prefetchVersionData } from './versionData';

// Skutečný parser, jen `loadVersionData` jde podvrhnout (selhání sítě).
vi.mock('jvf-parser', async (importOriginal) => {
  const m = await importOriginal<typeof import('jvf-parser')>();
  return { ...m, loadVersionData: vi.fn(m.loadVersionData) };
});

describe('ensureVersionData — data verze před synchronním čtením', () => {
  it('1.4.3 je načtená vždy, ostatní verze až po ensureVersionData', async () => {
    expect(isVersionDataLoaded('1.4.3')).toBe(true);
    expect(isVersionDataLoaded('zxml-1.5.1.6')).toBe(false);
    expect(() => getEntityCatalog('zxml-1.5.1.6')).toThrow(/nejsou načtena/);
    await ensureVersionData('zxml-1.5.1.6');
    expect(isVersionDataLoaded('zxml-1.5.1.6')).toBe(true);
    expect(Object.keys(getEntityCatalog('zxml-1.5.1.6')).length).toBeGreaterThan(400);
  });

  it('selhání stažení → VersionDataError s hláškou pro uživatele a původní chybou', async () => {
    const network = new Error('Failed to fetch dynamically imported module');
    vi.mocked(loadVersionData).mockRejectedValueOnce(network);
    const err = await ensureVersionData('udm-2.1.1').catch((e: unknown) => e);
    expect(err).toBeInstanceOf(VersionDataError);
    expect((err as VersionDataError).message).toMatch(/data verze UDM 2\.1\.1 .*obnovte stránku/);
    expect((err as VersionDataError).cause).toBe(network);
    expect(isVersionDataLoaded('udm-2.1.1')).toBe(false);
  });

  it('prefetchVersionData: chybu jen zaloguje (ohlásí ji až ten, kdo data potřebuje)', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(loadVersionData).mockRejectedValueOnce(new Error('offline'));
    prefetchVersionData('1.5.0.1');
    await vi.waitFor(() => expect(warn).toHaveBeenCalledOnce());
    expect(warn.mock.calls[0]![1]).toBeInstanceOf(VersionDataError);
    warn.mockRestore();
    // Další pokus uspěje.
    await ensureVersionData('1.5.0.1');
    expect(isVersionDataLoaded('1.5.0.1')).toBe(true);
  });
});
