import * as THREE from 'three';
import { detectAirfieldSurface } from '../world/airfields/AirfieldManager';

const CARRIER_NAME = 'flyby-fictional-carrier';
const DECK_NAME = 'carrier-flight-deck';
const HULL_NAME = 'carrier-tapered-hull';
const ISLAND_NAME = 'carrier-island';

const SURFACE_CLEARANCE = 1.1;
const MIN_CAMERA_DISTANCE = 3.2;
const DECK_MIN_Z = -450;
const DECK_MAX_Z = 450;
const DECK_TAPER_Z = -385;
const DECK_BOW_HALF_WIDTH = 60;
const DECK_FULL_HALF_WIDTH = 75;
const HULL_KEEL_Y = -8.5;

function getDeckHalfWidthAtZ(z: number): number {
  if (z <= DECK_TAPER_Z) {
    const t = THREE.MathUtils.clamp((z - DECK_MIN_Z) / (DECK_TAPER_Z - DECK_MIN_Z), 0, 1);
    return THREE.MathUtils.lerp(DECK_BOW_HALF_WIDTH, DECK_FULL_HALF_WIDTH, t);
  }
  return DECK_FULL_HALF_WIDTH;
}

function isInsideNamedAncestor(object: THREE.Object3D, name: string): boolean {
  let current: THREE.Object3D | null = object;
  while (current) {
    if (current.name === name) return true;
    current = current.parent;
  }
  return false;
}

/**
 * Prevents chase and free cameras from clipping into the aircraft carrier deck,
 * tapered hull, or island while preserving full viewing freedom elsewhere.
 */
export class CarrierCameraCollider {
  private readonly target: THREE.Object3D;
  private readonly camera: THREE.PerspectiveCamera;
  private carrier: THREE.Object3D | null = null;
  private collidableMeshes: THREE.Mesh[] = [];
  private deckTopLocalY = 14.5;
  private readonly carrierBounds = new THREE.Box3();
  private readonly raycaster = new THREE.Raycaster();
  private readonly rayDir = new THREE.Vector3();
  private readonly localFocus = new THREE.Vector3();
  private readonly localCam = new THREE.Vector3();
  private readonly inverseCarrierMatrix = new THREE.Matrix4();

  constructor(camera: THREE.PerspectiveCamera, target: THREE.Object3D) {
    this.camera = camera;
    this.target = target;
  }

  resolve(
    focusPosition: THREE.Vector3,
    desiredPosition: THREE.Vector3,
    outPosition: THREE.Vector3,
  ): THREE.Vector3 {
    outPosition.copy(desiredPosition);

    // Prevent camera from clipping downward through any land airfield/island pad
    // (fixes white void when orbiting downward on AUREL, Kestrel, or Harbor).
    const airfieldAtCam = detectAirfieldSurface(outPosition.x, outPosition.z);
    if (airfieldAtCam && focusPosition.y >= airfieldAtCam.surfaceY - 0.5) {
      const minAirfieldCamY = airfieldAtCam.surfaceY + SURFACE_CLEARANCE;
      if (outPosition.y < minAirfieldCamY) {
        outPosition.y = minAirfieldCamY;
      }
    }

    if (!this.ensureCarrier()) return outPosition;
    const carrier = this.carrier!;

    if (
      !this.carrierBounds.containsPoint(focusPosition) &&
      !this.carrierBounds.containsPoint(outPosition)
    ) {
      return outPosition;
    }

    // 1. Raycast line-of-sight pull-in against solid carrier meshes.
    this.rayDir.subVectors(outPosition, focusPosition);
    const desiredDistance = this.rayDir.length();
    if (desiredDistance > 1e-4 && this.collidableMeshes.length > 0) {
      this.rayDir.divideScalar(desiredDistance);
      this.raycaster.set(focusPosition, this.rayDir);
      this.raycaster.near = 0.2;
      this.raycaster.far = desiredDistance;
      const hits = this.raycaster.intersectObjects(this.collidableMeshes, false);
      if (hits.length > 0) {
        const clampedDistance = Math.max(
          MIN_CAMERA_DISTANCE,
          hits[0].distance - SURFACE_CLEARANCE,
        );
        if (clampedDistance < desiredDistance) {
          outPosition.copy(focusPosition).addScaledVector(this.rayDir, clampedDistance);
        }
      }
    }

    // 2. Geometric deck & hull clearance prevents grazing/entering from below or at low angles.
    carrier.updateMatrixWorld();
    this.inverseCarrierMatrix.copy(carrier.matrixWorld).invert();
    this.localFocus.copy(focusPosition).applyMatrix4(this.inverseCarrierMatrix);
    this.localCam.copy(outPosition).applyMatrix4(this.inverseCarrierMatrix);

    const z = this.localCam.z;
    if (z >= DECK_MIN_Z - SURFACE_CLEARANCE && z <= DECK_MAX_Z + SURFACE_CLEARANCE) {
      const halfWidth = getDeckHalfWidthAtZ(z) + SURFACE_CLEARANCE;
      if (Math.abs(this.localCam.x) <= halfWidth) {
        const deckClearY = this.deckTopLocalY + SURFACE_CLEARANCE;
        if (this.localCam.y < deckClearY && this.localCam.y > HULL_KEEL_Y - SURFACE_CLEARANCE) {
          if (this.localFocus.y >= this.deckTopLocalY - 1.5) {
            this.localCam.y = deckClearY;
            outPosition.copy(this.localCam).applyMatrix4(carrier.matrixWorld);
          } else {
            const distPort = halfWidth + this.localCam.x;
            const distStarboard = halfWidth - this.localCam.x;
            this.localCam.x = distPort < distStarboard ? -halfWidth : halfWidth;
            outPosition.copy(this.localCam).applyMatrix4(carrier.matrixWorld);
          }
        }
      }
    }

    return outPosition;
  }

