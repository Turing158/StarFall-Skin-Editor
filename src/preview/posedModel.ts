import * as THREE from 'three';
import { allFaces, dimensions, PARTS } from '../editor/skin';
import type { Model, OuterLayerMode, Part } from '../editor/skin';
import { createSkinSurface } from './surfaces';
import type { Pose } from './poses';

/** Preview-only joints. Both layers share each joint and keep the editor's UVs. */
export function createPosedModel(texture: THREE.Texture, model: Model, outerLayerMode: OuterLayerMode) {
  const root = new THREE.Group();
  const joints = Object.fromEntries(PARTS.map(part => [part, new THREE.Group()])) as Record<Part, THREE.Group>;
  const armX = 4 + dimensions('rightArm', model)[0] / 2;
  const pivots: Record<Part, THREE.Vector3> = {
    body: new THREE.Vector3(0, 12, 0), head: new THREE.Vector3(0, 24, 0),
    rightArm: new THREE.Vector3(-armX, 22, 0), leftArm: new THREE.Vector3(armX, 22, 0),
    rightLeg: new THREE.Vector3(-2, 12, 0), leftLeg: new THREE.Vector3(2, 12, 0),
  };
  for (const part of PARTS) {
    const parent = part === 'head' || part.endsWith('Arm') ? joints.body : root;
    joints[part].position.copy(pivots[part]);
    if (parent === joints.body) joints[part].position.sub(pivots.body);
    parent.add(joints[part]);
  }
  const material = new THREE.MeshLambertMaterial({ map: texture, transparent: true, alphaTest: 1 / 255, depthWrite: false });
  const occlusion = new THREE.MeshBasicMaterial({ map: texture, alphaTest: 1, colorWrite: false });
  const surfaces = allFaces(model, outerLayerMode).map(face => {
    const mesh = createSkinSurface(face, model, material);
    mesh.position.sub(pivots[face.part]);
    mesh.add(new THREE.Mesh(mesh.geometry, occlusion));
    joints[face.part].add(mesh);
    return { face, mesh };
  });
  return {
    root,
    apply(pose: Pose) {
      for (const part of PARTS) joints[part].rotation.set(...pose.rotations[part]);
      root.position.y = pose.lift;
      root.updateMatrixWorld(true);
    },
    showOuter(visible: boolean) {
      for (const { face, mesh } of surfaces) mesh.visible = face.layer === 'base' || visible;
    },
    dispose() {
      for (const { mesh } of surfaces) mesh.geometry.dispose();
      material.dispose();
      occlusion.dispose();
    },
  };
}
