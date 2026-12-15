import { describe, expect, it } from 'vitest';
import { SkinDocument } from './document';
import { facesFor, SIZE } from './skin';
import type { FaceName, Layer, Model, Part } from './skin';
import { MIRROR_PART, mirroredFace, mirroredPixel } from './symmetry';

const empty = () => new Uint8ClampedArray(SIZE * SIZE * 4);
const symmetry = { enabled: true };
const face = (part: Part = 'head', layer: Layer = 'base', model: Model = 'classic', name: FaceName = 'front') => facesFor(part, layer, model).find(item => item.name === name)!;
const hit = (part: Part = 'head', layer: Layer = 'base', model: Model = 'classic', dx = 0, dy = 0) => {
  const surface = face(part, layer, model);
  return { face: surface, x: surface.x + dx, y: surface.y + dy };
};
const read = (pixels: Uint8ClampedArray, x: number, y: number) => Array.from(pixels.slice((y * SIZE + x) * 4, (y * SIZE + x) * 4 + 4));

describe('symmetric drawing', () => {
  it.each(['pencil', 'skin', 'hair', 'brush', 'eraser'] as const)('%s mirrors a complete stroke and restores both sides in one undo', tool => {
    const original = new Uint8ClampedArray(SIZE * SIZE * 4).fill(255);
    const doc = new SkinDocument(original);
    doc.paint(hit('rightArm'), tool, '#12345680', 20, 2, symmetry);
    doc.paint(hit('rightArm', 'base', 'classic', 0, 7), tool, '#12345680', 20, 2, symmetry);
    doc.endStroke();
    const rgba = tool === 'eraser' ? [0, 0, 0, 0] : [18, 52, 86, 128];
    expect(read(doc.pixels, 44, 20)).toEqual(rgba);
    expect(read(doc.pixels, 39, 52)).toEqual(rgba);
    expect(read(doc.pixels, 44, 27)).toEqual(rgba);
    expect(read(doc.pixels, 39, 59)).toEqual(rgba);
    const painted = doc.pixels.slice();
    doc.undo();
    expect(doc.pixels).toEqual(original);
    expect(doc.getSnapshot().canUndo).toBe(false);
    doc.redo();
    expect(doc.pixels).toEqual(painted);
  });

  it.each(['classic', 'slim'] as const)('%s mirrors the clipped even brush footprint in both layers', model => {
    for (const layer of ['base', 'outer'] as const) {
      const doc = new SkinDocument(empty());
      doc.replaceInitial(empty(), 'Test', model, 'full');
      const start = hit('rightArm', layer, model, 0, 4);
      const target = face('leftArm', layer, model);
      doc.previewHover('2d', start, 'brush', '#ABCDEF80', 20, 2, symmetry);
      const preview = doc.getDisplayPixels();
      expect(doc.getSnapshot().canUndo).toBe(false);
      expect(doc.pixels).toEqual(empty());
      doc.paint(start, 'brush', '#ABCDEF80', 20, 2, symmetry);
      doc.endStroke();
      expect(doc.pixels).toEqual(preview);
      for (let y = 0; y < SIZE; y++) {
        for (let x = 0; x < SIZE; x++) {
          const source = x >= start.x && x < start.x + 2 && y >= start.y && y < start.y + 2;
          const mirror = x >= target.x + target.width - 2 && x < target.x + target.width && y >= target.y + 4 && y < target.y + 6;
          expect(doc.pixels[(y * SIZE + x) * 4 + 3]).toBe(source || mirror ? 128 : 0);
        }
      }
    }
  });

  it.each(['shadow', 'highlight'] as const)('%s uses each side’s original RGBA, even when the stroke crosses the axis', tool => {
    const original = empty();
    original.set([120, 80, 40, 128], (8 * SIZE + 11) * 4);
    original.set([200, 100, 60, 64], (8 * SIZE + 12) * 4);
    const doc = new SkinDocument(original);
    const start = hit('head', 'base', 'classic', 3);
    doc.previewHover('3d', start, tool, '#000000', 50, 1, symmetry);
    const preview = doc.getDisplayPixels();
    doc.paint(start, tool, '#000000', 50, 1, symmetry);
    doc.paint(hit('head', 'base', 'classic', 4), tool, '#000000', 50, 1, symmetry);
    doc.paint(start, tool, '#000000', 50, 1, symmetry);
    doc.endStroke();
    expect(doc.pixels).toEqual(preview);
    expect(read(doc.pixels, 11, 8)).toEqual(tool === 'shadow' ? [60, 40, 20, 128] : [188, 168, 148, 128]);
    expect(read(doc.pixels, 12, 8)).toEqual(tool === 'shadow' ? [100, 50, 30, 64] : [228, 178, 158, 64]);
    expect(read(doc.pixels, 10, 8)).toEqual([0, 0, 0, 0]);
  });

  it('mirrors the source fill region without letting writes change its connectivity', () => {
    const original = empty();
    for (let y = 8; y < 16; y++) original.set([255, 255, 255, 255], (y * SIZE + 10) * 4);
    // This destination color must not block the mirrored source region.
    original.set([255, 255, 255, 255], (8 * SIZE + 14) * 4);
    const doc = new SkinDocument(original);
    doc.paint(hit(), 'fill', '#12345680', 20, 1, symmetry);
    doc.endStroke();
    for (let y = 8; y < 16; y++) {
      for (const x of [8, 9, 14, 15]) expect(read(doc.pixels, x, y)).toEqual([18, 52, 86, 128]);
      expect(read(doc.pixels, 10, y)).toEqual([255, 255, 255, 255]);
      for (const x of [7, 11, 12, 13, 16]) expect(read(doc.pixels, x, y)).toEqual([0, 0, 0, 0]);
    }
    doc.undo();
    expect(doc.pixels).toEqual(original);
    expect(doc.getSnapshot().canUndo).toBe(false);
  });

  it('still mirrors a fill whose source already has the chosen color', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit('leftLeg'), 'pencil', '#ABCDEF');
    doc.endStroke();
    doc.paint(hit('rightLeg'), 'fill', '#00000000', 20, 1, symmetry);
    doc.endStroke();
    expect(doc.pixels).toEqual(empty());
  });

  it('keeps line preview separate, commits once, and cancels both sides', () => {
    const doc = new SkinDocument(empty());
    const start = hit('leftLeg');
    const end = hit('leftLeg', 'base', 'classic', 2, 8);
    const snapshot = doc.getSnapshot();
    doc.paint(start, 'line', '#10203080', 20, 2, symmetry);
    doc.paint(end, 'line', '#10203080', 20, 2, symmetry);
    const preview = doc.getDisplayPixels();
    expect(read(preview, 7, 20)).toEqual([16, 32, 48, 128]);
    expect(doc.pixels).toEqual(empty());
    expect(doc.getSnapshot()).toBe(snapshot);
    doc.cancelLine();
    expect(doc.getDisplayPixels()).toEqual(empty());
    doc.paint(start, 'line', '#10203080', 20, 2, symmetry);
    doc.paint(end, 'line', '#10203080', 20, 2, symmetry);
    doc.commitLine();
    expect(doc.pixels).toEqual(preview);
    doc.undo();
    expect(doc.pixels).toEqual(empty());
    expect(doc.getSnapshot().canUndo).toBe(false);
  });

  it('respects hidden counterparts, keeps picking local, and can disable symmetry', () => {
    const doc = new SkinDocument(empty());
    const visibleParts = { head: true, body: true, rightArm: true, leftArm: false, rightLeg: true, leftLeg: true };
    doc.previewHover('2d', hit('rightArm'), 'pencil', '#ABCDEF', 20, 1, { enabled: true, visibleParts });
    expect(read(doc.getDisplayPixels(), 39, 52)).toEqual([0, 0, 0, 0]);
    doc.paint(hit('rightArm'), 'pencil', '#ABCDEF', 20, 1, { enabled: true, visibleParts });
    doc.endStroke();
    expect(doc.sample(39, 52)).toBeNull();
    const snapshot = doc.getSnapshot();
    expect(doc.paint(hit('rightArm'), 'picker', '#000000', 20, 1, symmetry)).toBe('#ABCDEF');
    expect(doc.getSnapshot()).toBe(snapshot);
    doc.paint(hit(), 'pencil', '#123456', 20, 1, { enabled: false });
    doc.endStroke();
    expect(doc.sample(15, 8)).toBeNull();
  });
});

