export const MIN_SHADING_OPACITY = 1;
export const MAX_SHADING_OPACITY = 99;
export const DEFAULT_SHADING_OPACITY = 20;

export function clampShadingOpacity(opacity: number) {
  return Number.isFinite(opacity)
    ? Math.max(MIN_SHADING_OPACITY, Math.min(MAX_SHADING_OPACITY, opacity))
    : DEFAULT_SHADING_OPACITY;
}
