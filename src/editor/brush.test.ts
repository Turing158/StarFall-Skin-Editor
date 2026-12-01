import { describe, expect, it } from 'vitest';
import { SkinDocument } from './document';
import { brushBounds, clampBrushSize } from './brush';
import { facesFor, SIZE } from './skin';
import type { Face } from './skin';

const front = facesFor('head', 'base', 'classic').find(face => face.name === 'front')!;
const hit = (x: number, y: number, face: Face = front) => ({ x, y, face });
const empty = () => new Uint8ClampedArray(SIZE * SIZE * 4);
const pixel = (pixels: Uint8ClampedArray, x: number, y: number) => Array.from(pixels.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4));

describe('square brushes', () => {
  it('clamps size, centers odd sizes and consistently anchors even sizes', () => {
    expect([0, 1, 2.6, 16, 100, NaN].map(clampBrushSize)).toEqual([1, 1, 3, 16, 16, 1]);
    expect(brushBounds(hit(11, 11), 3)).toEqual({ x: 10, y: 10, width: 3, height: 3 });
    expect(brushBounds(hit(11, 11), 4)).toEqual({ x: 10, y: 10, width: 4, height: 4 });
  });

  it('paints a continuous translucent stroke as one history entry without accumulating alpha', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(9, 10), 'brush', '#FF330080', 20, 3);
    doc.paint(hit(14, 10), 'brush', '#FF330080', 20, 3);
    doc.paint(hit(9, 10), 'brush', '#FF330080', 20, 3);
    doc.endStroke();
    for (let y = 9; y <= 11; y++) {
      for (let x = 8; x <= 15; x++) expect(pixel(doc.pixels, x, y)).toEqual([255, 51, 0, 128]);
    }
    expect(doc.sample(11, 12)).toBeNull();
    const painted = doc.pixels.slice();
    doc.undo();
    expect(doc.pixels).toEqual(empty());
    expect(doc.getSnapshot().canUndo).toBe(false);
    doc.redo();
    expect(doc.pixels).toEqual(painted);
  });

  it.each(['classic', 'slim'] as const)('clips even oversized brushes to every %s arm face and layer', model => {
    for (const layer of ['base', 'outer'] as const) {
      for (const face of facesFor('rightArm', layer, model)) {
        const doc = new SkinDocument(empty());
        doc.paint(hit(face.x, face.y, face), 'brush', '#AABBCC', 20, 16);
        doc.paint(hit(face.x + face.width - 1, face.y + face.height - 1, face), 'brush', '#AABBCC', 20, 16);
        doc.endStroke();
        for (let y = 0; y < SIZE; y++) {
          for (let x = 0; x < SIZE; x++) {
            const inside = x >= face.x && x < face.x + face.width && y >= face.y && y < face.y + face.height;
            expect(doc.pixels[(y * SIZE + x) * 4 + 3]).toBe(inside ? 255 : 0);
          }
        }
      }
    }
  });

  it('does not connect separate surfaces or gaps, and keeps pencil single pixel', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'brush', '#FFFFFF', 20, 3);
    doc.paint(null, 'brush', '#FFFFFF', 20, 3);
    doc.paint(hit(15, 15), 'brush', '#FFFFFF', 20, 3);
    const body = facesFor('body', 'base', 'classic').find(face => face.name === 'front')!;
    doc.paint(hit(20, 20, body), 'brush', '#FFFFFF', 20, 3);
    doc.endStroke();
    expect(doc.sample(12, 12)).toBeNull();
    expect(doc.sample(18, 18)).toBeNull();
    doc.paint(hit(11, 11), 'pencil', '#FF0000', 20, 16);
    doc.endStroke();
    expect(doc.sample(11, 11)).toBe('#FF0000');
    expect(doc.sample(12, 11)).toBeNull();
  });
});

