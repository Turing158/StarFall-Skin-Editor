import { Mesh, PlaneGeometry } from 'three';
import type { Material } from 'three';
import { dimensions, SIZE } from '../editor/skin';
import type { Face, Model } from '../editor/skin';

/** One outward-facing skin plane, with Minecraft atlas UVs and world placement. */
export function createSkinSurface<T extends Material>(face: Face, model: Model, material: T) {
  const { part, layer, name } = face;
  const [w, h, d] = dimensions(part, model);
  const extra = layer === 'outer' ? part === 'head' ? 1 : 0.5 : 0;
  const [width, height, depth] = [w + extra, h + extra, d + extra];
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
    part === 'head' ? 28 : part.endsWith('Leg') ? 6 : 18, 0,
  );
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
