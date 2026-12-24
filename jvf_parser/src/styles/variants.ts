/**
 * Výčet vzhledů objektu podle hodnot číselníků ve stylu dialektu (UDM, ŽXML)
 * — jediný výčet pro Legendu DTM (`listLookVariants`) i balík znaků vieweru.
 */
import { labelForAttribute } from '../router.js';
import type { Appearance, ObjectStyle } from './types.js';

/** Jedna hodnota (nebo kombinace hodnot) číselníku ve stylu dialektu. */
export interface StyleVariant {
  /** Atribut(y) — u složených pravidel spojené „ + ". */
  attr: string;
  /** Kód hodnoty — u složených pravidel spojené „ + ". */
  value: string;
  /** Český popisek z číselníku (u složených „ · "), chybí-li v číselníku, `undefined`. */
  label: string | undefined;
  /** Vzhled hodnoty — u stylu dialektu sloučený se základem, u rozšíření sám. */
  app: Appearance;
}

/**
 * Varianty stylu objektu podle hodnot číselníků (pravidla `rules` a složená
 * `cases`). Rozšíření číselníků (`mergeBase: false`) se se základem
 * neslučuje — stejně jako v mapě (`resolveExtensionAppearance`).
 */
export function listStyleVariants(style: ObjectStyle, version: string, mergeBase: boolean): StyleVariant[] {
  const merge = (app: Appearance): Appearance => (mergeBase ? { ...style.base, ...app } : app);
  const out: StyleVariant[] = [];
  for (const rule of style.rules ?? []) {
    for (const [value, app] of Object.entries(rule.values)) {
      out.push({ attr: rule.attr, value, label: labelForAttribute(rule.attr, value, version), app: merge(app) });
    }
  }
  for (const c of style.cases ?? []) {
    const when = Object.entries(c.when);
    out.push({
      attr: when.map(([attr]) => attr).join(' + '),
      value: when.map(([, value]) => value).join(' + '),
      label: when.map(([attr, value]) => labelForAttribute(attr, value, version) ?? value).join(' · '),
      app: merge(c.app),
    });
  }
  return out;
}
