import { SIZE } from './skin';

export interface Point2D { x: number; y: number }
export interface View2D { zoom: number; offset: Point2D }
export interface Pinch2D { distance: number; center: Point2D }

export const MIN_2D_ZOOM = 1;
export const MAX_2D_ZOOM = 32;

export function clampZoom(zoom: number) {
  return Math.max(MIN_2D_ZOOM, Math.min(MAX_2D_ZOOM, zoom));
}

export function fitTextureZoom(width: number, height: number) {
  return clampZoom(Math.min(6, (width - 64) / SIZE, (height - 160) / SIZE));
}

// Match OrbitControls' wheel sensitivity, including line/page and trackpad events.
export function wheelZoomFactor(event: { deltaY: number; deltaMode: number; ctrlKey: boolean }) {
  const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? 100 : 1;
  return Math.pow(0.95, event.deltaY * units * (event.ctrlKey ? 10 : 1) * 0.01);
}

export function screenToTexture(point: Point2D, center: Point2D, view: View2D): Point2D | null {
  const x = Math.floor((point.x - center.x - view.offset.x) / view.zoom + SIZE / 2);
  const y = Math.floor((point.y - center.y - view.offset.y) / view.zoom + SIZE / 2);
  return x >= 0 && x < SIZE && y >= 0 && y < SIZE ? { x, y } : null;
}

// Keep the texture point beneath the fingers anchored as their midpoint moves.
export function pinchView(view: View2D, center: Point2D, before: Pinch2D, next: Pinch2D): View2D {
  const zoom = clampZoom(view.zoom * (before.distance > 0 && next.distance > 0 ? next.distance / before.distance : 1));
  const ratio = zoom / view.zoom;
  return {
    zoom,
    offset: {
      x: next.center.x - center.x - (before.center.x - center.x - view.offset.x) * ratio,
      y: next.center.y - center.y - (before.center.y - center.y - view.offset.y) * ratio,
    },
  };
}
