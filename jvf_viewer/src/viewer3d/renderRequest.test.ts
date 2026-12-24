import { describe, expect, it } from 'vitest';
import { requestThreeRender, setLineResolution, takeThreeRenderRequest } from './renderRequest';

/** Materiál s rozlišením jako `LineMaterial` (bez three.js). */
function material(x = 0, y = 0) {
  return {
    resolution: {
      x,
      y,
      set(nx: number, ny: number) {
        this.x = nx;
        this.y = ny;
        return this;
      },
    },
  };
}

describe('žádost o překreslení 3D', () => {
  it('jedna žádost = jeden snímek, další snímky bez žádosti nekreslí', () => {
    takeThreeRenderRequest();
    requestThreeRender();
    requestThreeRender();
    expect(takeThreeRenderRequest()).toBe(true);
    expect(takeThreeRenderRequest()).toBe(false);
  });

  it('změna rozlišení čar požádá o překreslení, stejné rozlišení ne', () => {
    takeThreeRenderRequest();
    const m = material(800, 600);
    setLineResolution([m], { width: 800, height: 600 });
    expect(takeThreeRenderRequest()).toBe(false);
    setLineResolution([m], { width: 1024, height: 600 });
    expect(m.resolution.x).toBe(1024);
    expect(takeThreeRenderRequest()).toBe(true);
  });
});
