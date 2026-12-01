import * as THREE from 'three';

const FOLLOW_OFFSET = new THREE.Vector3(0, 3.5, 14);
const LOOK_AHEAD = new THREE.Vector3(0, 1.5, -25);

const POSITION_SMOOTHING = 8;
const TARGET_SMOOTHING = 12;
const MIN_CAMERA_HEIGHT = 1;

export class ChaseCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly target: THREE.Object3D;

  private readonly desiredPosition = new THREE.Vector3();
  private readonly desiredLookAt = new THREE.Vector3();
  private readonly currentLookAt = new THREE.Vector3();

  private readonly targetQuaternion = new THREE.Quaternion();
  private readonly targetEuler = new THREE.Euler(0, 0, 0, 'YXZ');

  constructor(
    camera: THREE.PerspectiveCamera,
    target: THREE.Object3D,
  ) {
    this.camera = camera;
    this.target = target;

    this.target.getWorldPosition(this.currentLookAt);
    this.computeDesiredPosition();
  }

  snap(): void {
    this.computeDesiredPosition();

    this.camera.position.copy(this.desiredPosition);
    this.currentLookAt.copy(this.desiredLookAt);
    this.camera.lookAt(this.currentLookAt);
  }

  update(deltaSeconds: number): void {
    this.computeDesiredPosition();

    const positionAlpha =
      1 - Math.exp(-POSITION_SMOOTHING * deltaSeconds);

    const targetAlpha =
      1 - Math.exp(-TARGET_SMOOTHING * deltaSeconds);

    this.camera.position.lerp(
      this.desiredPosition,
      positionAlpha,
    );

    this.camera.position.y = Math.max(
      MIN_CAMERA_HEIGHT,
      this.camera.position.y,
    );

    this.currentLookAt.lerp(
      this.desiredLookAt,
      targetAlpha,
    );

    this.camera.lookAt(this.currentLookAt);
  }

  private computeDesiredPosition(): void {
    this.target.getWorldPosition(this.desiredLookAt);
    this.target.getWorldQuaternion(this.targetQuaternion);

    this.targetEuler.setFromQuaternion(
      this.targetQuaternion,
      'YXZ',
    );

    // Ignore aircraft roll so the horizon remains stable.
    this.targetEuler.z = 0;

    const headingPitch = new THREE.Quaternion().setFromEuler(
      this.targetEuler,
    );

    this.desiredPosition
      .copy(FOLLOW_OFFSET)
      .applyQuaternion(headingPitch)
      .add(this.desiredLookAt);

    this.desiredLookAt
      .add(LOOK_AHEAD.clone().applyQuaternion(headingPitch));
  }
}