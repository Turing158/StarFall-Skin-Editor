import type { PixelHit, Rgba, Tool } from './skin';
import { SIZE } from './skin';

export const BRUSH_TYPES = [
  { value: 'square', label: '方形笔刷' },
  { value: 'circle', label: '圆形笔刷' },
  { value: 'noise', label: '噪点笔刷' },
  { value: 'dither', label: '抖动笔刷' },
] as const;
export type BrushType = typeof BRUSH_TYPES[number]['value'];
export interface BrushSettings { type: BrushType; noise: number }
export const DEFAULT_BRUSH: BrushSettings = { type: 'square', noise: 20 };

export const MIN_BRUSH_SIZE = 1;
export const MAX_BRUSH_SIZE = 16;

export function clampBrushSize(size: number) {
  return Number.isFinite(size) ? Math.max(MIN_BRUSH_SIZE, Math.min(MAX_BRUSH_SIZE, Math.round(size))) : MIN_BRUSH_SIZE;
}

export function toolSize(tool: Tool, size: number) {
  return tool === 'brush' || tool === 'line' || tool === 'eraser' ? clampBrushSize(size) : 1;
}

export function brushBounds(hit: PixelHit, size: number) {
  const width = clampBrushSize(size);
  // Even widths extend one extra pixel to the right and down.
  const offset = Math.floor((width - 1) / 2);
  const x = Math.max(hit.face.x, hit.x - offset);
  const y = Math.max(hit.face.y, hit.y - offset);
  const right = Math.min(hit.face.x + hit.face.width, hit.x - offset + width);
  const bottom = Math.min(hit.face.y + hit.face.height, hit.y - offset + width);
  return { x, y, width: right - x, height: bottom - y };
}

export function visitBrush(hit: PixelHit, size: number, visit: (x: number, y: number) => void, type: BrushType = 'square') {
  size = clampBrushSize(size);
  const bounds = brushBounds(hit, size);
  const offset = Math.floor((size - 1) / 2);
  const centerX = hit.x - offset + (size - 1) / 2;
  const centerY = hit.y - offset + (size - 1) / 2;
  for (let y = bounds.y; y < bounds.y + bounds.height; y++) {
    for (let x = bounds.x; x < bounds.x + bounds.width; x++) {
      if (type === 'circle' && (x - centerX) ** 2 + (y - centerY) ** 2 > ((size - 0.5) / 2) ** 2) continue;
      if (type === 'dither' && ((x - hit.face.x + y - hit.face.y) & 1)) continue;
      visit(x, y);
    }
  }
}

/** Boundary segments in atlas coordinates, including holes in dither patterns. */
export function brushOutline(hit: PixelHit, size: number, type: BrushType = 'square') {
  const pixels = new Set<number>();
  visitBrush(hit, size, (x, y) => pixels.add(y * SIZE + x), type);
  const segments: [number, number, number, number][] = [];
  for (const index of pixels) {
    const x = index % SIZE, y = Math.floor(index / SIZE);
    if (!pixels.has(index - SIZE)) segments.push([x, y, x + 1, y]);
    if (!pixels.has(index + SIZE)) segments.push([x, y + 1, x + 1, y + 1]);
    if (x === 0 || !pixels.has(index - 1)) segments.push([x, y, x, y + 1]);
    if (x === SIZE - 1 || !pixels.has(index + 1)) segments.push([x + 1, y, x + 1, y + 1]);
  }
  return segments;
}

/** Stable surface-local noise keeps preview, repeated passes and mirrored colors identical. */
export function brushColor(color: Rgba, x: number, y: number, settings: BrushSettings = DEFAULT_BRUSH): Rgba {
  if (settings.type !== 'noise' || color[3] === 0) return color;
  let hash = Math.imul(x + 1, 374761393) ^ Math.imul(y + 1, 668265263);
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  const variation = (((hash ^ (hash >>> 16)) >>> 0) / 0xffffffff * 2 - 1) * Math.max(0, Math.min(100, settings.noise)) / 100;
  const mix = (value: number) => Math.round(value + (variation > 0 ? 255 - value : value) * variation);
  return [mix(color[0]), mix(color[1]), mix(color[2]), color[3]];
}

export function visitStroke(start: PixelHit, end: PixelHit, size: number, visit: (x: number, y: number) => void, type: BrushType = 'square') {
  if (start.face.key !== end.face.key) return;
  let x = start.x, y = start.y;
  const dx = Math.abs(end.x - x), dy = -Math.abs(end.y - y);
  const sx = x < end.x ? 1 : -1, sy = y < end.y ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    visitBrush({ x, y, face: start.face }, size, visit, type);
    if (x === end.x && y === end.y) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}
