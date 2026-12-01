import { describe, expect, it, vi } from 'vitest';
import { SkinDocument } from './document';
import { facesFor, SIZE } from './skin';

const face = facesFor('head', 'base', 'classic').find(item => item.name === 'front')!;
const hit = { x: 11, y: 11, face };
const index = (hit.y * SIZE + hit.x) * 4;
const original = new Uint8ClampedArray(SIZE * SIZE * 4);
original.set([120, 80, 40, 128], index);
const pixel = (pixels: Uint8ClampedArray) => Array.from(pixels.slice(index, index + 4));

describe('hover previews', () => {
  it.each([
    ['pencil', '#FF008080', [255, 0, 128, 128]],
    ['brush', '#FF008000', [0, 0, 0, 0]],
    ['eraser', '#FF0080', [0, 0, 0, 0]],
    ['shadow', '#FF0080', [90, 60, 30, 128]],
    ['highlight', '#FF0080', [154, 124, 94, 128]],
  ] as const)('%s previews exactly one future stroke without editing or changing history', (tool, color, expected) => {
    const doc = new SkinDocument(original);
    const snapshot = doc.getSnapshot();
    doc.previewHover('2d', hit, tool, color, 25, 3);
    expect(pixel(doc.getDisplayPixels())).toEqual(expected);
    expect(doc.pixels).toEqual(original);
    expect(doc.getSnapshot()).toBe(snapshot);
    expect(doc.sample(hit.x, hit.y)).toBe('#78502880');
    const preview = doc.getDisplayPixels();
    doc.paint(hit, tool, color, 25, 3);
    doc.paint(hit, tool, color, 25, 3);
    doc.endStroke();
    expect(doc.pixels).toEqual(preview);
    expect(doc.getDisplayPixels()).toEqual(preview);
    doc.undo();
    expect(doc.pixels).toEqual(original);
    expect(doc.getSnapshot().canUndo).toBe(false);
  });

  it('replaces rather than accumulates hover shading, skips clear pixels and preserves redo', () => {
    const doc = new SkinDocument(original);
    doc.paint(hit, 'pencil', '#ABCDEF');
    doc.endStroke();
    doc.undo();
    const snapshot = doc.getSnapshot();
    for (let i = 0; i < 5; i++) doc.previewHover('3d', hit, 'shadow', '#000000', 25);
    expect(pixel(doc.getDisplayPixels())).toEqual([90, 60, 30, 128]);
    doc.previewHover('3d', hit, 'highlight', '#000000', 50);
    expect(pixel(doc.getDisplayPixels())).toEqual([188, 168, 148, 128]);
    doc.previewHover('3d', { ...hit, x: 12 }, 'highlight', '#000000', 50);
    expect(doc.getDisplayPixels()).toEqual(original);
    doc.clearHoverPreview('3d');
    expect(doc.getSnapshot()).toBe(snapshot);
    doc.redo();
    expect(doc.sample(11, 11)).toBe('#ABCDEF');
  });

  it.each(['classic', 'slim'] as const)('clips brush previews to every %s arm face in either layer', model => {
    for (const layer of ['base', 'outer'] as const) {
      for (const face of facesFor('rightArm', layer, model)) {
        const doc = new SkinDocument(new Uint8ClampedArray(SIZE * SIZE * 4));
        doc.previewHover('2d', { face, x: face.x, y: face.y }, 'brush', '#ABCDEF80', 20, 4);
        const preview = doc.getDisplayPixels();
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const inside = x >= face.x && x < face.x + Math.min(3, face.width) && y >= face.y && y < face.y + Math.min(3, face.height);
            expect(preview[(y * SIZE + x) * 4 + 3]).toBe(inside ? 128 : 0);
          }
        }
      }
    }
  });

  it('does not let inactive views clear another view, and avoids redundant redraws', () => {
    const doc = new SkinDocument(original);
    const listener = vi.fn();
    doc.subscribe(listener);
    doc.previewHover('3d', hit, 'eraser', '#000000');
    doc.previewHover('3d', { ...hit }, 'eraser', '#000000');
    doc.clearHoverPreview('2d');
    expect(listener).toHaveBeenCalledTimes(1);
    expect(pixel(doc.getDisplayPixels())).toEqual([0, 0, 0, 0]);
    doc.previewHover('3d', null, 'eraser', '#000000');
    expect(doc.getDisplayPixels()).toEqual(original);
    expect(listener).toHaveBeenCalledTimes(2);
  });

  it('clears for unsupported tools, active strokes, line drafts and model or skin changes', () => {
    const doc = new SkinDocument(original);
    for (const tool of ['fill', 'picker', 'line'] as const) {
      doc.previewHover('2d', hit, 'eraser', '#000000');
      doc.previewHover('2d', hit, tool, '#000000');
      expect(doc.getDisplayPixels()).toEqual(original);
    }
    doc.paint(hit, 'shadow', '#000000', 25);
    doc.previewHover('2d', hit, 'shadow', '#000000', 25);
    expect(doc.getDisplayPixels()).toEqual(doc.pixels);
    doc.endStroke();
    doc.previewHover('2d', hit, 'eraser', '#000000');
    doc.paint(hit, 'line', '#ABCDEF');
    doc.previewHover('2d', hit, 'eraser', '#000000');
    expect(pixel(doc.getDisplayPixels())).toEqual([171, 205, 239, 255]);
    doc.cancelLine();
    expect(doc.getDisplayPixels()).toEqual(doc.pixels);
    doc.previewHover('2d', hit, 'eraser', '#000000');
    doc.setModel('slim');
    expect(doc.getDisplayPixels()).toEqual(doc.pixels);
    doc.previewHover('2d', hit, 'eraser', '#000000');
    doc.replaceInitial(original, '新作品', 'classic');
    expect(doc.getDisplayPixels()).toEqual(original);
  });
});
