import { describe, expect, it } from 'vitest';
import { SkinDocument } from './document';
import { allFaces, createTemplate, facesFor, SIZE, uvToPixel } from './skin';
import type { Face, Model } from './skin';

const front = facesFor('head', 'base', 'classic').find(face => face.name === 'front')!;
const hit = (x: number, y: number, face: Face = front) => ({ x, y, face });
const empty = () => new Uint8ClampedArray(SIZE * SIZE * 4);

describe('shared skin editing', () => {
  it.each(['pencil', 'skin', 'hair'] as const)('%s fills gaps in a stroke and undoes the entire gesture together', tool => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), tool, '#FF0000');
    doc.paint(hit(15, 15), tool, '#FF0000');
    doc.endStroke();
    for (let i = 8; i <= 15; i++) expect(doc.sample(i, i)).toBe('#FF0000');
    doc.undo();
    expect(doc.pixels.every(channel => channel === 0)).toBe(true);
    doc.redo();
    expect(doc.sample(12, 12)).toBe('#FF0000');
  });
  it('never connects unrelated faces in texture space', () => {
    const doc = new SkinDocument(empty());
    const body = facesFor('body', 'base', 'classic').find(face => face.name === 'front')!;
    doc.paint(hit(12, 12), 'pencil', '#123456');
    doc.paint(hit(24, 24, body), 'pencil', '#123456');
    doc.endStroke();
    expect(doc.sample(18, 18)).toBeNull();
    expect(doc.sample(24, 24)).toBe('#123456');
  });
  it('breaks interpolation when the pointer leaves the surface', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'pencil', '#123456');
    doc.paint(null, 'pencil', '#123456');
    doc.paint(hit(15, 15), 'pencil', '#123456');
    doc.endStroke();
    expect(doc.sample(12, 12)).toBeNull();
  });
  it('flood fills only connected matching colors within the selected face', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(11, 8), 'pencil', '#000000');
    doc.paint(hit(11, 15), 'pencil', '#000000');
    doc.endStroke();
    doc.paint(hit(8, 8), 'fill', '#FFFFFF');
    doc.endStroke();
    expect(doc.sample(10, 15)).toBe('#FFFFFF');
    expect(doc.sample(11, 12)).toBe('#000000');
    expect(doc.sample(12, 12)).toBeNull();
    expect(doc.sample(7, 8)).toBeNull();
    expect(doc.sample(8, 16)).toBeNull();
  });
  it('erases transparency and restores it through undo', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'pencil', '#ABCDEF'); doc.endStroke();
    doc.paint(hit(8, 8), 'eraser', '#ABCDEF'); doc.endStroke();
    expect(doc.sample(8, 8)).toBeNull();
    expect(doc.pixels[(8 * 64 + 8) * 4 + 3]).toBe(0);
    doc.undo();
    expect(doc.sample(8, 8)).toBe('#ABCDEF');
  });
  it('sampling and no-op strokes do not create history entries', () => {
    const doc = new SkinDocument(createTemplate());
    const color = doc.sample(10, 10)!;
    doc.paint(hit(10, 10), 'pencil', color); doc.endStroke();
    doc.paint(hit(10, 10), 'picker', color); doc.endStroke();
    expect(doc.getSnapshot().canUndo).toBe(false);
  });
  it('clears redo after a new edit', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'pencil', '#FF0000'); doc.endStroke();
    doc.undo();
    doc.paint(hit(9, 9), 'pencil', '#0000FF'); doc.endStroke();
    expect(doc.getSnapshot().canRedo).toBe(false);
  });
  it('preserves previous artwork when importing or choosing another template', () => {
    const doc = new SkinDocument(createTemplate('mint'));
    const before = doc.pixels.slice();
    doc.replace(createTemplate('sunset'), '落日漫游');
    doc.undo();
    expect(doc.pixels).toEqual(before);
    expect(doc.getSnapshot().name).toBe('薄荷旅人');
    doc.redo();
    expect(doc.getSnapshot().name).toBe('落日漫游');
  });
  it('bounds undo history to fifty changes', () => {
    const doc = new SkinDocument(empty());
    for (let i = 0; i < 60; i++) {
      doc.paint(hit(8, 8), 'pencil', i % 2 ? '#FF0000' : '#0000FF'); doc.endStroke();
    }
    for (let i = 0; i < 50; i++) doc.undo();
    expect(doc.getSnapshot().canUndo).toBe(false);
    expect(doc.sample(8, 8)).toBe('#FF0000');
  });
  it('clears both history stacks when loading a different saved skin', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'pencil', '#FF0000'); doc.endStroke();
    doc.paint(hit(8, 8), 'pencil', '#0000FF'); doc.endStroke();
    doc.undo();
    expect(doc.getSnapshot().canUndo).toBe(true);
    expect(doc.getSnapshot().canRedo).toBe(true);
    const selected = createTemplate('sunset', 'slim');
    doc.replaceInitial(selected, '已保存的皮肤', 'slim');
    expect(doc.getSnapshot()).toMatchObject({ canUndo: false, canRedo: false, name: '已保存的皮肤', model: 'slim' });
    doc.undo(); doc.redo();
    expect(doc.pixels).toEqual(selected);
    doc.paint(hit(8, 8), 'pencil', '#123456'); doc.endStroke();
    doc.undo();
    expect(doc.pixels).toEqual(selected);
  });
  it('can undo model changes without destroying texture pixels', () => {
    const doc = new SkinDocument(createTemplate());
    const before = doc.pixels.slice();
    doc.setModel('slim');
    expect(doc.getSnapshot().model).toBe('slim');
    doc.undo();
    expect(doc.getSnapshot().model).toBe('classic');
    expect(doc.pixels).toEqual(before);
  });
  it('preserves the outer-layer mode across initial loads and undo history', () => {
    const doc = new SkinDocument(empty());
    doc.replaceInitial(createTemplate(), '仅头部双层', 'classic', 'head-only');
    expect(doc.getSnapshot()).toMatchObject({ outerLayerMode: 'head-only', canUndo: false });
    doc.replace(createTemplate('sunset'), '双层皮肤', 'classic', 'full');
    expect(doc.getSnapshot().outerLayerMode).toBe('full');
    doc.undo();
    expect(doc.getSnapshot()).toMatchObject({ name: '仅头部双层', outerLayerMode: 'head-only' });
    doc.redo();
    expect(doc.getSnapshot()).toMatchObject({ name: '双层皮肤', outerLayerMode: 'full' });
  });
});

