import { afterEach, expect, it, vi } from 'vitest';
import { COLOR_LIBRARY_KEY, loadColorLibrary, saveColorLibrary } from './colors';
import { RECENT_COLOR_LIMIT } from '../editor/palette';

const empty = () => ({ recent: { pencil: [], brush: [], line: [], fill: [] } });
afterEach(() => vi.unstubAllGlobals());

it('round-trips separate tool histories with exact alpha', () => {
  const items = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => items.set(key, value) });
  const library = { recent: { pencil: ['#1234567F', '#00000000'], brush: ['#ABCDEF'], line: ['#ABCDEF80'], fill: ['#123456'] } };
  expect(saveColorLibrary(library)).toBe(true);
  expect(loadColorLibrary()).toEqual(library);
  expect(JSON.parse(items.get(COLOR_LIBRARY_KEY)!)).toEqual({ version: 2, ...library });
});

it('sanitizes each history separately and ignores unsupported tools', () => {
  const colors = Array.from({ length: 50 }, (_, index) => `#${index.toString(16).padStart(6, '0')}`);
  vi.stubGlobal('localStorage', { getItem: () => JSON.stringify({ version: 2, recent: {
    pencil: ['#abcdefff', '#ABCDEF', false, '#bad', ...colors], brush: [...colors, {}], line: false,
    fill: ['#1234567f', '#1234567F'], skin: ['#D5A080'], hair: ['#5C3A2A'],
  } }) });
  const library = loadColorLibrary();
  expect(library.recent.pencil).toHaveLength(RECENT_COLOR_LIMIT);
  expect(library.recent.pencil.slice(0, 2)).toEqual(['#ABCDEF', '#000000']);
  expect(library.recent.brush).toHaveLength(RECENT_COLOR_LIMIT);
  expect(library.recent.line).toEqual([]);
  expect(library.recent.fill).toEqual(['#1234567F']);
  expect(Object.keys(library.recent).sort()).toEqual(['brush', 'fill', 'line', 'pencil']);
});

it('leaves old shared colors intact without attributing them to any tool', () => {
  const oldKey = 'sfse:color-library:v1';
  const oldValue = JSON.stringify({ version: 1, recent: ['#D5A080'], custom: ['#ABCDEF'] });
  const items = new Map([[oldKey, oldValue]]);
  vi.stubGlobal('localStorage', { getItem: (key: string) => items.get(key) ?? null, setItem: (key: string, value: string) => items.set(key, value) });
  expect(loadColorLibrary()).toEqual(empty());
  saveColorLibrary(empty());
  expect(items.get(oldKey)).toBe(oldValue);
});

it.each(['{broken', 'null', '[]', '{"version":1,"recent":["#123456"]}', '{"version":2,"recent":[]}', '{"version":2,"recent":null}'])('recovers safely from invalid storage: %s', value => {
  vi.stubGlobal('localStorage', { getItem: () => value });
  expect(loadColorLibrary()).toEqual(empty());
});

it('keeps storage failures out of the drawing path and reports unsuccessful saves', () => {
  vi.stubGlobal('localStorage', { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('quota'); } });
  expect(loadColorLibrary()).toEqual(empty());
  expect(saveColorLibrary(empty())).toBe(false);
});
