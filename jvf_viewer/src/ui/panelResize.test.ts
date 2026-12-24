import { describe, expect, it } from 'vitest';
import { clampPanelWidth, KEY_STEP_PX } from './panelResize';

describe('clampPanelWidth — meze šířky bočního panelu', () => {
  it('šířka uvnitř mezí zůstane', () => {
    expect(clampPanelWidth(400, 280, 1400)).toBe(400);
  });

  it('nejméně minWidth, nejvýš 60 % okna', () => {
    expect(clampPanelWidth(100, 280, 1400)).toBe(280);
    expect(clampPanelWidth(2000, 280, 1400)).toBe(840);
  });

  it('krok šipky je 24 px', () => {
    expect(KEY_STEP_PX).toBe(24);
    expect(clampPanelWidth(400 + KEY_STEP_PX, 280, 1400)).toBe(424);
  });
});
