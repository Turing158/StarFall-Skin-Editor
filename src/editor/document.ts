import { createTemplate, facesFor, hexToRgba, rgbaToHex, SIZE } from './skin';
import type { Face, Layer, Mode, Model, OuterLayerMode, Part, PixelHit, Rgba, Tool } from './skin';
import { DEFAULT_SHADING_OPACITY, shadePixel } from './shading';
import { brushColor, DEFAULT_BRUSH, toolSize, visitStroke } from './brush';
import type { BrushSettings } from './brush';
import { MIRROR_PART, mirroredFace, mirroredPixel, symmetricVisitor } from './symmetry';
import type { SymmetryOptions } from './symmetry';
import type { RecentColorTool } from './skin';

export interface EditLocks {
  transparency: boolean;
  parts: Partial<Record<Part, boolean>>;
}

const unlocked: EditLocks = { transparency: false, parts: {} };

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
  private locks = unlocked;
  private name = '薄荷旅人';
  private model: Model = 'classic';
  private outerLayerMode: OuterLayerMode = 'full';
  private listeners = new Set<() => void>();
  private colorListeners = new Set<(color: string, tool: RecentColorTool) => void>();
  private strokeColor: { color: string; tool: RecentColorTool } | null = null;
  private undoStack: Frame[] = [];
  private redoStack: Frame[] = [];
  private before: Frame | null = null;
  private changed = false;
  private previous: PixelHit | null = null;
  private canvas: HTMLCanvasElement | null = null;
  private canvasDirty = true;
  private displayCanvas: HTMLCanvasElement | null = null;
  private displayDirty = true;
  private line: { start: PixelHit; end: PixelHit | null; color: string; size: number; symmetry?: SymmetryOptions } | null = null;
  private hoverPreview: { owner: Mode; hit: PixelHit; tool: Tool; color: string; opacity: number; size: number; symmetry?: SymmetryOptions; brush: BrushSettings } | null = null;
  private snapshot: DocumentSnapshot = { revision: 0, canUndo: false, canRedo: false, name: this.name, model: this.model, outerLayerMode: this.outerLayerMode };

  constructor(pixels = createTemplate()) { this.pixels = pixels.slice(); }
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener); }; };
  subscribeColorUse = (listener: (color: string, tool: RecentColorTool) => void) => { this.colorListeners.add(listener); return () => { this.colorListeners.delete(listener); }; };
  getLocks = () => this.locks;
  toggleLock(target: Part | 'transparency') {
    this.endStroke();
    this.clearHoverPreview();
    const { transparency, parts } = this.locks;
    this.locks = target === 'transparency'
      ? { transparency: !transparency, parts }
      : { transparency, parts: { ...parts, [target]: !parts[target] } };
    this.emitDisplay();
  }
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
    this.emitDisplay();
  }
  private emitDisplay() {
    // Preview notifications redraw canvases without advancing the saved document snapshot.
    this.displayDirty = true;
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
  private strokeVisitor(face: Face, symmetry: SymmetryOptions | undefined, visit: (x: number, y: number) => void) {
    const mirrorLocked = this.locks.parts[MIRROR_PART[face.part]];
    return symmetricVisitor(face, this.model, this.outerLayerMode, mirrorLocked ? undefined : symmetry, visit);
  }
  private writePixel(pixels: Uint8ClampedArray, x: number, y: number, color: Rgba) {
    const index = (y * SIZE + x) * 4;
    if (this.locks.transparency) {
      const alpha = pixels[index + 3];
      if (!alpha || !color[3]) return false;
      color = [color[0], color[1], color[2], alpha];
    }
    if (color.every((value, i) => pixels[index + i] === value)) return false;
    pixels.set(color, index);
    return true;
  }
  getDisplayPixels() {
    if (!this.line?.end && !this.hoverPreview) return this.pixels;
    const pixels = this.pixels.slice();
    if (this.line?.end) {
      const { start, end, size, color, symmetry } = this.line;
      const rgba = hexToRgba(color);
      if (rgba[3] === 0) rgba.fill(0);
      visitStroke(start, end, size, this.strokeVisitor(start.face, symmetry,
        (x, y) => this.writePixel(pixels, x, y, rgba)));
    } else if (this.hoverPreview) {
      const { hit, tool, color, opacity, size, symmetry, brush } = this.hoverPreview;
      const rgba: Rgba = tool === 'eraser' ? [0, 0, 0, 0] : hexToRgba(color);
      if (rgba[3] === 0) rgba.fill(0);
      let sourceColor = rgba;
      const visit = this.strokeVisitor(hit.face, symmetry, (x, y) => {
        const index = (y * SIZE + x) * 4;
        const result = tool === 'shadow' || tool === 'highlight' ? shadePixel(this.pixels, index, tool, opacity) : sourceColor;
        if (result) this.writePixel(pixels, x, y, result);
      });
      visitStroke(hit, hit, size, (x, y) => {
        sourceColor = tool === 'brush' ? brushColor(rgba, x - hit.face.x, y - hit.face.y, brush) : rgba;
        visit(x, y);
      }, tool === 'brush' ? brush.type : 'square');
    }
    return pixels;
  }
  previewHover(owner: Mode, hit: PixelHit | null, tool: Tool, color: string, opacity = DEFAULT_SHADING_OPACITY, size = 1, symmetry?: SymmetryOptions, brush: BrushSettings = DEFAULT_BRUSH) {
    if (!hit || this.locks.parts[hit.face.part] || this.before || this.line || !['pencil', 'brush', 'eraser', 'shadow', 'highlight'].includes(tool)) {
      this.clearHoverPreview(owner);
      return;
    }
    size = toolSize(tool, size);
    const previous = this.hoverPreview;
    if (previous?.owner === owner && previous.hit.face.key === hit.face.key && previous.hit.x === hit.x && previous.hit.y === hit.y && previous.tool === tool && previous.color === color && previous.opacity === opacity && previous.size === size && previous.symmetry === symmetry && previous.brush.type === brush.type && previous.brush.noise === brush.noise) return;
    this.hoverPreview = { owner, hit, tool, color, opacity, size, symmetry, brush };
    this.emitDisplay();
  }
  clearHoverPreview(owner?: Mode) {
    if (!this.hoverPreview || (owner && this.hoverPreview.owner !== owner)) return;
    this.hoverPreview = null;
    this.emitDisplay();
  }
  getDisplayCanvas() {
    if (!this.displayCanvas) {
      this.displayCanvas = document.createElement('canvas');
      this.displayCanvas.width = this.displayCanvas.height = SIZE;
    }
    if (this.displayDirty) {
      this.displayCanvas.getContext('2d')!.putImageData(new ImageData(new Uint8ClampedArray(this.getDisplayPixels()), SIZE, SIZE), 0, 0);
      this.displayDirty = false;
    }
    return this.displayCanvas;
  }
  commitLine() {
    const line = this.line;
    this.cancelLine();
    if (!line?.end) return;
    this.paint(line.start, 'brush', line.color, DEFAULT_SHADING_OPACITY, line.size, line.symmetry);
    this.paint(line.end, 'brush', line.color, DEFAULT_SHADING_OPACITY, line.size, line.symmetry);
    this.strokeColor = { color: line.color, tool: 'line' };
    this.endStroke();
  }
  cancelLine() {
    if (!this.line) return;
    this.line = null;
    this.emitDisplay();
  }
  beginStroke() {
    this.clearHoverPreview();
    if (this.before) return;
    this.before = this.frame();
    this.changed = false;
    this.strokeColor = null;
    this.previous = null;
  }
  breakLine() { this.previous = null; }
  endStroke = () => {
    this.cancelLine();
    if (!this.before) return;
    if (this.changed) {
      this.undoStack.push(this.before);
      if (this.undoStack.length > 50) this.undoStack.shift();
      this.redoStack = [];
    }
    this.before = null;
    this.previous = null;
    if (this.changed) {
      this.emit();
      const used = this.strokeColor;
      if (used) this.colorListeners.forEach(listener => listener(used.color, used.tool));
    }
    this.strokeColor = null;
    this.changed = false;
  };
  private put(x: number, y: number, color: Rgba) {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return false;
    if (this.writePixel(this.pixels, x, y, color)) this.changed = true;
  }
  sample(x: number, y: number) {
    const index = (y * SIZE + x) * 4;
    return this.pixels[index + 3] ? rgbaToHex(this.pixels.subarray(index, index + 4)) : null;
  }
  paint(hit: PixelHit | null, tool: Tool, color: string, opacity = DEFAULT_SHADING_OPACITY, size = 1, symmetry?: SymmetryOptions, brush: BrushSettings = DEFAULT_BRUSH) {
    this.clearHoverPreview();
    if (hit && tool !== 'picker' && this.locks.parts[hit.face.part]) hit = null;
    if (tool === 'line') {
      if (!this.line && hit) this.line = { start: hit, end: hit, color, size: toolSize(tool, size), symmetry };
      if (this.line) {
        this.line.end = hit?.face.key === this.line.start.face.key ? hit : null;
        this.emitDisplay();
      }
      return null;
    }
    if (!hit) { this.breakLine(); return null; }
    if (tool === 'picker') return this.sample(hit.x, hit.y) ?? '#00000000';
    this.beginStroke();
    if (tool === 'pencil' || tool === 'brush' || tool === 'fill') this.strokeColor = { color, tool };
    const rgba: Rgba = tool === 'eraser' ? [0, 0, 0, 0] : hexToRgba(color);
    if (rgba[3] === 0) rgba.fill(0);
    let sourceColor = rgba;
    const write = this.strokeVisitor(hit.face, symmetry, (x, y) => {
      if (tool === 'shadow' || tool === 'highlight') {
        // Use each side's original color; crossing the axis never compounds shading.
        const index = (y * SIZE + x) * 4;
        const result = shadePixel(this.before!.pixels, index, tool, opacity);
        if (result) this.put(x, y, result);
      } else this.put(x, y, sourceColor);
    });
    const visit = (x: number, y: number) => {
      sourceColor = tool === 'brush' ? brushColor(rgba, x - hit.face.x, y - hit.face.y, brush) : rgba;
      write(x, y);
    };
    if (tool === 'fill') this.fill(hit.x, hit.y, hit.face, visit);
    else {
      const start = this.previous?.face.key === hit.face.key ? this.previous : hit;
      visitStroke(start, hit, toolSize(tool, size), visit, tool === 'brush' ? brush.type : 'square');
    }
    this.previous = hit;
    if (this.changed) this.emit();
    return null;
  }
  private fill(x: number, y: number, face: Face, visit: (x: number, y: number) => void) {
    // Freeze connectivity before mirrored writes can change the source face.
    const pixels = this.pixels.slice();
    const offset = (y * SIZE + x) * 4;
    const source = pixels.subarray(offset, offset + 4);
    const visited = new Uint8Array(SIZE * SIZE);
    const queue: [number, number][] = [[x, y]];
    while (queue.length) {
      const [px, py] = queue.pop()!;
      if (px < face.x || py < face.y || px >= face.x + face.width || py >= face.y + face.height) continue;
      const index = (py * SIZE + px) * 4;
      if (visited[index / 4] || !source.every((value, i) => pixels[index + i] === value)) continue;
      visited[index / 4] = 1;
      visit(px, py);
      queue.push([px + 1, py], [px - 1, py], [px, py + 1], [px, py - 1]);
    }
  }
  mirrorPart(part: Part, scope: Layer | 'both') {
    this.endStroke();
    if (this.locks.parts[MIRROR_PART[part]]) return false;
    this.beginStroke();
    const original = this.before!.pixels;
    const layers: Layer[] = scope === 'both' ? ['base', 'outer'] : [scope];
    for (const layer of layers) {
      for (const face of facesFor(part, layer, this.model)) {
        const target = mirroredFace(face, this.model, this.outerLayerMode);
        if (!target) continue;
        for (let y = face.y; y < face.y + face.height; y++) {
          for (let x = face.x; x < face.x + face.width; x++) {
            const index = (y * SIZE + x) * 4;
            const mirror = mirroredPixel(x, y, face, target);
            this.put(mirror.x, mirror.y, [original[index], original[index + 1], original[index + 2], original[index + 3]]);
          }
        }
      }
    }
    const changed = this.changed;
    this.endStroke();
    return changed;
  }
  private restore(frame: Frame) {
    this.clearHoverPreview();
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
    this.locks = unlocked;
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
    this.clearHoverPreview();
    this.undoStack.push(this.frame());
    if (this.undoStack.length > 50) this.undoStack.shift();
    this.redoStack = [];
    this.model = model;
    this.emit();
  }
}
