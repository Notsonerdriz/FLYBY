import * as THREE from 'three';
import type { FormationType, TrafficVector3 } from './TrafficTypes';

/**
 * Local formation slot offsets in the leader's heading frame:
 * +X = right, +Y = up, -Z = forward (so +Z = behind the leader).
 */
const FORMATION_OFFSETS: Readonly<Record<FormationType, readonly TrafficVector3[]>> = {
  PAIR: [
    { x: 0, y: 0, z: 0 },
    { x: 95, y: 0, z: 110 },
  ],
  VIC3: [
    { x: 0, y: 0, z: 0 },
    { x: -110, y: 0, z: 120 },
    { x: 110, y: 0, z: 120 },
  ],
  FINGER4: [
    { x: 0, y: 0, z: 0 },
    { x: 105, y: 0, z: 110 },
    { x: -115, y: 0, z: 120 },
    { x: 210, y: 0, z: 220 },
  ],
  ECHELON_RIGHT: [
    { x: 0, y: 0, z: 0 },
    { x: 110, y: 0, z: 90 },
    { x: 220, y: 0, z: 180 },
    { x: 330, y: 0, z: 270 },
  ],
  TRAIL: [
    { x: 0, y: 0, z: 0 },
    { x: 0, y: 0, z: 180 },
    { x: 0, y: 0, z: 360 },
    { x: 0, y: 0, z: 540 },
  ],
};

/**
 * Pure local-to-world formation offset calculator using FLYBY's heading frame
 * (headingRad = 0 faces -Z North; +PI/2 faces +X East).
 */
export class FormationController {
  getLocalOffset(formationType: FormationType, slotIndex: number): TrafficVector3 {
    const slots = FORMATION_OFFSETS[formationType];
    if (slotIndex < 0 || slotIndex >= slots.length) {
      return { x: 0, y: 0, z: 0 };
    }
    return slots[slotIndex];
  }

  getWorldSlotPosition(
    leaderPosition: THREE.Vector3,
    leaderHeadingRad: number,
    formationType: FormationType,
    slotIndex: number,
    out: THREE.Vector3,
  ): THREE.Vector3 {
    const local = this.getLocalOffset(formationType, slotIndex);
    const cosH = Math.cos(leaderHeadingRad);
    const sinH = Math.sin(leaderHeadingRad);

    // Rotate local (x right, +z aft) clockwise by headingRad around +Y.
    const worldX = local.x * cosH - local.z * sinH;
    const worldZ = local.x * sinH + local.z * cosH;

    return out.set(
      leaderPosition.x + worldX,
      leaderPosition.y + local.y,
      leaderPosition.z + worldZ,
    );
  }
}
