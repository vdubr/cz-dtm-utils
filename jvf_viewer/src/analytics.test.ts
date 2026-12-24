import { describe, expect, it } from 'vitest';
import { extentProps, shouldEnableAnalytics, sizeBucket } from './analytics';

const MB = 1_048_576;

describe('sizeBucket', () => {
  it('hranice pásem (MiB)', () => {
    expect(sizeBucket(0)).toBe('<1 MB');
    expect(sizeBucket(MB - 1)).toBe('<1 MB');
    expect(sizeBucket(MB)).toBe('1–10 MB');
    expect(sizeBucket(10 * MB - 1)).toBe('1–10 MB');
    expect(sizeBucket(10 * MB)).toBe('10–50 MB');
    expect(sizeBucket(50 * MB - 1)).toBe('10–50 MB');
    expect(sizeBucket(50 * MB)).toBe('50+ MB');
    expect(sizeBucket(2_000 * MB)).toBe('50+ MB');
  });
});

describe('extentProps', () => {
  const extent = [-742123.6, -1043987.2, -741001.4, -1043000.5];

  it('přesný: zaokrouhlení na celé metry', () => {
    expect(extentProps(extent)).toEqual({
      min_x: -742124,
      min_y: -1043987,
      max_x: -741001,
      max_y: -1043000,
      ext_prec: 'm',
    });
  });

  it('hrubý: na 1 km směrem ven (data leží vždy uvnitř)', () => {
    expect(extentProps(extent, true)).toEqual({
      min_x: -743000,
      min_y: -1044000,
      max_x: -741000,
      max_y: -1043000,
      ext_prec: 'km',
    });
  });

  it('hrubý extent na celých kilometrech zůstane', () => {
    expect(extentProps([-743000, -1044000, -741000, -1043000], true)).toMatchObject({
      min_x: -743000,
      max_x: -741000,
    });
  });

  it('bez extentu, krátký nebo nekonečný extent → {}', () => {
    expect(extentProps(undefined)).toEqual({});
    expect(extentProps([1, 2, 3])).toEqual({});
    expect(extentProps([Infinity, -Infinity, -Infinity, Infinity])).toEqual({});
    expect(extentProps([0, 0, NaN, 0], true)).toEqual({});
  });
});

describe('shouldEnableAnalytics', () => {
  const prod = {
    prod: true,
    key: 'phc_x',
    hosts: 'superjvf.cz, www.superjvf.cz',
    hostname: 'superjvf.cz',
    webdriver: false,
  };

  it('produkce s klíčem na povoleném hostu → ano', () => {
    expect(shouldEnableAnalytics(prod)).toBe(true);
    expect(shouldEnableAnalytics({ ...prod, hostname: 'www.superjvf.cz' })).toBe(true);
  });

  it('vývoj, chybějící klíč nebo automatizovaný prohlížeč → ne', () => {
    expect(shouldEnableAnalytics({ ...prod, prod: false })).toBe(false);
    expect(shouldEnableAnalytics({ ...prod, key: undefined })).toBe(false);
    expect(shouldEnableAnalytics({ ...prod, key: '' })).toBe(false);
    expect(shouldEnableAnalytics({ ...prod, webdriver: true })).toBe(false);
  });

  it('jiný host (preview, localhost) nebo žádné povolené hosty → ne', () => {
    expect(shouldEnableAnalytics({ ...prod, hostname: 'cz-dtm-utils-git-develop.vercel.app' })).toBe(false);
    expect(shouldEnableAnalytics({ ...prod, hostname: 'localhost' })).toBe(false);
    expect(shouldEnableAnalytics({ ...prod, hosts: undefined })).toBe(false);
    expect(shouldEnableAnalytics({ ...prod, hosts: ' , ' })).toBe(false);
  });
});
