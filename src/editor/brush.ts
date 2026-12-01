import type { PixelHit, Tool } from './skin';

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

export function visitStroke(start: PixelHit, end: PixelHit, size: number, visit: (x: number, y: number) => void) {
  if (start.face.key !== end.face.key) return;
  let x = start.x, y = start.y;
  const dx = Math.abs(end.x - x), dy = -Math.abs(end.y - y);
  const sx = x < end.x ? 1 : -1, sy = y < end.y ? 1 : -1;
  let error = dx + dy;
  for (;;) {
    const bounds = brushBounds({ x, y, face: start.face }, size);
    for (let py = bounds.y; py < bounds.y + bounds.height; py++) {
      for (let px = bounds.x; px < bounds.x + bounds.width; px++) visit(px, py);
    }
    if (x === end.x && y === end.y) break;
    const twice = 2 * error;
    if (twice >= dy) { error += dy; x += sx; }
    if (twice <= dx) { error += dx; y += sy; }
  }
}
