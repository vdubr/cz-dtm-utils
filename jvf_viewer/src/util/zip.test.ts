import { describe, expect, it } from 'vitest';
import { crc32, createZip } from './zip';

const enc = new TextEncoder();
const dec = new TextDecoder();

describe('crc32', () => {
  it('známé hodnoty (CRC-32/ISO-HDLC)', () => {
    expect(crc32(new Uint8Array())).toBe(0);
    expect(crc32(enc.encode('123456789'))).toBe(0xcbf43926);
    expect(crc32(enc.encode('The quick brown fox jumps over the lazy dog'))).toBe(0x414fa339);
  });

  it('výsledek je bez znaménka (uint32)', () => {
    expect(crc32(enc.encode('a'))).toBe(0xe8b7be43);
    expect(crc32(enc.encode('a'))).toBeGreaterThan(0);
  });
});

interface Unzipped {
  name: string;
  flags: number;
  method: number;
  time: number;
  date: number;
  crc: number;
  data: Uint8Array;
}

/**
 * Minimální čtečka ZIP (jen „stored") — z konce archivu přes centrální
 * adresář k lokálním hlavičkám. Ověřuje, že archiv jde rozbalit.
 */
function unzip(zip: Uint8Array): Unzipped[] {
  const v = new DataView(zip.buffer, zip.byteOffset, zip.byteLength);
  const endPos = zip.length - 22;
  expect(v.getUint32(endPos, true)).toBe(0x06054b50);
  const count = v.getUint16(endPos + 10, true);
  expect(v.getUint16(endPos + 8, true)).toBe(count);
  const cdSize = v.getUint32(endPos + 12, true);
  let p = v.getUint32(endPos + 16, true);
  expect(p + cdSize).toBe(endPos);
  const out: Unzipped[] = [];
  for (let i = 0; i < count; i++) {
    expect(v.getUint32(p, true)).toBe(0x02014b50);
    const nameLen = v.getUint16(p + 28, true);
    const localOffset = v.getUint32(p + 42, true);
    const cdName = dec.decode(zip.subarray(p + 46, p + 46 + nameLen));
    const cdCrc = v.getUint32(p + 16, true);

    expect(v.getUint32(localOffset, true)).toBe(0x04034b50);
    const size = v.getUint32(localOffset + 18, true);
    expect(v.getUint32(localOffset + 22, true)).toBe(size);
    const lNameLen = v.getUint16(localOffset + 26, true);
    const extraLen = v.getUint16(localOffset + 28, true);
    const start = localOffset + 30 + lNameLen + extraLen;
    const entry: Unzipped = {
      name: dec.decode(zip.subarray(localOffset + 30, localOffset + 30 + lNameLen)),
      flags: v.getUint16(localOffset + 6, true),
      method: v.getUint16(localOffset + 8, true),
      time: v.getUint16(localOffset + 10, true),
      date: v.getUint16(localOffset + 12, true),
      crc: v.getUint32(localOffset + 14, true),
      data: zip.slice(start, start + size),
    };
    expect(entry.name).toBe(cdName);
    expect(entry.crc).toBe(cdCrc);
    out.push(entry);
    p += 46 + nameLen;
  }
  return out;
}

describe('createZip', () => {
  const now = new Date(2026, 11, 23, 14, 35, 58); // 23. 12. 2026 14:35:58 (místní čas)

  it('prázdný archiv = jen konec centrálního adresáře', () => {
    const zip = createZip([], now);
    expect(zip).toHaveLength(22);
    expect(unzip(zip)).toEqual([]);
  });

  it('položky jdou rozbalit: názvy UTF-8, data beze změny, CRC sedí', () => {
    const binary = new Uint8Array([0, 1, 2, 255]);
    const zip = createZip(
      [
        { name: 'symboly/značka_č1.svg', data: '<svg>Žluť</svg>' },
        { name: 'bin.dat', data: binary },
      ],
      now,
    );
    const entries = unzip(zip);
    expect(entries.map((e) => e.name)).toEqual(['symboly/značka_č1.svg', 'bin.dat']);
    expect(dec.decode(entries[0]!.data)).toBe('<svg>Žluť</svg>');
    expect([...entries[1]!.data]).toEqual([0, 1, 2, 255]);
    for (const e of entries) {
      expect(e.method).toBe(0); // stored
      expect(e.flags).toBe(0x0800); // UTF-8 názvy
      expect(e.crc).toBe(crc32(e.data));
    }
  });

  it('datum a čas ve formátu MS-DOS (sekundy po dvou)', () => {
    const [e] = unzip(createZip([{ name: 'a.txt', data: 'a' }], now));
    expect(e!.time).toBe((14 << 11) | (35 << 5) | 29);
    expect(e!.date).toBe(((2026 - 1980) << 9) | (12 << 5) | 23);
  });

  it('duplicitní názvy vynechá (první vyhrává), pořadí zachová', () => {
    const entries = unzip(
      createZip(
        [
          { name: 'b.txt', data: 'první' },
          { name: 'a.txt', data: 'a' },
          { name: 'b.txt', data: 'druhý' },
        ],
        now,
      ),
    );
    expect(entries.map((e) => [e.name, dec.decode(e.data)])).toEqual([
      ['b.txt', 'první'],
      ['a.txt', 'a'],
    ]);
  });
});
