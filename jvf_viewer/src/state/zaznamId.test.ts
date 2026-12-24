import { beforeEach, describe, expect, it } from 'vitest';
import { dtm, objektovyTyp, zaznam } from '../testing/dtm';
import { addProject, clearProjects } from './projects';
import { dtmIdOf, featureRefKey, findZaznamByRef, internalIdOf, resolveZaznamId } from './zaznamId';

beforeEach(() => {
  clearProjects();
});

describe('featureRefKey', () => {
  it('element a klíč oddělené znakem \\u0000', () => {
    expect(featureRefKey('BudovaPlocha', '42')).toBe('BudovaPlocha\u000042');
    expect(featureRefKey('A', 'B:C')).not.toBe(featureRefKey('A:B', 'C'));
  });
});

describe('dtmIdOf', () => {
  it('oříznuté DTM ID, prázdné nebo chybějící → null', () => {
    expect(dtmIdOf(zaznam({ id: '123' }))).toBe('123');
    expect(dtmIdOf(zaznam({ id: '  123 ' }))).toBe('123');
    expect(dtmIdOf(zaznam({ id: '' }))).toBeNull();
    expect(dtmIdOf(zaznam({ id: '   ' }))).toBeNull();
    expect(dtmIdOf(zaznam())).toBeNull();
  });
});

describe('internalIdOf', () => {
  it('stabilní per objekt, různý pro různé objekty, prefix uuid:', () => {
    const a = zaznam();
    const b = zaznam();
    expect(internalIdOf(a)).toMatch(/^uuid:/);
    expect(internalIdOf(a)).toBe(internalIdOf(a));
    expect(internalIdOf(a)).not.toBe(internalIdOf(b));
  });
});

describe('resolveZaznamId', () => {
  it('jedinečné DTM ID → DTM ID', () => {
    const a = zaznam({ id: '1' });
    const zaznamy = [a, zaznam({ id: '2' })];
    expect(resolveZaznamId(a, zaznamy)).toBe('1');
  });

  it('bez ID nebo s prázdným ID → interní UUID', () => {
    const bez = zaznam();
    const prazdne = zaznam({ id: ' ' });
    const zaznamy = [bez, prazdne];
    expect(resolveZaznamId(bez, zaznamy)).toBe(internalIdOf(bez));
    expect(resolveZaznamId(prazdne, zaznamy)).toBe(internalIdOf(prazdne));
  });

  it('DTM ID opakované v typu → každý ze záznamů dostane vlastní UUID', () => {
    const a = zaznam({ id: '7' });
    const b = zaznam({ id: '7' });
    const c = zaznam({ id: '8' });
    const zaznamy = [a, b, c];
    const ka = resolveZaznamId(a, zaznamy);
    const kb = resolveZaznamId(b, zaznamy);
    expect(ka).toMatch(/^uuid:/);
    expect(kb).toMatch(/^uuid:/);
    expect(ka).not.toBe(kb);
    expect(resolveZaznamId(c, zaznamy)).toBe('8');
  });

  it('stejné DTM ID v jiném poli (jiný typ) duplicitou není', () => {
    const a = zaznam({ id: '7' });
    const b = zaznam({ id: '7' });
    expect(resolveZaznamId(a, [a])).toBe('7');
    expect(resolveZaznamId(b, [b])).toBe('7');
  });

  it('jeden projekt: klíč bez prefixu', () => {
    const z = zaznam({ id: '1' });
    addProject('a.xml', dtm([objektovyTyp('BudovaPlocha', [z])]));
    expect(resolveZaznamId(z, [z])).toBe('1');
  });

  it('dva projekty: klíč s prefixem projektu, i u interního UUID', () => {
    const z1 = zaznam({ id: '1' });
    const z2 = zaznam({ id: '1' });
    const bez = zaznam();
    const p1 = addProject('a.xml', dtm([objektovyTyp('BudovaPlocha', [z1, bez])]))!;
    const p2 = addProject('b.xml', dtm([objektovyTyp('BudovaPlocha', [z2])]))!;
    expect(resolveZaznamId(z1, [z1, bez])).toBe(`${p1.id}:1`);
    expect(resolveZaznamId(z2, [z2])).toBe(`${p2.id}:1`);
    expect(resolveZaznamId(bez, [z1, bez])).toBe(`${p1.id}:${internalIdOf(bez)}`);
  });

  it('přidání druhého projektu změní klíče záznamů prvního (dnešní chování, R5)', () => {
    const z = zaznam({ id: '1' });
    const p1 = addProject('a.xml', dtm([objektovyTyp('BudovaPlocha', [z])]))!;
    expect(resolveZaznamId(z, [z])).toBe('1');
    addProject('b.xml', dtm([]));
    expect(resolveZaznamId(z, [z])).toBe(`${p1.id}:1`);
  });
});

describe('findZaznamByRef', () => {
  it('najde záznam podle elementu a klíče; jinak null', () => {
    const a = zaznam({ id: '1' });
    const b = zaznam({ id: '2' });
    const budovy = objektovyTyp('BudovaPlocha', [a]);
    const lesy = objektovyTyp('LesPlocha', [b]);
    expect(findZaznamByRef([budovy, lesy], 'LesPlocha', '2')).toEqual({ ot: lesy, zaznam: b });
    expect(findZaznamByRef([budovy, lesy], 'LesPlocha', '1')).toBeNull();
    expect(findZaznamByRef([budovy, lesy], 'Neznamy', '1')).toBeNull();
  });

  it('záznam bez ID najde podle interního UUID', () => {
    const bez = zaznam();
    const ot = objektovyTyp('BudovaPlocha', [zaznam({ id: '1' }), bez]);
    const key = resolveZaznamId(bez, ot.zaznamy);
    expect(findZaznamByRef([ot], 'BudovaPlocha', key)?.zaznam).toBe(bez);
  });

  it('dva projekty se stejným typem i ID: rozhodne prefix projektu', () => {
    const z1 = zaznam({ id: '1' });
    const z2 = zaznam({ id: '1' });
    const ot1 = objektovyTyp('BudovaPlocha', [z1]);
    const ot2 = objektovyTyp('BudovaPlocha', [z2]);
    addProject('a.xml', dtm([ot1]));
    const p2 = addProject('b.xml', dtm([ot2]))!;
    expect(findZaznamByRef([ot1, ot2], 'BudovaPlocha', `${p2.id}:1`)).toEqual({ ot: ot2, zaznam: z2 });
    expect(findZaznamByRef([ot1, ot2], 'BudovaPlocha', '1')).toBeNull();
  });
});