describe('color alpha editing', () => {
  it.each(['pencil', 'skin', 'hair'] as const)('%s writes partial alpha without accumulating on overlapping strokes', tool => {
    const doc = new SkinDocument(createTemplate());
    const original = doc.pixels.slice();
    doc.paint(hit(8, 8), tool, '#E0804080');
    doc.paint(hit(15, 15), tool, '#E0804080');
    doc.paint(hit(8, 8), tool, '#E0804080');
    doc.endStroke();
    for (let i = 8; i <= 15; i++) expect(doc.sample(i, i)).toBe('#E0804080');
    doc.undo();
    expect(doc.pixels).toEqual(original);
    doc.redo();
    const painted = doc.pixels.slice();
    doc.paint(hit(12, 12), tool, '#E0804080');
    doc.endStroke();
    expect(doc.pixels).toEqual(painted);
    doc.undo();
    expect(doc.pixels).toEqual(original);
  });

  it('fill respects alpha boundaries and changes only the connected face region', () => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'fill', '#33669980'); doc.endStroke();
    doc.paint(hit(11, 8), 'pencil', '#336699FF');
    doc.paint(hit(11, 15), 'pencil', '#336699FF'); doc.endStroke();
    const original = doc.pixels.slice();
    doc.paint(hit(8, 8), 'fill', '#FF000040'); doc.endStroke();
    expect(doc.sample(10, 15)).toBe('#FF000040');
    expect(doc.sample(11, 12)).toBe('#336699');
    expect(doc.sample(12, 12)).toBe('#33669980');
    expect(doc.sample(7, 8)).toBeNull();
    expect(doc.sample(8, 16)).toBeNull();
    doc.undo();
    expect(doc.pixels).toEqual(original);
    doc.redo();
    expect(doc.sample(10, 15)).toBe('#FF000040');
  });

  it.each(['pencil', 'skin', 'hair', 'fill'] as const)('%s supports fully transparent color and restores alpha through undo', tool => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'fill', '#33669980'); doc.endStroke();
    const original = doc.pixels.slice();
    doc.paint(hit(8, 8), tool, '#FF000000'); doc.endStroke();
    const index = (8 * SIZE + 8) * 4;
    expect(Array.from(doc.pixels.slice(index, index + 4))).toEqual([0, 0, 0, 0]);
    doc.undo();
    expect(doc.pixels).toEqual(original);
  });

  it('picks the exact alpha byte, including fully transparent pixels, without editing', () => {
    const pixels = empty();
    pixels.set([18, 52, 86, 127], (8 * SIZE + 8) * 4);
    const doc = new SkinDocument(pixels);
    expect(doc.paint(hit(8, 8), 'picker', '#FFFFFF')).toBe('#1234567F');
    expect(doc.paint(hit(9, 9), 'picker', '#FFFFFF')).toBe('#00000000');
    expect(doc.pixels).toEqual(pixels);
    expect(doc.getSnapshot().canUndo).toBe(false);
  });
});

