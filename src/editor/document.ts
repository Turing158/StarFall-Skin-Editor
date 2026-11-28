import { createTemplate, hexToRgba, rgbaToHex, SIZE } from './skin';
import type { Face, Model, OuterLayerMode, PixelHit, Rgba, Tool } from './skin';
import { clampShadingOpacity, DEFAULT_SHADING_OPACITY } from './shading';

interface Frame { pixels: Uint8ClampedArray; name: string; model: Model; outerLayerMode: OuterLayerMode }
export interface DocumentSnapshot {
  revision: number;
  canUndo: boolean;
  canRedo: boolean;
  name: string;
  model: Model;
  outerLayerMode: OuterLayerMode;
}

export class SkinDocument {
  pixels: Uint8ClampedArray;
  private name = '薄荷旅人';
  private model: Model = 'classic';
  private outerLayerMode: OuterLayerMode = 'full';
  private listeners = new Set<() => void>();
  private undoStack: Frame[] = [];
  private redoStack: Frame[] = [];
  private before: Frame | null = null;
  private changed = false;
  private previous: PixelHit | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private canvasDirty = true;
  private snapshot: DocumentSnapshot = { revision: 0, canUndo: false, canRedo: false, name: this.name, model: this.model, outerLayerMode: this.outerLayerMode };

  constructor(pixels = createTemplate()) { this.pixels = pixels.slice(); }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  getSnapshot = () => this.snapshot;
  private frame(): Frame { return { pixels: this.pixels.slice(), name: this.name, model: this.model, outerLayerMode: this.outerLayerMode }; }
  private emit() {
    this.canvasDirty = true;
    this.snapshot = {
      revision: this.snapshot.revision + 1,
      canUndo: this.undoStack.length > 0,
      canRedo: this.redoStack.length > 0,
      name: this.name, model: this.model, outerLayerMode: this.outerLayerMode,
    };
    this.listeners.forEach(listener => listener());
  }
  getCanvas() {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.canvas.width = this.canvas.height = SIZE;
    }
    if (this.canvasDirty) {
      const context = this.canvas.getContext('2d')!;
      context.putImageData(new ImageData(new Uint8ClampedArray(this.pixels), SIZE, SIZE), 0, 0);
      this.canvasDirty = false;
    }
    return this.canvas;
  }
  beginStroke() {
    if (this.before) return;
    this.before = this.frame();
    this.changed = false;
    this.previous = null;
  }
  breakLine() { this.previous = null; }
  endStroke = () => {
    if (!this.before) return;
    if (this.changed) {
      this.undoStack.push(this.before);
      if (this.undoStack.length > 50) this.undoStack.shift();
      this.redoStack = [];
    }
    this.before = null;
    this.previous = null;
    if (this.changed) this.emit();
    this.changed = false;
  };
  private put(x: number, y: number, color: Rgba) {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return false;
    const index = (y * SIZE + x) * 4;
    if (color.every((value, i) => this.pixels[index + i] === value)) return false;
    this.pixels.set(color, index);
    this.changed = true;
    return true;
  }
  sample(x: number, y: number) {
    const index = (y * SIZE + x) * 4;
    return this.pixels[index + 3] ? rgbaToHex(this.pixels.subarray(index, index + 4)) : null;
  }
  paint(hit: PixelHit | null, tool: Tool, color: string, opacity = DEFAULT_SHADING_OPACITY) {
    if (!hit) { this.breakLine(); return null; }
    if (tool === 'picker') return this.sample(hit.x, hit.y) ?? '#00000000';
    this.beginStroke();
    const shading = tool === 'shadow' || tool === 'highlight';
    const strength = clampShadingOpacity(opacity) / 100;
    const rgba: Rgba = tool === 'eraser' ? [0, 0, 0, 0] : hexToRgba(color);
    if (rgba[3] === 0) rgba.fill(0);
    if (tool === 'fill') {
      this.fill(hit.x, hit.y, hit.face, rgba);
    } else {
      const start = this.previous?.face.key === hit.face.key ? this.previous : hit;
      let x = start.x;
      let y = start.y;
      const dx = Math.abs(hit.x - x), dy = -Math.abs(hit.y - y);
      const sx = x < hit.x ? 1 : -1, sy = y < hit.y ? 1 : -1;
      let error = dx + dy;
      for (;;) {
        if (shading) {
          // Blend against the stroke's original pixels so overlapping samples stay even.
          const index = (y * SIZE + x) * 4;
          const source = this.before!.pixels;
          if (source[index + 3]) {
            const target = tool === 'shadow' ? 0 : 255;
            this.put(x, y, [
              Math.round(source[index] + (target - source[index]) * strength),
              Math.round(source[index + 1] + (target - source[index + 1]) * strength),
              Math.round(source[index + 2] + (target - source[index + 2]) * strength),
              source[index + 3],
            ]);
          }
        } else this.put(x, y, rgba);
        if (x === hit.x && y === hit.y) break;
        const twice = 2 * error;
        if (twice >= dy) { error += dy; x += sx; }
        if (twice <= dx) { error += dx; y += sy; }
      }
    }
    this.previous = hit;
    if (this.changed) this.emit();
    return null;
  }
  private fill(x: number, y: number, face: Face, color: Rgba) {
    const offset = (y * SIZE + x) * 4;
    const source = this.pixels.slice(offset, offset + 4);
    if (color.every((value, i) => source[i] === value)) return;
    const queue: [number, number][] = [[x, y]];
    while (queue.length) {
      const [px, py] = queue.pop()!;
      if (px < face.x || py < face.y || px >= face.x + face.width || py >= face.y + face.height) continue;
      const index = (py * SIZE + px) * 4;
      if (!source.every((value, i) => this.pixels[index + i] === value)) continue;
      this.put(px, py, color);
      queue.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
  }
  private restore(frame: Frame) {
    this.pixels = frame.pixels.slice();
    this.name = frame.name;
    this.model = frame.model;
    this.outerLayerMode = frame.outerLayerMode;
    this.emit();
  }
  undo = () => {
    this.endStroke();
    const frame = this.undoStack.pop();
    if (!frame) return;
    this.redoStack.push(this.frame());
    this.restore(frame);
  };
  redo = () => {
    this.endStroke();
    const frame = this.redoStack.pop();
    if (!frame) return;
    this.undoStack.push(this.frame());
    this.restore(frame);
  };
  replace(pixels: Uint8ClampedArray, name: string, model: Model = this.model, outerLayerMode: OuterLayerMode = this.outerLayerMode) {
    if (pixels.length !== SIZE * SIZE * 4) throw new Error('皮肤数据必须为 64 × 64 像素');
    this.endStroke();
    this.undoStack.push(this.frame());
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
    this.restore({ pixels, name, model, outerLayerMode });
  }
  replaceInitial(pixels: Uint8ClampedArray, name: string, model: Model, outerLayerMode?: OuterLayerMode) {
    if (pixels.length !== SIZE * SIZE * 4) throw new Error('皮肤数据必须为 64 × 64 像素');
    this.endStroke();
    this.undoStack = [];
    this.redoStack = [];
    this.restore({ pixels, name, model, outerLayerMode: outerLayerMode ?? this.outerLayerMode });
  }
  rename(name: string) {
    const trimmed = name.trim().slice(0, 48);
    if (!trimmed || trimmed === this.name) return;
    this.name = trimmed;
    this.emit();
  }
  setModel(model: Model) {
    if (model === this.model) return;
    this.endStroke();
    this.undoStack.push(this.frame());
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
    this.model = model;
    this.emit();
  }
}
