import type { Part } from '../editor/skin';

export const ACTIONS = [
  { id: 'stand', label: '站立', duration: 1 },
  { id: 'walk', label: '行走', duration: 1.2 },
  { id: 'run', label: '奔跑', duration: 0.65 },
  { id: 'wave', label: '挥手', duration: 1.6 },
] as const;
export type Action = typeof ACTIONS[number]['id'];
type Rotation = [number, number, number];
export interface Pose { rotations: Record<Part, Rotation>; lift: number }

/** A normalized cycle keeps seeking and playback on exactly the same pose. */
export function samplePose(action: Action, phase: number): Pose {
  const cycle = (Number.isFinite(phase) ? phase : 0) * Math.PI * 2;
  const swing = Math.sin(cycle);
  const pose: Pose = {
    rotations: { head: [0, 0, 0], body: [0, 0, 0], rightArm: [0, 0, 0], leftArm: [0, 0, 0], rightLeg: [0, 0, 0], leftLeg: [0, 0, 0] },
    lift: 0,
  };
  const r = pose.rotations;
  if (action === 'walk' || action === 'run') {
    const amplitude = action === 'run' ? 1 : 0.55;
    r.rightArm[0] = -swing * amplitude;
    r.leftArm[0] = swing * amplitude;
    r.rightLeg[0] = swing * amplitude;
    r.leftLeg[0] = -swing * amplitude;
    // Keep the corners of the rigid feet above the ground during each step.
    const angle = swing * amplitude;
    pose.lift = Math.max(0, 12.25 * Math.cos(angle) + 2.25 * Math.abs(Math.sin(angle)) - 12.25);
    if (action === 'run') {
      r.body[0] = 0.12;
      r.head[0] = -0.12;
      pose.lift += 1.1 * swing * swing;
    }
  } else if (action === 'wave') {
    r.rightArm = [-0.15, 0, -2.35 + swing * 0.3];
    r.leftArm[2] = 0.08;
    r.head = [0, -0.12, -0.08];
  }
  return pose;
}
