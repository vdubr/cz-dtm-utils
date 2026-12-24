import { describe, expect, it } from 'vitest';
import {
  DEFBOD_PLOCHA_PAIRS,
  DEFBOD_PLOCHA_PAIRS_1501,
  checkDelAreaContainsDefBodPlocha,
  defBodPlochaPairsForVersion,
  runAllChecks,
} from '../../../src/1.4.3/index.js';
import type {
  DoprovodneInformace,
  GmlPolygon,
  JvfDtm,
  ObjektovyTyp,
  OblastKompletniZPSTyp,
  OblastKompletniZPSZaznam,
  ZaznamObjektu,
} from 'jvf-dtm-types';

// ---------------------------------------------------------------------------
// Factory helpers (sjednocené s layer3.test.ts, rozšířené o doprovodneInformace)
// ---------------------------------------------------------------------------

function makeDtm(
  objekty: ObjektovyTyp[],
  doprovodneInformace?: DoprovodneInformace,
  verze = '1.4.3',
  typZapisu: JvfDtm['typZapisu'] = 'kompletní zápis'
): JvfDtm {
  return {
    verze,
    datumZapisu: '2024-01-01',
    typZapisu,
    objekty,
    ...(doprovodneInformace !== undefined ? { doprovodneInformace } : {}),
  };
}

function makeObjTyp(
  elementName: string,
  zaznamy: ZaznamObjektu[],
  obsahovaCast: ObjektovyTyp['obsahovaCast'] = 'ZPS'
): ObjektovyTyp {
  return {
    elementName,
    nazev: elementName,
    codeBase: 'TEST',
    codeSuffix: '00',
    kategorieObjektu: 'TEST',
    skupinaObjektu: 'TEST',
    obsahovaCast,
    zaznamy,
  };
}

function makeZaznam(
  geometrie: ZaznamObjektu['geometrie'],
  id?: string,
  zapisObjektu: ZaznamObjektu['zapisObjektu'] = 'u'
): ZaznamObjektu {
  return {
    zapisObjektu,
    commonAttributes: id !== undefined ? { id } : {},
    attributes: {},
    geometrie,
  };
}

// Čtvercový polygon 100×100 m se středem v (0,0) — XY
const SQUARE_EXTERIOR_2D = [
  -50, -50,
   50, -50,
   50,  50,
  -50,  50,
  -50, -50,
];

function makePolygon(
  exterior = SQUARE_EXTERIOR_2D,
  id?: string
): ZaznamObjektu['geometrie'][number] {
  return {
    type: 'Polygon',
    data: { id, srsName: 'EPSG:5514', srsDimension: 2, exterior, interiors: [] },
  };
}

function makePoint(
  x: number,
  y: number,
  z = 300.0,
  id?: string
): ZaznamObjektu['geometrie'][number] {
  return {
    type: 'Point',
    data: {
      id: id ?? 'P1',
      srsName: 'EPSG:5514',
      srsDimension: 3,
      coordinates: [x, y, z],
    },
  };
}

function makeGmlPolygon(exterior = SQUARE_EXTERIOR_2D): GmlPolygon {
  return {
    id: undefined,
    srsName: 'EPSG:5514',
    srsDimension: 2,
    exterior,
    interiors: [],
  };
}

function makeOblastZaznam(
  typ: OblastKompletniZPSTyp,
  plocha?: GmlPolygon
): OblastKompletniZPSZaznam {
  return {
    typ,
    commonAttributes: {},
    attributes: {},
    ...(plocha !== undefined ? { plocha } : {}),
  };
}

// ---------------------------------------------------------------------------
// checkDelAreaContainsDefBodPlocha
// ---------------------------------------------------------------------------

