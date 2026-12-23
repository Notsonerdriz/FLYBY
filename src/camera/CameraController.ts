import * as THREE from 'three';
import { CarrierCameraCollider, ChaseCamera } from './ChaseCamera';

type CameraMode = 'chase' | 'free';

const MIN_DISTANCE = 6;
const MAX_DISTANCE = 120;
const MIN_POLAR_ANGLE = 0.12;
const MAX_POLAR_ANGLE = Math.PI - 0.12;
const ORBIT_SENSITIVITY = 0.005;
const PAN_SENSITIVITY = 0.0015;

export class CameraController {
  private readonly chaseCamera: ChaseCamera;
  private readonly carrierCollider: CarrierCameraCollider;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly target: THREE.Object3D;
  private readonly element: HTMLElement;
  private readonly windowTarget: Window;

  private mode: CameraMode = 'chase';
  private menuPreview = false;
  private menuAzimuth = 0.72;
  private distance = 22;
  private azimuth = 0;
  private polar = Math.PI / 2.35;
  private readonly panOffset = new THREE.Vector3();
  private readonly focus = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();

  private activePointerId: number | null = null;
  private dragButton: number | null = null;
  private lastPointerX = 0;
  private lastPointerY = 0;

  constructor(
    camera: THREE.PerspectiveCamera,
    target: THREE.Object3D,
    element: HTMLElement,
    windowTarget: Window = window,
  ) {
    this.camera = camera;
    this.target = target;
    this.element = element;
    this.windowTarget = windowTarget;
    this.chaseCamera = new ChaseCamera(camera, target);
    this.carrierCollider = new CarrierCameraCollider(camera, target);

    this.element.addEventListener('pointerdown', this.handlePointerDown);
    this.element.addEventListener('pointermove', this.handlePointerMove);
    this.element.addEventListener('pointerup', this.handlePointerUp);
    this.element.addEventListener('pointercancel', this.handlePointerUp);
    this.element.addEventListener('wheel', this.handleWheel, { passive: false });
    this.element.addEventListener('contextmenu', this.handleContextMenu);
    this.element.addEventListener('dblclick', this.handleDoubleClick);
    this.windowTarget.addEventListener('keydown', this.handleKeyDown);

    this.element.style.touchAction = 'none';
    this.element.style.cursor = 'grab';
  }

  get currentMode(): CameraMode {
    return this.mode;
  }

  setMenuPreview(active: boolean): void {
    this.menuPreview = active;
    if (active) {
      this.releasePointer();
      this.menuAzimuth = 0.72;
      this.element.style.cursor = 'default';
      this.updateMenuOrbit(0);
    } else {
      this.element.style.cursor = 'grab';
    }
  }

  toggleMode(): void {
    if (this.mode === 'chase') {
      this.enterFreeMode();
    } else {
      this.enterChaseMode();
    }
  }

  enterChaseMode(): void {
    this.mode = 'chase';
    this.releasePointer();
    this.chaseCamera.snap();
    this.element.style.cursor = 'grab';
  }

  enterFreeMode(): void {
    if (this.mode === 'free') return;

    this.mode = 'free';
    this.target.getWorldPosition(this.focus);
    this.offset.subVectors(this.camera.position, this.focus);

    this.distance = THREE.MathUtils.clamp(
      this.offset.length(),
      MIN_DISTANCE,
      MAX_DISTANCE,
    );

    if (this.distance > 1e-6) {
      this.azimuth = Math.atan2(this.offset.x, this.offset.z);
      this.polar = Math.acos(
        THREE.MathUtils.clamp(this.offset.y / this.distance, -1, 1),
      );
    }

    this.panOffset.set(0, 0, 0);
    this.updateFreeCamera();
  }

  update(deltaSeconds: number): void {
    if (this.menuPreview) {
      this.updateMenuOrbit(deltaSeconds);
      return;
    }
    if (this.mode === 'chase') {
      this.chaseCamera.update(deltaSeconds);
    } else {
      this.updateFreeCamera();
    }
  }

  private updateMenuOrbit(deltaSeconds: number): void {
    this.menuAzimuth += Math.max(0, deltaSeconds) * 0.14;
    this.target.getWorldPosition(this.focus);
    this.focus.y += 1.25;

    const previewDistance = 21.5;
    const previewPolar = 1.24;
    const sinPolar = Math.sin(previewPolar);
    this.offset.set(
      previewDistance * sinPolar * Math.sin(this.menuAzimuth),
      previewDistance * Math.cos(previewPolar),
      previewDistance * sinPolar * Math.cos(this.menuAzimuth),
    );
    this.camera.position.copy(this.focus).add(this.offset);
    this.carrierCollider.resolve(
      this.focus,
      this.camera.position,
      this.camera.position,
    );
    this.camera.lookAt(this.focus);
  }

