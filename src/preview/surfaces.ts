import { Mesh, PlaneGeometry } from 'three';
import type { Material } from 'three';
import { dimensions, SIZE } from '../editor/skin';
import type { Face, Model } from '../editor/skin';

/** One outward-facing skin plane, with Minecraft atlas UVs and world placement. */
export function createSkinSurface<T extends Material>(face: Face, model: Model, material: T) {
  const { part, layer, name } = face;
  const [w, h, d] = dimensions(part, model);
  const outer = layer === 'outer';
  const headExtra = outer && part === 'head' ? 1 : 0;
  const bodyExtra = outer && part === 'body' ? 0.5 : 0;
  const armHeightExtra = outer && part.endsWith('Arm') ? 0.5 : 0;
  const armDepthExtra = outer && part.endsWith('Arm') ? 0.5 : 0;
  const legWidthExtra = outer && part.endsWith('Leg') ? 0.25 : 0;
  const legDepthExtra = outer && part.endsWith('Leg') ? 0.5 : 0;
  const width = w + headExtra + bodyExtra + legWidthExtra;
  const height = h + headExtra + bodyExtra + armHeightExtra;
  const depth = d + headExtra + bodyExtra + armDepthExtra + legDepthExtra;
  // Keep the outer cuboids outside shared joints instead of letting them
  // interpenetrate at the torso, shoulders and inner legs.
  const outerOffsetX = outer && part.endsWith('Arm') ? Math.sign(part === 'rightArm' ? -1 : 1) * 0.25
    : outer && part.endsWith('Leg') ? Math.sign(part === 'rightLeg' ? -1 : 1) * 0.125 : 0;
  const outerOffsetY = outer && part.endsWith('Leg') ? -0.25 : 0;
  const horizontal = name === 'left' || name === 'right' ? depth : width;
  const vertical = name === 'top' || name === 'bottom' ? depth : height;
  const geometry = new PlaneGeometry(horizontal, vertical);
  const uv = geometry.getAttribute('uv');
  for (let i = 0; i < uv.count; i++) {
    const localV = name === 'bottom' ? 1 - uv.getY(i) : uv.getY(i);
    uv.setXY(i, (face.x + uv.getX(i) * face.width) / SIZE, 1 - (face.y + (1 - localV) * face.height) / SIZE);
  }
  const mesh = new Mesh(geometry, material);
  mesh.position.set(
    part === 'rightArm' ? -(4 + w / 2) : part === 'leftArm' ? 4 + w / 2 : part === 'rightLeg' ? -2 : part === 'leftLeg' ? 2 : 0,
    (part === 'head' ? 28 : part.endsWith('Leg') ? 6 : 18) + outerOffsetY, 0,
  );
  mesh.position.x += outerOffsetX;
  switch (name) {
    case 'front': mesh.position.z += depth / 2; break;
    case 'back': mesh.position.z -= depth / 2; mesh.rotation.y = Math.PI; break;
    case 'left': mesh.position.x += width / 2; mesh.rotation.y = Math.PI / 2; break;
    case 'right': mesh.position.x -= width / 2; mesh.rotation.y = -Math.PI / 2; break;
    case 'top': mesh.position.y += height / 2; mesh.rotation.x = -Math.PI / 2; break;
    case 'bottom': mesh.position.y -= height / 2; mesh.rotation.x = Math.PI / 2; break;
  }
  mesh.userData.face = face;
  return mesh;
}