  private ensureCarrier(): boolean {
    if (this.carrier) return true;

    let root: THREE.Object3D = this.target;
    while (root.parent) root = root.parent;
    let found = root.getObjectByName(CARRIER_NAME) ?? null;

    if (!found) {
      root = this.camera;
      while (root.parent) root = root.parent;
      found = root.getObjectByName(CARRIER_NAME) ?? null;
    }

    if (!found) return false;

    this.carrier = found;
    this.carrier.updateMatrixWorld(true);
    this.collidableMeshes = [];

    this.carrier.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      if (
        obj.name === DECK_NAME ||
        obj.name === HULL_NAME ||
        isInsideNamedAncestor(obj, ISLAND_NAME)
      ) {
        this.collidableMeshes.push(obj);
      }
    });

    const deck = this.carrier.getObjectByName(DECK_NAME);
    if (deck) {
      const deckBox = new THREE.Box3().setFromObject(deck);
      this.inverseCarrierMatrix.copy(this.carrier.matrixWorld).invert();
      const maxLocal = deckBox.max.clone().applyMatrix4(this.inverseCarrierMatrix);
      this.deckTopLocalY = maxLocal.y;
    }

    this.carrierBounds.setFromObject(this.carrier).expandByScalar(18);
    return true;
  }
}

export class ChaseCamera {
  private readonly camera: THREE.PerspectiveCamera;
  private readonly target: THREE.Object3D;
  private readonly collider: CarrierCameraCollider;

  private readonly desiredPosition = new THREE.Vector3();
  private readonly targetPosition = new THREE.Vector3();
  private readonly targetQuaternion = new THREE.Quaternion();
  private readonly lookTarget = new THREE.Vector3();
  private readonly localOffset = new THREE.Vector3(0, 5, 18);
  private readonly lookOffset = new THREE.Vector3(0, 1.5, 0);

  constructor(
    camera: THREE.PerspectiveCamera,
    target: THREE.Object3D,
  ) {
    this.camera = camera;
    this.target = target;
    this.collider = new CarrierCameraCollider(camera, target);
    this.snap();
  }

  snap(): void {
    this.target.getWorldPosition(this.targetPosition);
    this.target.getWorldQuaternion(this.targetQuaternion);
    this.lookTarget.copy(this.targetPosition).add(this.lookOffset);

    this.desiredPosition
      .copy(this.localOffset)
      .applyQuaternion(this.targetQuaternion)
      .add(this.targetPosition);

    this.collider.resolve(this.lookTarget, this.desiredPosition, this.desiredPosition);

    this.camera.position.copy(this.desiredPosition);
    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.lookTarget);
    this.camera.updateMatrixWorld();
  }

  update(deltaSeconds: number): void {
    this.target.getWorldPosition(this.targetPosition);
    this.target.getWorldQuaternion(this.targetQuaternion);
    this.lookTarget.copy(this.targetPosition).add(this.lookOffset);

    this.desiredPosition
      .copy(this.localOffset)
      .applyQuaternion(this.targetQuaternion)
      .add(this.targetPosition);

    this.collider.resolve(this.lookTarget, this.desiredPosition, this.desiredPosition);

    const smoothing = 1 - Math.exp(-5 * Math.min(deltaSeconds, 0.1));

    this.camera.position.lerp(
      this.desiredPosition,
      smoothing,
    );
    this.collider.resolve(this.lookTarget, this.camera.position, this.camera.position);

    this.camera.up.set(0, 1, 0);
    this.camera.lookAt(this.lookTarget);
  }
}
