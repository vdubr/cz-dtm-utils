import { describe, expect, it } from 'vitest';
import { nahlizeniUrl, parcelGeometryUrl, parcelInfoUrl } from './parcelParse';

/**
 * Čtení odpovědí (`parseParcelInfo`, `parseParcelGeometry`) potřebuje
 * `DOMParser` prohlížeče — v Node bez jsdom (R1) ho testuje e2e se
 * zkrácenými skutečnými odpověďmi ČÚZK (`smoke.spec.ts`, katastr 2D i 3D).
 */

const params = (url: string) => Object.fromEntries(new URL(url).searchParams);

describe('parcelInfoUrl — WMS GetFeatureInfo katastru', () => {
  it('dotaz na prostřední pixel okna ±1 m kolem bodu', () => {
    const url = parcelInfoUrl(-742123.4, -1043987.6);
    expect(url.startsWith('https://services.cuzk.gov.cz/wms/wms.asp?')).toBe(true);
    expect(params(url)).toEqual({
      SERVICE: 'WMS',
      VERSION: '1.3.0',
      REQUEST: 'GetFeatureInfo',
      LAYERS: 'polygony_parcel',
      QUERY_LAYERS: 'polygony_parcel',
      STYLES: '',
      CRS: 'EPSG:5514',
      BBOX: '-742124.4,-1043988.6,-742122.4,-1043986.6',
      WIDTH: '3',
      HEIGHT: '3',
      I: '1',
      J: '1',
      INFO_FORMAT: 'text/html',
      FEATURE_COUNT: '1',
    });
  });
});

describe('parcelGeometryUrl — WFS INSPIRE katastrálních parcel', () => {
  it('featureID CZ.{id} a souřadnicový systém S-JTSK', () => {
    const url = parcelGeometryUrl('3498082101');
    expect(url.startsWith('https://services.cuzk.gov.cz/wfs/inspire-cp-wfs.asp?')).toBe(true);
    expect(params(url)).toEqual({
      service: 'WFS',
      version: '2.0.0',
      request: 'GetFeature',
      typeNames: 'CP:CadastralParcel',
      featureID: 'CZ.3498082101',
      srsName: 'urn:ogc:def:crs:EPSG::5514',
    });
  });
});

describe('nahlizeniUrl — Nahlížení do KN', () => {
  it('souřadnice S-JTSK zaokrouhlené na celé metry', () => {
    expect(nahlizeniUrl(-742123.4, -1043987.6)).toBe(
      'https://nahlizenidokn.cuzk.gov.cz/MapaIdentifikace.aspx?l=KN&x=-742123&y=-1043988',
    );
  });

  it('zaokrouhlení .5 směrem k +∞ (Math.round)', () => {
    expect(nahlizeniUrl(-742123.5, 10.5)).toBe(
      'https://nahlizenidokn.cuzk.gov.cz/MapaIdentifikace.aspx?l=KN&x=-742123&y=11',
    );
  });
});
