/**
 * Značky výkonu: `performance.mark` / `performance.measure` s předponou
 * `jvf:` (`jvf:parse`, `jvf:layers2d`, `jvf:render2d`, `jvf:rebuild`,
 * `jvf:scene3d`, `jvf:topology`). Jsou levné, zůstávají v kódu i v produkci
 * — jdou vidět v záložce Performance nástrojů prohlížeče a čte je měřicí
 * test `e2e/perf.spec.ts` (zadání tasks/vykon-velkych-souboru, R3).
 */
export type PerfName = 'parse' | 'layers2d' | 'render2d' | 'rebuild' | 'scene3d' | 'topology';

const PREFIX = 'jvf:';
let seq = 0;

/**
 * Zahájí měření `jvf:<name>`; vrácená funkce ho ukončí (zapíše
 * `performance.measure`). Pro úseky, které nekončí v témže volání
 * (např. první vykreslení mapy po `rendercomplete`). Opakované ukončení nic
 * nedělá.
 */
export function startMeasure(name: PerfName): () => void {
  if (typeof performance === 'undefined' || typeof performance.mark !== 'function') return () => {};
  const start = `${PREFIX}${name}:start:${++seq}`;
  performance.mark(start);
  let done = false;
  return () => {
    if (done) return;
    done = true;
    try {
      performance.measure(`${PREFIX}${name}`, start);
    } finally {
      performance.clearMarks(start);
    }
  };
}

/** Změří synchronní úsek `fn` jako `jvf:<name>` (i když `fn` vyhodí výjimku). */
export function timed<T>(name: PerfName, fn: () => T): T {
  const end = startMeasure(name);
  try {
    return fn();
  } finally {
    end();
  }
}