describe('eraser sizes', () => {
  it.each(['classic', 'slim'] as const)('previews and erases only the selected %s face, with one undo per stroke', model => {
    const original = new Uint8ClampedArray(SIZE * SIZE * 4).fill(128);
    for (const layer of ['base', 'outer'] as const) {
      for (const face of facesFor('rightArm', layer, model)) {
        for (const size of [1, 2, 4, 16]) {
          const doc = new SkinDocument(original);
          const target = hit(face.x, face.y, face);
          const expected = original.slice();
          const reach = size - Math.floor((size - 1) / 2);
          for (let y = face.y; y < face.y + Math.min(reach, face.height); y++) {
            for (let x = face.x; x < face.x + Math.min(reach, face.width); x++) expected.fill(0, (y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4);
          }
          doc.previewHover('3d', target, 'eraser', '#FFFFFF', 20, size);
          expect(doc.getDisplayPixels().every((value, index) => value === expected[index])).toBe(true);
          expect(doc.pixels.every((value, index) => value === original[index])).toBe(true);
          doc.paint(target, 'eraser', '#FFFFFF', 20, size);
          doc.endStroke();
          expect(doc.pixels.every((value, index) => value === expected[index])).toBe(true);
          doc.undo();
          expect(doc.pixels.every((value, index) => value === original[index])).toBe(true);
          expect(doc.getSnapshot().canUndo).toBe(false);
          doc.redo();
          expect(doc.pixels.every((value, index) => value === expected[index])).toBe(true);
        }
      }
    }
  });

  it('erases a continuous wide stroke without gaps or crossing into adjacent faces', () => {
    const original = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
    const doc = new SkinDocument(original);
    doc.paint(hit(8, 10), 'eraser', '#000000', 20, 3);
    doc.paint(hit(15, 10), 'eraser', '#000000', 20, 3);
    doc.endStroke();
    const expected = original.slice();
    for (let y = 9; y <= 11; y++) expected.fill(0, (y * SIZE + 8) * 4, (y * SIZE + 16) * 4);
    expect(doc.pixels.every((value, index) => value === expected[index])).toBe(true);
    doc.undo();
    expect(doc.pixels.every((value, index) => value === original[index])).toBe(true);
    expect(doc.getSnapshot().canUndo).toBe(false);
  });
});

describe('straight line previews', () => {
  it('replaces the preview when moving the endpoint without editing saved pixels or history', () => {
    const doc = new SkinDocument(empty());
    const snapshot = doc.getSnapshot();
    doc.paint(hit(9, 9), 'line', '#12345680', 20, 1);
    doc.paint(hit(14, 9), 'line', '#12345680', 20, 1);
    expect(pixel(doc.getDisplayPixels(), 12, 9)).toEqual([18, 52, 86, 128]);
    doc.paint(hit(9, 14), 'line', '#12345680', 20, 1);
    expect(pixel(doc.getDisplayPixels(), 12, 9)).toEqual([0, 0, 0, 0]);
    expect(pixel(doc.getDisplayPixels(), 9, 12)).toEqual([18, 52, 86, 128]);
    expect(doc.getSnapshot()).toBe(snapshot);
    expect(doc.pixels).toEqual(empty());
    doc.commitLine();
    expect(doc.sample(9, 12)).toBe('#12345680');
    expect(doc.sample(12, 9)).toBeNull();
    doc.undo();
    expect(doc.pixels).toEqual(empty());
    expect(doc.getSnapshot().canUndo).toBe(false);
    doc.redo();
    expect(doc.sample(9, 14)).toBe('#12345680');
  });

  it.each([[15, 12], [15, 15], [12, 15], [8, 15], [8, 12], [8, 8], [12, 8], [15, 8]])('draws a connected line to (%i, %i) with both endpoints', (x, y) => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(11, 11), 'line', '#ABCDEF');
    doc.paint(hit(x, y), 'line', '#ABCDEF');
    doc.commitLine();
    expect(doc.sample(11, 11)).toBe('#ABCDEF');
    expect(doc.sample(x, y)).toBe('#ABCDEF');
    expect(doc.pixels.filter((value, index) => index % 4 === 3 && value > 0)).toHaveLength(Math.max(Math.abs(x - 11), Math.abs(y - 11)) + 1);
  });

  it('supports wide transparent lines without affecting adjacent faces and can undo them', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'fill', '#ABCDEF');
    doc.endStroke();
    const original = doc.pixels.slice();
    doc.paint(hit(8, 8), 'line', '#11223300', 20, 4);
    doc.paint(hit(15, 8), 'line', '#11223300', 20, 4);
    expect(pixel(doc.getDisplayPixels(), 12, 9)).toEqual([0, 0, 0, 0]);
    expect(doc.pixels).toEqual(original);
    doc.commitLine();
    expect(doc.sample(12, 10)).toBeNull();
    expect(doc.sample(12, 11)).toBe('#ABCDEF');
    doc.undo();
    expect(doc.pixels).toEqual(original);
  });

  it('cancels invalid endpoints, allows returning to the original face, and preserves redo on cancellation', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(11, 11), 'pencil', '#FFFFFF');
    doc.endStroke();
    doc.undo();
    const side = facesFor('head', 'base', 'classic').find(face => face.name === 'left')!;
    for (const invalid of [null, hit(side.x, side.y, side)]) {
      doc.paint(hit(9, 9), 'line', '#FF0000');
      doc.paint(invalid, 'line', '#FF0000');
      expect(doc.getDisplayPixels()).toEqual(empty());
      doc.commitLine();
      expect(doc.pixels).toEqual(empty());
      expect(doc.getSnapshot().canRedo).toBe(true);
    }
    doc.paint(hit(9, 9), 'line', '#FF0000');
    doc.paint(null, 'line', '#FF0000');
    doc.paint(hit(14, 14), 'line', '#FF0000');
    expect(pixel(doc.getDisplayPixels(), 11, 11)).toEqual([255, 0, 0, 255]);
    doc.endStroke();
    expect(doc.getDisplayPixels()).toEqual(empty());
    expect(doc.getSnapshot().canRedo).toBe(true);
  });
});