describe('checkDelAreaContainsDefBodPlocha', () => {
  it('bez doprovodneInformace → žádné chyby', () => {
    const dtm = makeDtm([
      makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'DB1')]),
    ]);
    expect(checkDelAreaContainsDefBodPlocha(dtm)).toEqual([]);
  });

  it('DEL oblast + def. bod uvnitř → DEL_AREA_CONTAINS_DEFBOD_PLOCHA', () => {
    const dtm = makeDtm(
      [makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'DB1')])],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] }
    );
    const errors = checkDelAreaContainsDefBodPlocha(dtm);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.code).toBe('DEL_AREA_CONTAINS_DEFBOD_PLOCHA');
    expect(errors[0]?.severity).toBe('warning');
    expect(errors[0]?.objektovyTyp).toBe('BudovaDefinicniBod');
    expect(errors[0]?.objectId).toBe('DB1');
  });

  it('DEL oblast + def. bod mimo → žádné chyby', () => {
    const dtm = makeDtm(
      [makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(200, 200)], 'DB_FAR')])],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] }
    );
    expect(checkDelAreaContainsDefBodPlocha(dtm)).toEqual([]);
  });

  it('NEW oblast s bodem uvnitř → žádné chyby (kontroluje se jen DEL)', () => {
    const dtm = makeDtm(
      [makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'DB1')])],
      { oblastiKompletniZPS: [makeOblastZaznam('NEW', makeGmlPolygon())] }
    );
    expect(checkDelAreaContainsDefBodPlocha(dtm)).toEqual([]);
  });

  it('insert záznam (zapisObjektu="i") v DEL oblasti → skip', () => {
    const dtm = makeDtm(
      [
        makeObjTyp('BudovaDefinicniBod', [
          // insert bez ID — ref IS DMVS takové záznamy nehlásí
          makeZaznam([makePoint(0, 0)], undefined, 'i'),
        ]),
      ],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] }
    );
    expect(checkDelAreaContainsDefBodPlocha(dtm)).toEqual([]);
  });

  it('update záznam bez ID v DEL oblasti → warning bez objectId', () => {
    const dtm = makeDtm(
      [
        makeObjTyp('BudovaDefinicniBod', [
          makeZaznam([makePoint(0, 0)], undefined, 'u'),
        ]),
      ],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] }
    );
    const errors = checkDelAreaContainsDefBodPlocha(dtm);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.objectId).toBeUndefined();
  });

  it('více DEL oblastí — bod uvnitř jedné z nich → právě jeden warning', () => {
    const secondSquare = [100, 100, 200, 100, 200, 200, 100, 200, 100, 100];
    const dtm = makeDtm(
      [
        makeObjTyp('BudovaDefinicniBod', [
          makeZaznam([makePoint(150, 150)], 'DB_IN_SECOND'),
        ]),
      ],
      {
        oblastiKompletniZPS: [
          makeOblastZaznam('DEL', makeGmlPolygon()),
          makeOblastZaznam('DEL', makeGmlPolygon(secondSquare)),
        ],
      }
    );
    const errors = checkDelAreaContainsDefBodPlocha(dtm);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.objectId).toBe('DB_IN_SECOND');
  });

  it('více def. bodů — jen ty uvnitř DEL jsou reportovány', () => {
    const dtm = makeDtm(
      [
        makeObjTyp('BudovaDefinicniBod', [
          makeZaznam([makePoint(0, 0)], 'DB_IN'),
          makeZaznam([makePoint(500, 500)], 'DB_OUT'),
          makeZaznam([makePoint(10, 10)], 'DB_IN2'),
        ]),
      ],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] }
    );
    const errors = checkDelAreaContainsDefBodPlocha(dtm);
    const ids = errors.map((e) => e.objectId).sort();
    expect(ids).toEqual(['DB_IN', 'DB_IN2']);
  });

  it('jiný DefBod typ (LesDefinicniBod) uvnitř DEL → také hlášen', () => {
    const dtm = makeDtm(
      [
        makeObjTyp('LesDefinicniBod', [makeZaznam([makePoint(0, 0)], 'LD1')]),
      ],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] }
    );
    const errors = checkDelAreaContainsDefBodPlocha(dtm);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.objektovyTyp).toBe('LesDefinicniBod');
  });

  it('DEL oblast bez plochy (jen obvod/defBod) → kontrola neselhává', () => {
    const dtm = makeDtm(
      [makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'DB1')])],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', undefined)] }
    );
    expect(checkDelAreaContainsDefBodPlocha(dtm)).toEqual([]);
  });

  it('prázdný oblastiKompletniZPS → žádné chyby', () => {
    const dtm = makeDtm(
      [makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'DB1')])],
      { oblastiKompletniZPS: [] }
    );
    expect(checkDelAreaContainsDefBodPlocha(dtm)).toEqual([]);
  });

  it('jiný objektový typ než DefBod (BudovaPlocha) v DEL oblasti → ignoruje se', () => {
    const dtm = makeDtm(
      [makeObjTyp('BudovaPlocha', [makeZaznam([makePolygon()], 'PL1')])],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] }
    );
    expect(checkDelAreaContainsDefBodPlocha(dtm)).toEqual([]);
  });
});

// ---------------------------------------------------------------------------
// Integrace s runAllChecks
// ---------------------------------------------------------------------------

describe('runAllChecks — DEL oblasti integrace', () => {
  it('DEL oblast s def. bodem uvnitř → runAllChecks vrátí varování', async () => {
    const { runAllChecks } = await import('../../../src/1.4.3/index.js');
    const dtm = makeDtm(
      [makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'DB1')])],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] }
    );
    const errors = runAllChecks(dtm);
    expect(errors.some((e) => e.code === 'DEL_AREA_CONTAINS_DEFBOD_PLOCHA')).toBe(true);
  });

  it('changeset režim — DEL kontrola stále běží (je v BASE_CHECKS)', async () => {
    const { runAllChecks } = await import('../../../src/1.4.3/index.js');
    const dtm: JvfDtm = {
      verze: '1.4.3',
      datumZapisu: '2024-01-01',
      typZapisu: 'změnové věty',
      objekty: [
        makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'DB1')]),
      ],
      doprovodneInformace: {
        oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())],
      },
    };
    const errors = runAllChecks(dtm);
    expect(errors.some((e) => e.code === 'DEL_AREA_CONTAINS_DEFBOD_PLOCHA')).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Tabulka párů DefBod ↔ Plocha podle verze (JVF 1.5.x, ŽXML 1.5, UDM)
