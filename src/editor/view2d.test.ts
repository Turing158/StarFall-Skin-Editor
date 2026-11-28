import { describe, expect, it } from 'vitest';
import { clampZoom, fitTextureZoom, MAX_2D_ZOOM, MIN_2D_ZOOM, pinchView, screenToTexture, wheelZoomFactor } from './view2d';

describe('2D view coordinates', () => {
  it('picks the same texture pixel after panning at fractional zoom', () => {
    const center = { x: 460, y: 315 };
    for (const offset of [{ x: 0, y: 0 }, { x: 125, y: -80 }, { x: -200.25, y: 60.5 }]) {
      for (const zoom of [1, 4.125, 6.9, 32]) {
        for (const pixel of [{ x: 0, y: 0 }, { x: 11, y: 11 }, { x: 63, y: 63 }]) {
          const point = { x: center.x + offset.x + (pixel.x + 0.5 - 32) * zoom, y: center.y + offset.y + (pixel.y + 0.5 - 32) * zoom };
          expect(screenToTexture(point, center, { zoom, offset })).toEqual(pixel);
        }
      }
    }
  });

  it('rejects points outside all four edges of a translated texture', () => {
    const view = { zoom: 4, offset: { x: 20, y: -30 } };
    for (const point of [{ x: -109, y: 0 }, { x: 148, y: 0 }, { x: 0, y: -159 }, { x: 0, y: 98 }]) {
      expect(screenToTexture(point, { x: 0, y: 0 }, view)).toBeNull();
    }
    expect(screenToTexture({ x: -108, y: -158 }, { x: 0, y: 0 }, view)).toEqual({ x: 0, y: 0 });
  });

  it('anchors the same texture point during simultaneous pinch and pan', () => {
    const center = { x: 400, y: 300 };
    const view = { zoom: 6, offset: { x: 30, y: -20 } };
    const before = { center: { x: 307, y: 157 }, distance: 60 };
    const next = { center: { x: 360, y: 202 }, distance: 90 };
    const pixel = screenToTexture(before.center, center, view);
    expect(pixel).toEqual({ x: 11, y: 11 });
    const transformed = pinchView(view, center, before, next);
    expect(transformed.zoom).toBe(9);
    expect(screenToTexture(next.center, center, transformed)).toEqual(pixel);
  });

  it('keeps pinch panning stable at zoom limits and with coincident fingers', () => {
    for (const zoom of [MIN_2D_ZOOM, MAX_2D_ZOOM]) {
      const before = { center: { x: 100, y: 100 }, distance: 60 };
      const next = { center: { x: 120, y: 130 }, distance: zoom === MIN_2D_ZOOM ? 30 : 120 };
      expect(pinchView({ zoom, offset: { x: 0, y: 0 } }, before.center, before, next)).toEqual({ zoom, offset: { x: 20, y: 30 } });
    }
    expect(pinchView({ zoom: 6, offset: { x: 0, y: 0 } }, { x: 0, y: 0 },
      { center: { x: 0, y: 0 }, distance: 0 }, { center: { x: 10, y: 15 }, distance: 20 },
    )).toEqual({ zoom: 6, offset: { x: 10, y: 15 } });
  });
});

describe('2D zoom', () => {
  it('uses the 3D wheel scale and normalizes wheel units and trackpad pinch', () => {
    const wheel = (deltaY: number, deltaMode = 0, ctrlKey = false) => wheelZoomFactor({ deltaY, deltaMode, ctrlKey });
    expect(wheel(100)).toBeCloseTo(0.95);
    expect(wheel(-100)).toBeCloseTo(1 / 0.95);
    expect(wheel(16)).toBeCloseTo(wheel(1, 1));
    expect(wheel(100)).toBeCloseTo(wheel(1, 2));
    expect(wheel(100)).toBeCloseTo(wheel(10, 0, true));
    expect(wheel(0)).toBe(1);
  });

  it('fits small screens and limits repeated zoom gestures', () => {
    const mobileZoom = fitTextureZoom(347, 450);
    expect(mobileZoom * 64).toBeLessThanOrEqual(347 - 64);
    expect(mobileZoom * 64).toBeLessThanOrEqual(450 - 160);
    expect(fitTextureZoom(980, 574)).toBe(6);
    expect(clampZoom(0.001)).toBe(MIN_2D_ZOOM);
    expect(clampZoom(10000)).toBe(MAX_2D_ZOOM);
  });
});
