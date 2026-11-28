import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { allFaces, uvToPixel } from '../editor/skin';
import type { FaceName, Model, Part } from '../editor/skin';
import { createSkinSurface } from './surfaces';

// Minecraft atlas origins and model-space axes, independent of generated geometry.
const atlas: Record<Part, [number, number, number, number]> = {
  head: [0, 0, 32, 0], body: [16, 16, 16, 32], rightArm: [40, 16, 40, 32],
  leftArm: [32, 48, 48, 48], rightLeg: [0, 16, 0, 32], leftLeg: [16, 48, 0, 48],
};
const axes: Record<FaceName, { normal: number[]; right: number[]; down: number[] }> = {
  front: { normal: [0, 0, 1], right: [1, 0, 0], down: [0, -1, 0] },
  back: { normal: [0, 0, -1], right: [-1, 0, 0], down: [0, -1, 0] },
  left: { normal: [1, 0, 0], right: [0, 0, -1], down: [0, -1, 0] },
  right: { normal: [-1, 0, 0], right: [0, 0, 1], down: [0, -1, 0] },
  top: { normal: [0, 1, 0], right: [1, 0, 0], down: [0, 0, 1] },
  bottom: { normal: [0, -1, 0], right: [1, 0, 0], down: [0, 0, 1] },
};

describe('model-space ray picking against the Minecraft atlas', () => {
  for (const model of ['classic', 'slim'] as Model[]) {
    it(`${model}: every part, layer and face has correctly oriented edge pixels`, () => {
      const material = new MeshBasicMaterial();
      for (const face of allFaces(model)) {
        const head = face.part === 'head';
        const arm = face.part.endsWith('Arm');
        const leg = face.part.endsWith('Leg');
        const w = head || face.part === 'body' ? 8 : arm && model === 'slim' ? 3 : 4;
        const h = head ? 8 : 12;
        const d = head ? 8 : 4;
        const origin = atlas[face.part];
        const [u, v] = face.layer === 'base' ? origin : origin.slice(2);
        const rectangles = {
          front: [u + d, v + d, w, h], back: [u + 2 * d + w, v + d, w, h],
          right: [u, v + d, d, h], left: [u + d + w, v + d, d, h],
          top: [u + d, v, w, d], bottom: [u + d + w, v, w, d],
        };
        const [x, y, width, height] = rectangles[face.name];
        expect([face.x, face.y, face.width, face.height], face.key).toEqual([x, y, width, height]);
        const mesh = createSkinSurface(face, model, material);
        mesh.updateMatrixWorld(true);
        const { normal, right, down } = axes[face.name];
        const n = new Vector3().fromArray(normal);
        const r = new Vector3().fromArray(right);
        const b = new Vector3().fromArray(down);
        const extra = face.layer === 'outer' ? head ? 1 : 0.5 : 0;
        const extent = new Vector3(w + extra, h + extra, d + extra);
        const radius = (direction: Vector3) => Math.abs(direction.dot(extent)) / 2;
        const centerX = face.part === 'rightArm' ? -4 - w / 2 : face.part === 'leftArm' ? 4 + w / 2 : face.part === 'rightLeg' ? -2 : face.part === 'leftLeg' ? 2 : 0;
        const center = new Vector3(centerX, head ? 28 : leg ? 6 : 18, 0).addScaledVector(n, radius(n));
        for (const [px, py] of [[0.02, 0.02], [width - 0.02, 0.02], [0.02, height - 0.02], [width - 0.02, height - 0.02], [1.5, 1.5]]) {
          const point = center.clone().addScaledVector(r, (px / width - 0.5) * 2 * radius(r)).addScaledVector(b, (py / height - 0.5) * 2 * radius(b));
          const ray = new Raycaster(point.clone().addScaledVector(n, 5), n.clone().negate());
          const intersection = ray.intersectObject(mesh, false)[0];
          expect(intersection?.uv, `${face.key} at ${px},${py}`).toBeDefined();
          const hit = uvToPixel(intersection.uv!.x, intersection.uv!.y, face);
          expect([hit.x, hit.y], face.key).toEqual([x + Math.floor(px), y + Math.floor(py)]);
        }
        mesh.geometry.dispose();
      }
      material.dispose();
    });
  }
});
