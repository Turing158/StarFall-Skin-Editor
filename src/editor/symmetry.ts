import { facesFor } from './skin';
import type { Face, Model, OuterLayerMode, Part, PixelHit } from './skin';

export interface SymmetryOptions {
  enabled: boolean;
  visibleParts?: Record<Part, boolean>;
}

export const MIRROR_PART: Record<Part, Part> = {
  head: 'head', body: 'body', rightArm: 'leftArm', leftArm: 'rightArm',
  rightLeg: 'leftLeg', leftLeg: 'rightLeg',
};

/** Reflect across the character's left/right axis, preserving layer and height. */
export function mirroredFace(face: Face, model: Model, outerLayerMode: OuterLayerMode) {
  if (face.layer === 'outer' && outerLayerMode === 'head-only' && face.part !== 'head') return null;
  const name = face.name === 'left' ? 'right' : face.name === 'right' ? 'left' : face.name;
  return facesFor(MIRROR_PART[face.part], face.layer, model).find(target => target.name === name)!;
}

export function mirroredPixel(x: number, y: number, source: Face, target: Face): PixelHit {
  // Side faces trade places and reverse their depth direction in the atlas too.
  return { x: target.x + source.width - 1 - (x - source.x), y: target.y + y - source.y, face: target };
}

export function symmetricVisitor(face: Face, model: Model, outerLayerMode: OuterLayerMode, options: SymmetryOptions | undefined, visit: (x: number, y: number) => void) {
  const target = options?.enabled ? mirroredFace(face, model, outerLayerMode) : null;
  return (x: number, y: number) => {
    visit(x, y);
    if (!target || options?.visibleParts?.[target.part] === false) return;
    const mirror = mirroredPixel(x, y, face, target);
    if (mirror.x !== x || mirror.y !== y) visit(mirror.x, mirror.y);
  };
}
