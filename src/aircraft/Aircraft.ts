import * as THREE from 'three';
import {
  createAerospaceAircraft,
  AIRCRAFT_GEAR_HEIGHT,
} from './AircraftModel';

export class Aircraft {
  readonly object: THREE.Group;
  readonly gearHeight = AIRCRAFT_GEAR_HEIGHT;
  private readonly exhausts: THREE.Mesh[] = [];
  private readonly engineGlows: THREE.Mesh[] = [];
  private effectTime = 0;

  constructor() {
    this.object = createAerospaceAircraft();

    for (const side of [-1, 1]) {
      const exhaust = this.object.getObjectByName(`engine-exhaust-${side}`);
      if (exhaust instanceof THREE.Mesh) this.exhausts.push(exhaust);

      const glow = this.object.getObjectByName(`engine-glow-${side}`);
      if (glow instanceof THREE.Mesh) this.engineGlows.push(glow);
    }
  }

  setPose(position: THREE.Vector3, orientation: THREE.Quaternion): void {
    this.object.position.copy(position);
    this.object.quaternion.copy(orientation);
  }

  updateEngineEffects(
    deltaSeconds: number,
    throttle: number,
    afterburnerLevel = 0,
    engineSpool = throttle,
  ): void {
    this.effectTime += deltaSeconds;
    const spool = THREE.MathUtils.clamp(engineSpool, 0, 1);
    const afterburner = THREE.MathUtils.clamp(afterburnerLevel, 0, 1);
    const pulse = 0.96 + Math.sin(this.effectTime * (8 + afterburner * 5)) * (0.025 + afterburner * 0.035);

    for (const exhaust of this.exhausts) {
      const exhaustMaterial = exhaust.material;
      if (exhaustMaterial instanceof THREE.MeshStandardMaterial) {
        exhaustMaterial.emissive.setHex(0xff6a1a);
        exhaustMaterial.emissiveIntensity = 0.08 + spool * 0.9 + afterburner * 1.8;
      }
    }

    for (const glow of this.engineGlows) {
      const length = 0.18 + spool * 0.72 + afterburner * 1.85;
      const width = 0.65 + afterburner * 0.32;
      glow.scale.set(width, 0.55 + afterburner * 0.18, length * pulse);
      const glowMaterial = glow.material;
      if (glowMaterial instanceof THREE.MeshBasicMaterial) {
        glowMaterial.color.setHex(afterburner > 0.05 ? 0xff7a18 : 0xffa044);
        glowMaterial.opacity = 0.025 + spool * 0.12 + afterburner * 0.34;
      }
      glow.visible = spool > 0.025;
    }
  }
}