describe('shadow and highlight strokes', () => {
  it.each([
    ['shadow', [80, 120, 160]],
    ['highlight', [131, 171, 211]],
  ] as const)('%s blends the original color and preserves partial transparency', (tool, expected) => {
    const pixels = empty();
    const index = (8 * SIZE + 8) * 4;
    pixels.set([100, 150, 200, 127], index);
    const doc = new SkinDocument(pixels);
    doc.paint(hit(8, 8), tool, '#FF0000', 20);
    doc.endStroke();
    expect(Array.from(doc.pixels.slice(index, index + 4))).toEqual([...expected, 127]);
    doc.undo();
    expect(doc.pixels).toEqual(pixels);
    doc.redo();
    expect(Array.from(doc.pixels.slice(index, index + 4))).toEqual([...expected, 127]);
  });

  it.each(['shadow', 'highlight'] as const)('%s leaves transparent areas untouched without adding history', tool => {
    const pixels = empty();
    pixels.set([100, 150, 200, 0], (8 * SIZE + 8) * 4);
    const doc = new SkinDocument(pixels);
    doc.paint(hit(8, 8), tool, '#FF0000', 99);
    doc.paint(hit(15, 15), tool, '#FF0000', 99);
    doc.endStroke();
    expect(doc.pixels).toEqual(pixels);
    expect(doc.getSnapshot().canUndo).toBe(false);
  });

  it.each(['shadow', 'highlight'] as const)('%s applies once per pixel per stroke and accumulates on the next stroke', tool => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'fill', '#6496C8');
    doc.endStroke();
    const original = doc.pixels.slice();
    doc.paint(hit(8, 8), tool, '#FF0000', 20);
    const first = doc.sample(8, 8);
    doc.paint(hit(15, 15), tool, '#FF0000', 20);
    doc.paint(null, tool, '#FF0000', 20);
    doc.paint(hit(8, 8), tool, '#FF0000', 20);
    doc.paint(hit(15, 15), tool, '#FF0000', 20);
    doc.endStroke();
    for (let i = 8; i <= 15; i++) expect(doc.sample(i, i)).toBe(first);
    expect(doc.sample(8, 9)).toBe('#6496C8');
    const stroke = doc.pixels.slice();
    doc.undo();
    expect(doc.pixels).toEqual(original);
    doc.redo();
    expect(doc.pixels).toEqual(stroke);
    doc.paint(hit(8, 8), tool, '#FF0000', 20);
    doc.endStroke();
    expect(doc.sample(8, 8)).not.toBe(first);
    doc.undo();
    expect(doc.pixels).toEqual(stroke);
  });

  it.each([
    ['shadow', 100, '#010101'],
    ['highlight', 500, '#FDFDFD'],
    ['shadow', 0, '#636363'],
    ['highlight', -10, '#666666'],
    ['shadow', Number.NaN, '#505050'],
  ] as const)('bounds %s opacity %s below full coverage', (tool, opacity, expected) => {
    const doc = new SkinDocument(empty());
    doc.paint(hit(8, 8), 'pencil', '#646464');
    doc.endStroke();
    doc.paint(hit(8, 8), tool, '#FF0000', opacity);
    doc.endStroke();
    expect(doc.sample(8, 8)).toBe(expected);
  });

  it('does not shade across unrelated UV faces or outside the current layer', () => {
    const doc = new SkinDocument(createTemplate());
    const body = facesFor('body', 'base', 'classic').find(face => face.name === 'front')!;
    const before = doc.pixels.slice();
    doc.paint(hit(12, 12), 'shadow', '#FF0000', 50);
    doc.paint(hit(24, 24, body), 'shadow', '#FF0000', 50);
    doc.endStroke();
    const allowed = new Set([(12 * SIZE + 12) * 4, (24 * SIZE + 24) * 4]);
    for (let i = 0; i < doc.pixels.length; i += 4) {
      if (!allowed.has(i)) expect(doc.pixels.slice(i, i + 4)).toEqual(before.slice(i, i + 4));
    }
  });
});

