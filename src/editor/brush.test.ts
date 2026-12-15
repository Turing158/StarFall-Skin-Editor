import { describe, expect, it } from 'vitest';
import { SkinDocument } from './document';
import { brushBounds, brushOutline, clampBrushSize, visitStroke } from './brush';
import type { BrushType } from './brush';
import { facesFor, SIZE } from './skin';
import type { Face } from './skin';
import { mirroredFace, mirroredPixel } from './symmetry';

const front = facesFor('head', 'base', 'classic').find(face => face.name === 'front')!;
const hit = (x: number, y: number, face: Face = front) => ({ x, y, face });
const empty = () => new Uint8ClampedArray(SIZE * SIZE * 4);
const pixel = (pixels: Uint8ClampedArray, x: number, y: number) => Array.from(pixels.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4));

describe('brush types', () => {
  it('uses a circular footprint and keeps the center unchanged when clipped at a face edge', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(11, 11), 'brush', '#123456', 20, 5, undefined, { type: 'circle', noise: 20 });
    doc.endStroke();
    expect(doc.pixels.filter((value, i) => i % 4 === 3 && value > 0)).toHaveLength(21);
    expect(doc.sample(9, 9)).toBeNull();
    expect(doc.sample(11, 9)).toBe('#123456');
    expect(doc.sample(9, 11)).toBe('#123456');
    doc.undo();
    doc.paint(hit(8, 8), 'brush', '#123456', 20, 5, undefined, { type: 'circle', noise: 20 });
    doc.endStroke();
    expect(doc.sample(10, 10)).toBeNull();
    expect(doc.sample(10, 9)).toBe('#123456');
    expect(doc.sample(7, 8)).toBeNull();
    doc.undo();
    doc.paint(hit(11, 11), 'brush', '#123456', 20, 3, undefined, { type: 'circle', noise: 20 });
    doc.endStroke();
    expect(doc.sample(10, 10)).toBeNull();
    expect(doc.sample(11, 10)).toBe('#123456');
    expect(doc.pixels.filter((value, i) => i % 4 === 3 && value > 0)).toHaveLength(5);
  });

  it('keeps dither holes on the same pixels through overlapping stamps and an interpolated drag', () => {
    const doc = new SkinDocument(empty());
    const brush = { type: 'dither', noise: 20 } as const;
    for (const x of [9, 14, 9]) doc.paint(hit(x, 11), 'brush', '#ABCDEF80', 20, 5, undefined, brush);
    doc.endStroke();
    for (let y = 9; y <= 13; y++) for (let x = 8; x <= 15; x++) {
      expect(pixel(doc.pixels, x, y)).toEqual((x + y) % 2 === 0 ? [171, 205, 239, 128] : [0, 0, 0, 0]);
    }
    doc.undo();
    expect(doc.pixels).toEqual(empty());
    expect(doc.getSnapshot().canUndo).toBe(false);
  });

  it.each(['square', 'circle', 'noise', 'dither'] as const)('%s previews exactly its committed pixels in either view, preserving alpha and history', type => {
    for (const owner of ['2d', '3d'] as const) {
      const doc = new SkinDocument(empty());
      const snapshot = doc.getSnapshot();
      const brush = { type, noise: 45 };
      doc.previewHover(owner, hit(11, 11), 'brush', '#8090A080', 20, 5, undefined, brush);
      const preview = doc.getDisplayPixels().slice();
      expect(doc.getSnapshot()).toBe(snapshot);
      expect(doc.pixels).toEqual(empty());
      doc.paint(hit(11, 11), 'brush', '#8090A080', 20, 5, undefined, brush);
      doc.paint(hit(11, 11), 'brush', '#8090A080', 20, 5, undefined, brush);
      doc.endStroke();
      expect(doc.pixels).toEqual(preview);
      expect(doc.pixels.filter((_, index) => index % 4 === 3).every(alpha => alpha === 0 || alpha === 128)).toBe(true);
      if (type === 'noise') {
        const colors = new Set<string>();
        for (let y = 9; y <= 13; y++) for (let x = 9; x <= 13; x++) colors.add(pixel(doc.pixels, x, y).join(','));
        expect(colors.size).toBeGreaterThan(10);
      }
      doc.undo();
      expect(doc.pixels).toEqual(empty());
      expect(doc.getSnapshot().canUndo).toBe(false);
      doc.redo();
      expect(doc.pixels).toEqual(preview);
    }
  });

  it.each(['classic', 'slim'] as const)('%s clips and mirrors every brush in both arm layers without crossing faces', model => {
    for (const layer of ['base', 'outer'] as const) for (const type of ['square', 'circle', 'noise', 'dither'] as const) {
      const source = facesFor('rightArm', layer, model).find(face => face.name === 'front')!;
      const target = mirroredFace(source, model, 'full')!;
      const doc = new SkinDocument(empty());
      doc.replaceInitial(empty(), 'Test', model, 'full');
      const stamp = hit(source.x, source.y + 4, source);
      doc.paint(stamp, 'brush', '#8090A080', 20, 5, { enabled: true }, { type, noise: 60 });
      doc.endStroke();
      for (let y = source.y; y < source.y + source.height; y++) for (let x = source.x; x < source.x + source.width; x++) {
        const mirror = mirroredPixel(x, y, source, target);
        expect(pixel(doc.pixels, x, y)).toEqual(pixel(doc.pixels, mirror.x, mirror.y));
      }
      for (let i = 0; i < SIZE * SIZE; i++) {
        if (!doc.pixels[i * 4 + 3]) continue;
        const x = i % SIZE, y = Math.floor(i / SIZE);
        expect([source, target].some(face => x >= face.x && x < face.x + face.width && y >= face.y && y < face.y + face.height)).toBe(true);
      }
      doc.undo(); expect(doc.pixels).toEqual(empty());
    }
  });

  it('keeps noise stable across pointer sampling rates and responds to strength changes without modifying alpha', () => {
    const stroke = (xs: number[], noise: number) => {
      const doc = new SkinDocument(empty());
      for (const x of xs) doc.paint(hit(x, 11), 'brush', '#8090A080', 20, 3, undefined, { type: 'noise', noise });
      doc.endStroke(); return doc.pixels;
    };
    expect(stroke([9, 14], 40)).toEqual(stroke([9, 10, 11, 12, 13, 14, 9], 40));
    const subtle = stroke([9, 14], 10), strong = stroke([9, 14], 90);
    expect(subtle).not.toEqual(strong);
    expect(subtle.filter((_, i) => i % 4 === 3)).toEqual(strong.filter((_, i) => i % 4 === 3));
  });

  it('outlines the same covered pixels, including circular corners, dither holes and clipped edges', () => {
    for (const type of ['circle', 'dither'] as BrushType[]) {
      const target = hit(8, 8);
      const covered = new Set<string>();
      visitStroke(target, target, 5, (x, y) => covered.add(`${x},${y}`), type);
      for (const [x1, y1, x2, y2] of brushOutline(target, 5, type)) {
        const a = x1 === x2 ? `${x1 - 1},${y1}` : `${x1},${y1 - 1}`;
        const b = `${x1},${y1}`;
        expect(Number(covered.has(a)) + Number(covered.has(b))).toBe(1);
        expect(Math.abs(x1 - x2) + Math.abs(y1 - y2)).toBe(1);
      }
    }
  });

  it('keeps pencil, eraser and lines square regardless of the selected brush type', () => {
    const doc = new SkinDocument(empty());
    const brush = { type: 'dither', noise: 100 } as const;
    doc.paint(hit(11, 12), 'pencil', '#AABBCC', 20, 5, undefined, brush);
    doc.endStroke(); expect(doc.sample(11, 12)).toBe('#AABBCC');
    doc.paint(hit(11, 11), 'line', '#AABBCC', 20, 3, undefined, brush);
    doc.paint(hit(13, 11), 'line', '#AABBCC', 20, 3, undefined, brush);
    doc.commitLine(); expect(doc.sample(10, 11)).toBe('#AABBCC');
    doc.paint(hit(11, 11), 'eraser', '#000000', 20, 3, undefined, brush);
    doc.endStroke(); expect(doc.sample(10, 11)).toBeNull();
  });
});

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
