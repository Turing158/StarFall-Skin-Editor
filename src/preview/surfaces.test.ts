import { describe, expect, it } from 'vitest';
import { MeshBasicMaterial, Raycaster, Vector3 } from 'three';
import { allFaces, uvToPixel } from '../editor/skin';
import type { Face, FaceName, Model, Part } from '../editor/skin';
import { createSkinSurface } from './surfaces';
import { mirroredFace, mirroredPixel } from '../editor/symmetry';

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
  it.each(['classic', 'slim'] as const)('%s symmetry matches a reflection in world space for every face and layer', model => {
    const material = new MeshBasicMaterial();
    for (const face of allFaces(model)) {
      const target = mirroredFace(face, model, 'full')!;
      const sourceMesh = createSkinSurface(face, model, material);
      const targetMesh = createSkinSurface(target, model, material);
      sourceMesh.updateMatrixWorld(true);
      targetMesh.updateMatrixWorld(true);
      const { width, height } = sourceMesh.geometry.parameters;
      for (const [x, y] of [[0, 0], [face.width - 1, 0], [0, face.height - 1], [face.width - 1, face.height - 1], [1, 1]]) {
        const point = sourceMesh.localToWorld(new Vector3(((x + 0.5) / face.width - 0.5) * width,
          (0.5 - (y + 0.5) / face.height) * height * (face.name === 'bottom' ? -1 : 1), 0));
        point.x *= -1;
        const normal = new Vector3(0, 0, 1).transformDirection(sourceMesh.matrixWorld);
        normal.x *= -1;
        const ray = new Raycaster(point.clone().addScaledVector(normal, 2), normal.clone().negate());
        const intersection = ray.intersectObject(targetMesh, false)[0];
        expect(intersection?.uv, face.key).toBeDefined();
        const picked = uvToPixel(intersection.uv!.x, intersection.uv!.y, target);
        expect(mirroredPixel(face.x + x, face.y + y, face, target), face.key).toEqual(picked);
        expect(mirroredPixel(picked.x, picked.y, target, face)).toEqual({ x: face.x + x, y: face.y + y, face });
      }
      sourceMesh.geometry.dispose();
      targetMesh.geometry.dispose();
    }
    material.dispose();
  });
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
        const outer = face.layer === 'outer';
        const widthExtra = outer ? head ? 1 : leg ? 0.25 : arm ? 0 : 0.5 : 0;
        const heightExtra = outer ? head ? 1 : leg ? 0 : 0.5 : 0;
        const depthExtra = outer ? head ? 1 : 0.5 : 0;
        const extent = new Vector3(w + widthExtra, h + heightExtra, d + depthExtra);
        const radius = (direction: Vector3) => Math.abs(direction.dot(extent)) / 2;
        const centerX = face.part === 'rightArm' ? -4 - w / 2 : face.part === 'leftArm' ? 4 + w / 2
          : face.part === 'rightLeg' ? -2 : face.part === 'leftLeg' ? 2 : 0;
        const outerOffsetX = face.layer === 'outer' && arm ? Math.sign(centerX) * 0.25
          : face.layer === 'outer' && leg ? Math.sign(centerX) * 0.125 : 0;
        const outerOffsetY = face.layer === 'outer' && leg ? -0.25 : 0;
        const center = new Vector3(centerX + outerOffsetX, (head ? 28 : leg ? 6 : 18) + outerOffsetY, 0).addScaledVector(n, radius(n));
        for (const [px, py] of [[0.1, 0.1], [width - 0.1, 0.1], [0.1, height - 0.1], [width - 0.1, height - 0.1], [1.5, 1.5]]) {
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

    it(`${model}: outer shoulder, waist and leg seams meet without overlapping`, () => {
      const material = new MeshBasicMaterial();
      const surface = (part: Face['part'], name: Face['name']) => createSkinSurface(
        allFaces(model).find(face => face.part === part && face.layer === 'outer' && face.name === name)!, model, material,
      );
      const rightArm = surface('rightArm', 'front');
      const leftArm = surface('leftArm', 'front');
      const bodyFront = surface('body', 'front');
      rightArm.updateMatrixWorld(true); leftArm.updateMatrixWorld(true); bodyFront.updateMatrixWorld(true);
      expect(rightArm.position.x + rightArm.geometry.parameters.width / 2).toBeCloseTo(bodyFront.position.x - bodyFront.geometry.parameters.width / 2);
      expect(leftArm.position.x - leftArm.geometry.parameters.width / 2).toBeCloseTo(bodyFront.position.x + bodyFront.geometry.parameters.width / 2);

      const bodyBottom = surface('body', 'bottom');
      const rightLeg = surface('rightLeg', 'front');
      const leftLeg = surface('leftLeg', 'front');
      bodyBottom.updateMatrixWorld(true); rightLeg.updateMatrixWorld(true); leftLeg.updateMatrixWorld(true);
      expect(rightLeg.position.y + rightLeg.geometry.parameters.height / 2).toBeCloseTo(bodyBottom.position.y);
      expect(leftLeg.position.y + leftLeg.geometry.parameters.height / 2).toBeCloseTo(bodyBottom.position.y);
      const legGap = leftLeg.position.x - leftLeg.geometry.parameters.width / 2 -
        (rightLeg.position.x + rightLeg.geometry.parameters.width / 2);
      expect(legGap).toBeCloseTo(0);
      for (const mesh of [rightArm, leftArm, bodyFront, bodyBottom, rightLeg, leftLeg]) mesh.geometry.dispose();
      material.dispose();
    });
  }
});