describe('whole part mirroring', () => {
  const patterned = () => Uint8ClampedArray.from({ length: SIZE * SIZE * 4 }, (_, i) => (i * 17 + Math.floor(i / 256)) % 256);

  it.each(['classic', 'slim'] as const)('%s copies every face and alpha byte, preserving the source and all unrelated pixels', model => {
    for (const part of ['rightArm', 'leftArm', 'rightLeg', 'leftLeg'] as const) {
      const original = patterned();
      const doc = new SkinDocument(original);
      doc.replaceInitial(original, 'Test', model, 'full');
      expect(doc.mirrorPart(part, 'both')).toBe(true);
      const expected = original.slice();
      for (const layer of ['base', 'outer'] as const) {
        for (const source of facesFor(part, layer, model)) {
          const target = mirroredFace(source, model, 'full')!;
          expect(target.part).toBe(MIRROR_PART[part]);
          for (let y = source.y; y < source.y + source.height; y++) {
            for (let x = source.x; x < source.x + source.width; x++) {
              const point = mirroredPixel(x, y, source, target);
              expected.set(read(original, x, y), (point.y * SIZE + point.x) * 4);
            }
          }
        }
      }
      expect(doc.pixels).toEqual(expected);
      expect(doc.mirrorPart(part, 'both')).toBe(false);
      doc.undo();
      expect(doc.pixels).toEqual(original);
      expect(doc.getSnapshot().canUndo).toBe(false);
      doc.redo();
      expect(doc.pixels).toEqual(expected);
    }
  });

  it.each(['head', 'body'] as const)('flips %s using a frozen source and flipping twice restores it', part => {
    const original = patterned();
    const doc = new SkinDocument(original);
    doc.mirrorPart(part, 'base');
    const front = face(part);
    expect(read(doc.pixels, front.x, front.y)).toEqual(read(original, front.x + 7, front.y));
    const left = face(part, 'base', 'classic', 'left');
    const right = face(part, 'base', 'classic', 'right');
    expect(read(doc.pixels, left.x, left.y)).toEqual(read(original, right.x + right.width - 1, right.y));
    for (const outer of facesFor(part, 'outer', 'classic')) expect(read(doc.pixels, outer.x, outer.y)).toEqual(read(original, outer.x, outer.y));
    doc.mirrorPart(part, 'base');
    expect(doc.pixels).toEqual(original);
  });

  it('skips nonexistent outer layers without creating history and still mirrors the hat', () => {
    const original = patterned();
    const doc = new SkinDocument(original);
    doc.replaceInitial(original, 'Test', 'slim', 'head-only');
    expect(doc.mirrorPart('rightArm', 'outer')).toBe(false);
    expect(doc.getSnapshot().canUndo).toBe(false);
    doc.mirrorPart('rightArm', 'both');
    for (const outer of facesFor('leftArm', 'outer', 'slim')) expect(read(doc.pixels, outer.x, outer.y)).toEqual(read(original, outer.x, outer.y));
    doc.undo();
    doc.mirrorPart('head', 'outer');
    expect(read(doc.pixels, 40, 8)).toEqual(read(original, 47, 8));
    doc.undo();
    expect(doc.pixels).toEqual(original);
  });
});

