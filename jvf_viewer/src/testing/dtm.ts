/**
 * Pomocníci unit testů — minimální doménové objekty (záznam, objektový typ,
 * soubor) bez parseru. Jen pro `*.test.ts`; produkční kód je neimportuje,
 * takže se do bundlu nedostanou.
 */
import type { Geometry, JvfDtm, ObjektovyTyp, ZaznamObjektu } from 'jvf-parser';

export interface ZaznamInit {
  id?: string;
  zapis?: ZaznamObjektu['zapisObjektu'];
  attributes?: ZaznamObjektu['attributes'];
  geometrie?: Geometry[];
}

/** Záznam s DTM ID (nebo bez něj), atributy a geometriemi. */
export function zaznam(init: ZaznamInit = {}): ZaznamObjektu {
  return {
    zapisObjektu: init.zapis ?? 'i',
    commonAttributes: init.id === undefined ? {} : { id: init.id },
    attributes: init.attributes ?? {},
    geometrie: init.geometrie ?? [],
  };
}

/** Objektový typ se záznamy; obsahová část výchozí `ZPS`. */
export function objektovyTyp(
  elementName: string,
  zaznamy: ZaznamObjektu[],
  obsahovaCast: string = 'ZPS',
): ObjektovyTyp {
  return {
    elementName,
    nazev: elementName,
    codeBase: '',
    codeSuffix: '',
    kategorieObjektu: '',
    skupinaObjektu: '',
    obsahovaCast,
    zaznamy,
  };
}

/** Soubor JVF DTM 1.4.3 s danými typy. */
export function dtm(objekty: ObjektovyTyp[], verze: string = '1.4.3'): JvfDtm {
  return {
    verze,
    datumZapisu: '2026-01-01',
    typZapisu: 'kompletní zápis',
    objekty,
  } as JvfDtm;
}
