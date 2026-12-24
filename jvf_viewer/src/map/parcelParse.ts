/**
 * Dotaz na parcelu — adresy služeb ČÚZK (WMS GetFeatureInfo katastru, WFS
 * katastrálních parcel INSPIRE, Nahlížení do KN) a čtení jejich odpovědí.
 * Bez OpenLayers, three.js a UI; čtení odpovědí potřebuje `DOMParser`
 * prohlížeče (unit testy v Node pokrývají adresy, čtení odpovědí e2e).
 * Používá `parcelQuery.ts`.
 */
import { KN_OVERLAY } from '../state/overlayCatalog.js';

export interface ParcelInfo {
  ku: string;
  kuUrl: string | null;
  parcelNumber: string;
  areaM2: number | null;
  vdpUrl: string | null;
  /** Identifikátor parcely (z odkazu do VDP) — pro dotaz na geometrii. */
  parcelId: string | null;
}

const KN_WMS = KN_OVERLAY.services[0]!.wmsUrl;
/** WFS katastrálních parcel INSPIRE ČÚZK (veřejné, EPSG:5514, CORS `*`). */
const CP_WFS = 'https://services.cuzk.gov.cz/wfs/inspire-cp-wfs.asp';

/** WFS GetFeature hranice parcely podle identifikátoru (featureID `CZ.{id}`). */
export function parcelGeometryUrl(parcelId: string): string {
  const params = new URLSearchParams({
    service: 'WFS',
    version: '2.0.0',
    request: 'GetFeature',
    typeNames: 'CP:CadastralParcel',
    featureID: `CZ.${parcelId}`,
    srsName: 'urn:ogc:def:crs:EPSG::5514',
  });
  return `${CP_WFS}?${params.toString()}`;
}

/**
 * Polygony parcely z GML 3.2 (`cp:geometry` → gml:Polygon, i MultiSurface):
 * pole polygonů, každý = [vnější hranice, …otvory], body [x, y] v S-JTSK.
 */
export function parseParcelGeometry(xml: string): number[][][][] {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  const GML = 'http://www.opengis.net/gml/3.2';
  const ring = (lr: Element): number[][] => {
    const nums = (lr.getElementsByTagNameNS(GML, 'posList')[0]?.textContent ?? '')
      .trim().split(/\s+/).map(Number).filter(Number.isFinite);
    const pts: number[][] = [];
    for (let i = 0; i + 1 < nums.length; i += 2) pts.push([nums[i]!, nums[i + 1]!]);
    return pts;
  };
  const out: number[][][][] = [];
  for (const geom of Array.from(doc.getElementsByTagName('cp:geometry'))) {
    for (const poly of Array.from(geom.getElementsByTagNameNS(GML, 'Polygon'))) {
      const rings: number[][][] = [];
      for (const ext of Array.from(poly.getElementsByTagNameNS(GML, 'exterior'))) {
        const lr = ext.getElementsByTagNameNS(GML, 'LinearRing')[0];
        if (lr) rings.push(ring(lr));
      }
      for (const int of Array.from(poly.getElementsByTagNameNS(GML, 'interior'))) {
        const lr = int.getElementsByTagNameNS(GML, 'LinearRing')[0];
        if (lr) rings.push(ring(lr));
      }
      if (rings.length > 0 && rings[0]!.length >= 4) out.push(rings);
    }
  }
  return out;
}

/** WMS GetFeatureInfo parcely v bodě (S-JTSK). */
export function parcelInfoUrl(x: number, y: number): string {
  const d = 1; // okno ±1 m, dotaz na prostřední pixel
  const params = new URLSearchParams({
    SERVICE: 'WMS',
    VERSION: '1.3.0',
    REQUEST: 'GetFeatureInfo',
    LAYERS: 'polygony_parcel',
    QUERY_LAYERS: 'polygony_parcel',
    STYLES: '',
    CRS: 'EPSG:5514',
    BBOX: `${x - d},${y - d},${x + d},${y + d}`,
    WIDTH: '3',
    HEIGHT: '3',
    I: '1',
    J: '1',
    INFO_FORMAT: 'text/html',
    FEATURE_COUNT: '1',
  });
  return `${KN_WMS}?${params.toString()}`;
}

/** Odkaz do Nahlížení do KN: identifikace parcely podle souřadnic S-JTSK (celé metry). */
export function nahlizeniUrl(x: number, y: number): string {
  return `https://nahlizenidokn.cuzk.gov.cz/MapaIdentifikace.aspx?l=KN&x=${Math.round(x)}&y=${Math.round(y)}`;
}

/** Přečte HTML odpovědi GetFeatureInfo (tabulka popisek → hodnota). */
export function parseParcelInfo(html: string): ParcelInfo | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const rows = new Map<string, HTMLTableCellElement>();
  doc.querySelectorAll('tr').forEach((tr) => {
    const cells = tr.querySelectorAll(':scope > td');
    if (cells.length === 2) rows.set((cells[0]!.textContent ?? '').trim(), cells[1] as HTMLTableCellElement);
  });
  const find = (prefix: string) => [...rows.entries()].find(([k]) => k.startsWith(prefix))?.[1];
  const kuCell = find('Katastrální území');
  const numCell = find('Parcelní číslo');
  if (!kuCell || !numCell) return null;
  const areaText = (find('Výměra')?.textContent ?? '').replace(/\s/g, '');
  const area = Number(areaText);
  return {
    ku: (kuCell.textContent ?? '').trim(),
    kuUrl: kuCell.querySelector('a')?.getAttribute('href') ?? null,
    parcelNumber: (numCell.textContent ?? '').trim(),
    areaM2: areaText && Number.isFinite(area) ? area : null,
    vdpUrl: find('Odkaz do VDP')?.querySelector('a')?.getAttribute('href') ?? null,
    parcelId: /\/parcely\/(\d+)/.exec(find('Odkaz do VDP')?.querySelector('a')?.getAttribute('href') ?? '')?.[1] ?? null,
  };
}