describe('edit locks', () => {
  it('preserves each destination alpha in previews, lines and mirrored copies', () => {
    const pixels = empty();
    pixels.set([1, 2, 3, 128], (20 * SIZE + 44) * 4);
    pixels.set([4, 5, 6, 64], (52 * SIZE + 39) * 4);
    pixels.set([7, 8, 9, 255], (52 * SIZE + 38) * 4);
    const doc = new SkinDocument(pixels);
    doc.toggleLock('transparency');
    const start = hit('rightArm');
    doc.paint(start, 'eraser', '#000000');
    doc.endStroke();
    doc.paint(hit('rightArm', 'outer'), 'fill', '#AABBCC');
    doc.endStroke();
    expect(doc.getSnapshot().canUndo).toBe(false);
    doc.paint(start, 'line', '#AABBCC20', 20, 1, symmetry);
    doc.paint(hit('rightArm', 'base', 'classic', 1), 'line', '#AABBCC20', 20, 1, symmetry);
    const preview = doc.getDisplayPixels();
    expect(read(preview, 44, 20)).toEqual([170, 187, 204, 128]);
    expect(read(preview, 45, 20)).toEqual([0, 0, 0, 0]);
    expect(read(preview, 39, 52)).toEqual([170, 187, 204, 64]);
    doc.commitLine();
    expect(doc.pixels).toEqual(preview);
    doc.undo();
    expect(doc.pixels).toEqual(pixels);
    doc.mirrorPart('rightArm', 'both');
    expect(read(doc.pixels, 39, 52)).toEqual([1, 2, 3, 64]);
    expect(read(doc.pixels, 38, 52)).toEqual([7, 8, 9, 255]);
  });

  it('protects both layers from direct and mirrored edits while allowing sampling', () => {
    const doc = new SkinDocument(empty().fill(255));
    doc.toggleLock('leftArm');
    for (const layer of ['base', 'outer'] as const) {
      const target = hit('leftArm', layer);
      expect(doc.paint(target, 'picker', '#000000')).toBe('#FFFFFF');
      doc.paint(target, 'fill', '#000000', 20, 1, symmetry);
      doc.endStroke();
      expect(doc.getSnapshot().canUndo).toBe(false);
      const source = hit('rightArm', layer);
      doc.previewHover('3d', source, 'brush', '#112233', 20, 3, symmetry);
      const preview = doc.getDisplayPixels();
      doc.paint(source, 'brush', '#112233', 20, 3, symmetry);
      doc.endStroke();
      expect(doc.pixels).toEqual(preview);
      expect(doc.sample(source.x, source.y)).toBe('#112233');
      expect(doc.sample(target.x + 3, target.y)).toBe('#FFFFFF');
      expect(doc.mirrorPart('rightArm', 'both')).toBe(false);
      doc.undo();
    }
  });
});
