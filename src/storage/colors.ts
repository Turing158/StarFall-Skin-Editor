import { normalizeColor, RECENT_COLOR_LIMIT } from '../editor/palette';
import type { RecentColorTool } from '../editor/skin';

export interface ColorLibrary { recent: Record<RecentColorTool, string[]> }
// Shared v1 colors have no tool information; keep them intact without mixing them into new histories.
export const COLOR_LIBRARY_KEY = 'sfse:color-library:v2';

function readColors(value: unknown) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.map(normalizeColor).filter((color): color is string => color !== null))].slice(0, RECENT_COLOR_LIMIT);
}

export function loadColorLibrary(): ColorLibrary {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(COLOR_LIBRARY_KEY) ?? 'null');
    if (data && typeof data === 'object' && 'version' in data && data.version === 2 && 'recent' in data) {
      const recent = data.recent;
      if (recent && typeof recent === 'object' && !Array.isArray(recent)) {
        const values = recent as Record<string, unknown>;
        return { recent: {
          pencil: readColors(values.pencil), brush: readColors(values.brush),
          line: readColors(values.line), fill: readColors(values.fill),
        } };
      }
    }
  } catch { /* Unavailable or damaged storage must not prevent editing. */ }
  return { recent: { pencil: [], brush: [], line: [], fill: [] } };
}

export function saveColorLibrary(library: ColorLibrary): boolean {
  try {
    localStorage.setItem(COLOR_LIBRARY_KEY, JSON.stringify({ version: 2, ...library }));
    return true;
  } catch { return false; }
}