// ---------------------------------------------------------------------------

/** DTM s definičním bodem rozestavěné plochy (pár jen v tabulce 1.5.x) uvnitř DEL oblasti. */
function makeRozestavenaInDel(
  verze: string,
  typZapisu: JvfDtm['typZapisu'] = 'změnové věty'
): JvfDtm {
  return makeDtm(
    [makeObjTyp('RozestavenaPlochaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'RP1')])],
    { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] },
    verze,
    typZapisu
  );
}

const isDel = (e: { code: string }): boolean => e.code === 'DEL_AREA_CONTAINS_DEFBOD_PLOCHA';

describe('runAllChecks — DEL kontrola bere tabulku párů podle verze', () => {
  it('JVF 1.5.0.2: def. bod rozestavěné plochy uvnitř DEL → varování', async () => {
    const { runAllChecks } = await import('../../../src/1.4.3/index.js');
    const errors = runAllChecks(makeRozestavenaInDel('1.5.0.2')).filter(isDel);
    expect(errors).toHaveLength(1);
    expect(errors[0]?.objektovyTyp).toBe('RozestavenaPlochaDefinicniBod');
    expect(errors[0]?.objectId).toBe('RP1');
  });

  it.each([
    ['1.5.0.1', 'změnové věty'],
    ['1.5.0.1', 'kompletní zápis'],
    ['1.5.0.2', 'kompletní zápis'],
    ['zxml-1.5.1.6', 'změnové věty'],
    ['zxml-1.5.1.6', 'kompletní zápis'],
    ['udm-2.1.1', 'změnové věty'],
  ] as const)('%s (%s): def. bod rozestavěné plochy uvnitř DEL → varování', (verze, typZapisu) => {
    const errors = runAllChecks(makeRozestavenaInDel(verze, typZapisu)).filter(isDel);
    expect(errors.map((e) => e.objectId)).toEqual(['RP1']);
  });

  it.each(['1.4.3', 'zxml-1.4.2.1'])(
    '%s: rozestavěná plocha v tabulce párů není → bez varování',
    (verze) => {
      expect(runAllChecks(makeRozestavenaInDel(verze)).filter(isDel)).toEqual([]);
    }
  );

  it('1.4.3: def. bod budovy uvnitř DEL → varování dál vzniká (regrese)', () => {
    const dtm = makeDtm(
      [makeObjTyp('BudovaDefinicniBod', [makeZaznam([makePoint(0, 0)], 'DB1')])],
      { oblastiKompletniZPS: [makeOblastZaznam('DEL', makeGmlPolygon())] },
      '1.4.3',
      'změnové věty'
    );
    expect(runAllChecks(dtm).filter(isDel).map((e) => e.objectId)).toEqual(['DB1']);
  });

  it('přímé volání: tabulka 1.5.x rozestavěnou plochu hlásí, výchozí (1.4.3) ne', () => {
    const dtm = makeRozestavenaInDel('1.5.0.2');
    expect(checkDelAreaContainsDefBodPlocha(dtm, DEFBOD_PLOCHA_PAIRS_1501)).toHaveLength(1);
    expect(checkDelAreaContainsDefBodPlocha(dtm)).toEqual([]);
    expect(checkDelAreaContainsDefBodPlocha(dtm, DEFBOD_PLOCHA_PAIRS)).toEqual([]);
  });
});

describe('defBodPlochaPairsForVersion', () => {
  it.each([undefined, '', '1.4.3', 'zxml-1.4.2.1', '9.9.9'])('%s → tabulka 1.4.3 (65 párů)', (v) => {
    const pairs = defBodPlochaPairsForVersion(v);
    expect(pairs).toBe(DEFBOD_PLOCHA_PAIRS);
    expect(pairs).toHaveLength(65);
  });

  it.each(['1.5.0.1', '1.5.0.2', 'zxml-1.5.1.6', 'udm-2.1.1'])('%s → tabulka 1.5.x (66 párů)', (v) => {
    const pairs = defBodPlochaPairsForVersion(v);
    expect(pairs).toBe(DEFBOD_PLOCHA_PAIRS_1501);
    expect(pairs).toHaveLength(66);
  });

  it('tabulky se liší jen párem rozestavěné plochy', () => {
    const key = (p: { defbod: string; plocha: string }): string => `${p.defbod}|${p.plocha}`;
    const old = new Set(DEFBOD_PLOCHA_PAIRS.map(key));
    expect(DEFBOD_PLOCHA_PAIRS_1501.map(key).filter((k) => !old.has(k))).toEqual([
      'RozestavenaPlochaDefinicniBod|RozestavenaPlochaPlocha',
    ]);
    expect(DEFBOD_PLOCHA_PAIRS.every((p) => DEFBOD_PLOCHA_PAIRS_1501.some((q) => key(q) === key(p)))).toBe(true);
  });
});