  dispose(): void {
    this.releasePointer();
    this.element.removeEventListener('pointerdown', this.handlePointerDown);
    this.element.removeEventListener('pointermove', this.handlePointerMove);
    this.element.removeEventListener('pointerup', this.handlePointerUp);
    this.element.removeEventListener('pointercancel', this.handlePointerUp);
    this.element.removeEventListener('wheel', this.handleWheel);
    this.element.removeEventListener('contextmenu', this.handleContextMenu);
    this.element.removeEventListener('dblclick', this.handleDoubleClick);
    this.windowTarget.removeEventListener('keydown', this.handleKeyDown);
    this.element.style.cursor = '';
    this.element.style.touchAction = '';
  }

  private updateFreeCamera(): void {
    this.target.getWorldPosition(this.focus);
    this.focus.add(this.panOffset);

    const sinPolar = Math.sin(this.polar);
    this.offset.set(
      this.distance * sinPolar * Math.sin(this.azimuth),
      this.distance * Math.cos(this.polar),
      this.distance * sinPolar * Math.cos(this.azimuth),
    );

    this.camera.position.copy(this.focus).add(this.offset);
    this.carrierCollider.resolve(
      this.focus,
      this.camera.position,
      this.camera.position,
    );
    this.camera.lookAt(this.focus);
  }

  private handlePointerDown = (event: PointerEvent): void => {
    if (this.menuPreview || (event.button !== 0 && event.button !== 2)) return;

    if (this.mode === 'chase') {
      this.enterFreeMode();
    }

    event.preventDefault();
    this.activePointerId = event.pointerId;
    this.dragButton = event.button;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;
    this.element.setPointerCapture?.(event.pointerId);
    this.element.style.cursor = 'grabbing';
  };

  private handlePointerMove = (event: PointerEvent): void => {
    if (
      this.menuPreview ||
      this.mode !== 'free' ||
      this.activePointerId !== event.pointerId ||
      this.dragButton === null
    ) {
      return;
    }

    const deltaX = event.clientX - this.lastPointerX;
    const deltaY = event.clientY - this.lastPointerY;
    this.lastPointerX = event.clientX;
    this.lastPointerY = event.clientY;

    if (this.dragButton === 0) {
      this.azimuth -= deltaX * ORBIT_SENSITIVITY;
      this.polar = THREE.MathUtils.clamp(
        this.polar + deltaY * ORBIT_SENSITIVITY,
        MIN_POLAR_ANGLE,
        MAX_POLAR_ANGLE,
      );
    } else if (this.dragButton === 2) {
      this.camera.updateMatrixWorld();
      this.right.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
      this.up.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();

      const panScale = this.distance * PAN_SENSITIVITY;
      this.panOffset.addScaledVector(this.right, -deltaX * panScale);
      this.panOffset.addScaledVector(this.up, deltaY * panScale);
    }

    this.updateFreeCamera();
  };

  private handlePointerUp = (event: PointerEvent): void => {
    if (this.activePointerId !== event.pointerId) return;
    this.releasePointer();
  };

  private handleWheel = (event: WheelEvent): void => {
    if (this.menuPreview || this.mode !== 'free') return;

    event.preventDefault();
    this.distance = THREE.MathUtils.clamp(
      this.distance * Math.exp(event.deltaY * 0.001),
      MIN_DISTANCE,
      MAX_DISTANCE,
    );
    this.updateFreeCamera();
  };

  private handleContextMenu = (event: MouseEvent): void => {
    event.preventDefault();
  };

  private handleDoubleClick = (event: MouseEvent): void => {
    if (this.menuPreview) return;
    event.preventDefault();
    this.enterChaseMode();
  };

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.menuPreview || event.code !== 'KeyV' || event.repeat) return;
    event.preventDefault();
    this.toggleMode();
  };

  private releasePointer(): void {
    if (this.activePointerId !== null) {
      if (this.element.hasPointerCapture?.(this.activePointerId)) {
        this.element.releasePointerCapture?.(this.activePointerId);
      }
    }

    this.activePointerId = null;
    this.dragButton = null;
    this.element.style.cursor = 'grab';
  }
}