describe('Minecraft UV atlas', () => {
  for (const model of ['classic', 'slim'] as Model[]) {
    it(`${model}: all seventy-two faces fit the atlas without overlap`, () => {
      const occupied = new Set<string>();
      const faces = allFaces(model);
      expect(faces).toHaveLength(72);
      for (const face of faces) {
        expect(face.x).toBeGreaterThanOrEqual(0);
        expect(face.y).toBeGreaterThanOrEqual(0);
        expect(face.x + face.width).toBeLessThanOrEqual(64);
        expect(face.y + face.height).toBeLessThanOrEqual(64);
        for (let y = face.y; y < face.y + face.height; y++) {
          for (let x = face.x; x < face.x + face.width; x++) {
            const key = `${x}:${y}`;
            expect(occupied.has(key)).toBe(false);
            occupied.add(key);
          }
        }
      }
    });
    it(`${model}: UV centers round-trip and boundary hits stay inside their face`, () => {
      for (const face of allFaces(model)) {
        for (let y = face.y; y < face.y + face.height; y++) {
          for (let x = face.x; x < face.x + face.width; x++) {
            const result = uvToPixel((x + 0.5) / 64, 1 - (y + 0.5) / 64, face);
            expect([result.x, result.y]).toEqual([x, y]);
          }
        }
        const corner = uvToPixel((face.x + face.width) / 64, 1 - (face.y + face.height) / 64, face);
        expect([corner.x, corner.y]).toEqual([face.x + face.width - 1, face.y + face.height - 1]);
      }
    });
  }
  it('leaves outer layers transparent in generated starting skins', () => {
    const doc = new SkinDocument(createTemplate());
    for (const face of allFaces('classic').filter(face => face.layer === 'outer')) {
      expect(doc.sample(face.x, face.y)).toBeNull();
    }
  });
  it('limits the single-layer mode to base surfaces plus the head outer layer', () => {
    const faces = allFaces('classic', 'head-only');
    expect(faces).toHaveLength(42);
    expect(faces.filter(face => face.layer === 'base')).toHaveLength(36);
    expect(faces.filter(face => face.layer === 'outer')).toHaveLength(6);
    expect(faces.filter(face => face.layer === 'outer').every(face => face.part === 'head')).toBe(true);
  });
});
