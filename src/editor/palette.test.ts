import { describe, expect, it } from 'vitest';
import { normalizeColor, RECENT_COLOR_LIMIT, rememberColor } from './palette';
import { allFaces } from './skin';
import type { RecentColorTool } from './skin';
import { SkinDocument } from './document';

const empty = () => new Uint8ClampedArray(64 * 64 * 4);

describe('color libraries', () => {
  it('normalizes opaque colors while retaining distinct alpha bytes', () => {
    expect(normalizeColor('#abcdefFF')).toBe('#ABCDEF');
    expect(normalizeColor('#abcdef01')).toBe('#ABCDEF01');
    for (const value of [null, 123, '#abc', '#GGGGGG', '#1234567', 'red']) expect(normalizeColor(value)).toBeNull();
    expect(rememberColor(['#ABCDEF', '#ABCDEF80'], '#abcdef80')).toEqual(['#ABCDEF80', '#ABCDEF']);
    expect(rememberColor(['#ABCDEF'], '#abcdefff')).toEqual(['#ABCDEF']);
  });
  it('promotes reused colors, bounds recents and leaves the source list untouched', () => {
    const colors = Array.from({ length: RECENT_COLOR_LIMIT }, (_, index) => `#${index.toString(16).padStart(6, '0').toUpperCase()}`);
    expect(rememberColor(colors, colors[3])).toEqual([colors[3], ...colors.filter((_, index) => index !== 3)]);
    expect(rememberColor(colors, '#FF0000')).toEqual(['#FF0000', ...colors.slice(0, -1)]);
    expect(colors).toHaveLength(RECENT_COLOR_LIMIT);
    expect(rememberColor(colors, colors[0])).toBe(colors);
  });
  it('records a color once per committed stroke, excluding previews, history and non-color tools', () => {
    const doc = new SkinDocument(empty());
    const face = allFaces('classic').find(face => face.part === 'head' && face.layer === 'base' && face.name === 'front')!;
    const hit = { x: 8, y: 8, face };
    const used: { color: string; tool: RecentColorTool }[] = [];
    const unsubscribe = doc.subscribeColorUse((color, tool) => used.push({ color, tool }));
    doc.previewHover('2d', hit, 'pencil', '#123456');
    doc.paint(hit, 'line', '#123456');
    doc.cancelLine();
    expect(used).toEqual([]);
    doc.paint(hit, 'pencil', '#12345680');
    doc.paint({ ...hit, x: 9 }, 'pencil', '#12345680');
    expect(used).toEqual([]);
    doc.endStroke();
    expect(used).toEqual([{ color: '#12345680', tool: 'pencil' }]);
    doc.undo(); doc.redo();
    doc.paint(hit, 'shadow', '#000000'); doc.endStroke();
    doc.paint(hit, 'eraser', '#000000'); doc.endStroke();
    doc.paint(hit, 'skin', '#D5A080'); doc.endStroke();
    doc.paint(hit, 'hair', '#5C3A2A'); doc.endStroke();
    expect(used).toEqual([{ color: '#12345680', tool: 'pencil' }]);
    doc.paint(hit, 'line', '#ABCDEF'); doc.commitLine();
    expect(used).toEqual([{ color: '#12345680', tool: 'pencil' }, { color: '#ABCDEF', tool: 'line' }]);
    doc.paint(hit, 'brush', '#FF0000'); doc.endStroke();
    doc.paint(hit, 'fill', '#0000FF'); doc.endStroke();
    expect(used.slice(2)).toEqual([{ color: '#FF0000', tool: 'brush' }, { color: '#0000FF', tool: 'fill' }]);
    unsubscribe();
    doc.paint(hit, 'fill', '#FFFFFF'); doc.endStroke();
    expect(used).toHaveLength(4);
  });
});
