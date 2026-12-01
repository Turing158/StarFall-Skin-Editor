import type { Rgba, ShadingTool } from './skin';

export const MIN_SHADING_OPACITY = 1;
export const MAX_SHADING_OPACITY = 99;
export const DEFAULT_SHADING_OPACITY = 20;

export function clampShadingOpacity(opacity: number) {
  return Number.isFinite(opacity)
    ? Math.max(MIN_SHADING_OPACITY, Math.min(MAX_SHADING_OPACITY, opacity))
    : DEFAULT_SHADING_OPACITY;
}

export function shadePixel(source: Uint8ClampedArray, index: number, tool: ShadingTool, opacity: number): Rgba | null {
  if (!source[index + 3]) return null;
  const strength = clampShadingOpacity(opacity) / 100;
  const target = tool === 'shadow' ? 0 : 255;
  return [
    Math.round(source[index] + (target - source[index]) * strength),
    Math.round(source[index + 1] + (target - source[index + 1]) * strength),
    Math.round(source[index + 2] + (target - source[index + 2]) * strength),
    source[index + 3],
  ];
}
