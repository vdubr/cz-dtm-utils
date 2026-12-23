import { beforeEach, describe, expect, it } from 'vitest';
import { dtm, objektovyTyp, zaznam } from '../testing/dtm';
import {
  MAX_PROJECTS,
  addProject,
  clearProjects,
  countZaznamy,
  getProject,
  getProjectCount,
  getProjectPrefix,
  getProjects,
  isMultiProject,
  removeProject,
  resolveLayerKey,
  resolveProjectKey,
  restoreProjects,
} from './projects';

beforeEach(() => {
  clearProjects();
});

const soubor = () => dtm([objektovyTyp('BudovaPlocha', [zaznam({ id: '1' }), zaznam({ id: '2' })])]);

describe('kolekce projektů', () => {
  it('výchozí stav: žádný projekt', () => {
    expect(getProjects()).toEqual([]);
    expect(getProjectCount()).toBe(0);
    expect(isMultiProject()).toBe(false);
  });

  it('addProject přidělí rostoucí id P<n>, název, data a barvu', () => {
    const data = soubor();
    const a = addProject('a.xml', data)!;
    const b = addProject('b.xml', soubor())!;
    expect(a.id).toMatch(/^P\d+$/);
    expect(Number(b.id.slice(1))).toBe(Number(a.id.slice(1)) + 1);
    expect(a.nazev).toBe('a.xml');
    expect(a.dtm).toBe(data);
    expect(a.color).not.toBe(b.color);
    expect(getProjects()).toEqual([a, b]);
    expect(getProject(b.id)).toBe(b);
    expect(getProject('neexistuje')).toBeUndefined();
  });

  it('id se po clearProjects nerecyklují (čítač běží dál)', () => {
    const a = addProject('a.xml', soubor())!;
    clearProjects();
    const b = addProject('b.xml', soubor())!;
    expect(b.id).not.toBe(a.id);
  });

  it('isMultiProject od dvou projektů', () => {
    addProject('a.xml', soubor());
    expect(isMultiProject()).toBe(false);
    addProject('b.xml', soubor());
    expect(isMultiProject()).toBe(true);
  });

  it(`addProject vrací null při MAX_PROJECTS (${MAX_PROJECTS}) a kolekci nezmění`, () => {
    for (let i = 0; i < MAX_PROJECTS; i++) expect(addProject(`${i}.xml`, soubor())).not.toBeNull();
    const data = soubor();
    expect(addProject('navic.xml', data)).toBeNull();
    expect(getProjectCount()).toBe(MAX_PROJECTS);
    // odmítnutý soubor nemá zaregistrovanou provenienci
    expect(resolveProjectKey(data.objekty[0]!)).toBeNull();
  });

  it('všech MAX_PROJECTS projektů má různou barvu; uvolněná barva se použije znovu', () => {
    const all = Array.from({ length: MAX_PROJECTS }, (_, i) => addProject(`${i}.xml`, soubor())!);
    expect(new Set(all.map((p) => p.color)).size).toBe(MAX_PROJECTS);
    const freed = all[2]!;
    removeProject(freed.id);
    expect(addProject('novy.xml', soubor())!.color).toBe(freed.color);
  });

  it('removeProject vrací, zda projekt existoval', () => {
    const a = addProject('a.xml', soubor())!;
    const b = addProject('b.xml', soubor())!;
    expect(removeProject(a.id)).toBe(true);
    expect(removeProject(a.id)).toBe(false);
    expect(getProjects()).toEqual([b]);
    expect(isMultiProject()).toBe(false);
  });

  it('restoreProjects vrátí uložený stav', () => {
    const a = addProject('a.xml', soubor())!;
    const snapshot = [...getProjects()];
    clearProjects();
    addProject('b.xml', soubor());
    restoreProjects(snapshot);
    expect(getProjects()).toEqual([a]);
  });

  it('countZaznamy sečte záznamy všech typů', () => {
    expect(countZaznamy(dtm([]))).toBe(0);
    expect(
      countZaznamy(dtm([objektovyTyp('A', [zaznam(), zaznam()]), objektovyTyp('B', [zaznam()])])),
    ).toBe(3);
  });
});

describe('provenience a klíče', () => {
  it('resolveProjectKey: typ i záznam → id projektu; cizí objekt → null', () => {
    const data = soubor();
    const p = addProject('a.xml', data)!;
    const ot = data.objekty[0]!;
    expect(resolveProjectKey(ot)).toBe(p.id);
    expect(resolveProjectKey(ot.zaznamy[1]!)).toBe(p.id);
    expect(resolveProjectKey(zaznam())).toBeNull();
  });

  it('provenience přežije odebrání projektu', () => {
    const data = soubor();
    const p = addProject('a.xml', data)!;
    removeProject(p.id);
    expect(resolveProjectKey(data.objekty[0]!)).toBe(p.id);
  });

  it('resolveLayerKey s jedním projektem = elementName (bez prefixu)', () => {
    const data = soubor();
    addProject('a.xml', data);
    expect(getProjectPrefix(data.objekty[0]!)).toBe('');
    expect(resolveLayerKey(data.objekty[0]!)).toBe('BudovaPlocha');
  });

  it('resolveLayerKey se dvěma projekty = {projectId}:elementName', () => {
    const d1 = soubor();
    const d2 = soubor();
    const p1 = addProject('a.xml', d1)!;
    const p2 = addProject('b.xml', d2)!;
    expect(resolveLayerKey(d1.objekty[0]!)).toBe(`${p1.id}:BudovaPlocha`);
    expect(resolveLayerKey(d2.objekty[0]!)).toBe(`${p2.id}:BudovaPlocha`);
    expect(getProjectPrefix(d2.objekty[0]!.zaznamy[0]!)).toBe(`${p2.id}:`);
  });

  it('přidání druhého projektu změní klíč vrstvy prvního (dnešní chování, R5)', () => {
    const d1 = soubor();
    const p1 = addProject('a.xml', d1)!;
    const before = resolveLayerKey(d1.objekty[0]!);
    addProject('b.xml', soubor());
    expect(before).toBe('BudovaPlocha');
    expect(resolveLayerKey(d1.objekty[0]!)).toBe(`${p1.id}:BudovaPlocha`);
  });

  it('typ bez provenience nemá prefix ani při více projektech', () => {
    addProject('a.xml', soubor());
    addProject('b.xml', soubor());
    expect(resolveLayerKey(objektovyTyp('Cizi', []))).toBe('Cizi');
  });
});
