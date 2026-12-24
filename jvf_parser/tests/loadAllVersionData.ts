/**
 * Načte data všech podporovaných verzí (katalog, číselníky, styly) — pro
 * `beforeAll` testů, které čtou data jiné verze než 1.4.3. Vitest izoluje
 * moduly po souborech, každý soubor testů si data načítá sám.
 */
import { allSupportedVersions, loadVersionData } from '../src/index.js';

export async function loadAllVersionData(): Promise<void> {
  await Promise.all(allSupportedVersions().map((v) => loadVersionData(v)));
}
