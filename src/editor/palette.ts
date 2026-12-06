export const RECENT_COLOR_LIMIT = 12;

export function normalizeColor(value: unknown): string | null {
  if (typeof value !== 'string' || !/^#[\da-f]{6}([\da-f]{2})?$/i.test(value)) return null;
  const color = value.toUpperCase();
  return color.endsWith('FF') && color.length === 9 ? color.slice(0, 7) : color;
}

export function rememberColor(colors: string[], value: string): string[] {
  const color = normalizeColor(value);
  if (!color || colors[0] === color) return colors;
  return [color, ...colors.filter(entry => entry !== color)].slice(0, RECENT_COLOR_LIMIT);
}
