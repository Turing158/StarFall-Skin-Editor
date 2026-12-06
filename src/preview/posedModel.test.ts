import { describe, expect, it } from 'vitest';
import { Box3, Mesh, MeshBasicMaterial, Texture, Vector3 } from 'three';
import type { Face } from '../editor/skin';
import { createSkinSurface } from './surfaces';
import { createPosedModel } from './posedModel';
import { ACTIONS, samplePose } from './poses';

describe('presentation poses', () => {
  it('loops continuously and keeps opposite arms and legs in step', () => {
    for (const { id } of ACTIONS) {
      const first = samplePose(id, 0);
      const last = samplePose(id, 1);
      Object.keys(first.rotations).forEach(key => {
        const part = key as keyof typeof first.rotations;
        first.rotations[part].forEach((angle, i) => expect(last.rotations[part][i]).toBeCloseTo(angle));
      });
      expect(last.lift).toBeCloseTo(first.lift);
    }
    for (const action of ['walk', 'run'] as const) {
      const { rotations: r } = samplePose(action, 0.25);
      expect(r.leftArm[0]).toBeGreaterThan(0);
      expect(r.leftArm[0]).toBe(-r.rightArm[0]);
      expect(r.rightLeg[0]).toBe(r.leftArm[0]);
      expect(r.leftLeg[0]).toBe(r.rightArm[0]);
    }
  });

  for (const model of ['classic', 'slim'] as const) {
    it(`${model}: standing placement and UVs match the editing model on both layers`, () => {
      const texture = new Texture();
      const rig = createPosedModel(texture, model, 'full');
      const material = new MeshBasicMaterial();
      rig.apply(samplePose('stand', 0));
      let count = 0;
      rig.root.traverse(object => {
        const face = object.userData.face as Face | undefined;
        if (!(object instanceof Mesh) || !face) return;
        count++;
        const reference = createSkinSurface(face, model, material);
        reference.updateMatrixWorld(true);
        reference.matrixWorld.elements.forEach((value, i) => expect(object.matrixWorld.elements[i], face.key).toBeCloseTo(value));
        expect(Array.from(object.geometry.getAttribute('uv').array)).toEqual(Array.from(reference.geometry.getAttribute('uv').array));
        reference.geometry.dispose();
      });
      expect(count).toBe(72);
      rig.dispose(); texture.dispose(); material.dispose();
    });

    it(`${model}: shoulders stay anchored, sleeves follow arms, feet clear the base, and poses reset`, () => {
      const rig = createPosedModel(new Texture(), model, 'full');
      const arms: Mesh[] = [];
      rig.root.traverse(object => {
        if (object instanceof Mesh && object.userData.face?.part === 'rightArm' && object.userData.face?.name === 'front') arms.push(object);
      });
      expect(arms[0].parent).toBe(arms[1].parent);
      rig.apply(samplePose('stand', 0));
      const anchor = arms[0].parent!.getWorldPosition(new Vector3());
      const center = arms[0].getWorldPosition(new Vector3());
      rig.apply(samplePose('wave', 0.25));
      expect(arms[0].parent!.getWorldPosition(new Vector3()).distanceTo(anchor)).toBeCloseTo(0);
      expect(arms[0].getWorldPosition(new Vector3()).distanceTo(center)).toBeGreaterThan(4);
      for (const action of ['walk', 'run'] as const) {
        for (let i = 0; i < 40; i++) {
          rig.apply(samplePose(action, i / 40));
          // Outer layers extend a quarter pixel below the soles, as in the editor.
          expect(new Box3().setFromObject(rig.root).min.y).toBeGreaterThanOrEqual(-0.3);
        }
      }
      rig.apply(samplePose('stand', 0));
      expect(arms[0].getWorldPosition(new Vector3()).distanceTo(center)).toBeCloseTo(0);
      rig.dispose();
    });
  }

  it('supports head-only outer layers and toggles only the overlay surfaces', () => {
    const rig = createPosedModel(new Texture(), 'slim', 'head-only');
    rig.showOuter(false);
    const faces: Face[] = [];
    rig.root.traverse(object => {
      if (!object.userData.face) return;
      const face = object.userData.face as Face;
      faces.push(face);
      expect(object.visible).toBe(face.layer === 'base');
    });
    expect(faces).toHaveLength(42);
    expect(faces.filter(face => face.layer === 'outer').every(face => face.part === 'head')).toBe(true);
    rig.dispose();
  });
});
