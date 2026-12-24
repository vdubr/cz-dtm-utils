import { describe, expect, it } from 'vitest';
import { mmToPx } from './resolveStyle';

describe('mmToPx', () => {
  it('1 mm ≈ 3,78 px, minimum 1 px', () => {
    expect(mmToPx(1)).toBeCloseTo(3.78, 12);
    expect(mmToPx(0.5)).toBeCloseTo(1.89, 12);
    expect(mmToPx(0.25)).toBe(1); // 0,945 px → minimum
    expect(mmToPx(0)).toBe(1);
    expect(mmToPx(-1)).toBe(1);
  });
});
