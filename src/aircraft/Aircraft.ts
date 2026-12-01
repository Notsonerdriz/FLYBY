import * as THREE from 'three';
import {
  createPlaceholderAircraft,
  PLACEHOLDER_GEAR_HEIGHT,
} from './AircraftModel';

export class Aircraft {
  readonly object: THREE.Group;
  readonly gearHeight = PLACEHOLDER_GEAR_HEIGHT;

  constructor() {
    this.object = createPlaceholderAircraft();
  }

  setPose(
    position: THREE.Vector3,
    orientation: THREE.Quaternion,
  ): void {
    this.object.position.copy(position);
    this.object.quaternion.copy(orientation);
  }
}