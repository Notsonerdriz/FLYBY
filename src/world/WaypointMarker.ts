import * as THREE from 'three';

/**
 * Lightweight 3D floating sky checkpoint ring + soft vertical light pillar
 * showing beginners exactly where to fly for the active mission objective.
 */
export class WaypointMarker {
  private readonly group = new THREE.Group();
  private readonly ring: THREE.Mesh;
  private readonly innerRing: THREE.Mesh;
  private readonly pillar: THREE.Mesh;

  constructor(scene: THREE.Scene) {
    this.group.name = 'active-mission-waypoint-marker';
    this.group.visible = false;

    const ringMat = new THREE.MeshBasicMaterial({
      color: 0xffbe5c,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    });
    const innerMat = new THREE.MeshBasicMaterial({
      color: 0x7be3ff,
      transparent: true,
      opacity: 0.58,
      depthWrite: false,
    });
    const pillarMat = new THREE.MeshBasicMaterial({
      color: 0xffbe5c,
      transparent: true,
      opacity: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    this.ring = new THREE.Mesh(new THREE.TorusGeometry(62, 4.5, 10, 48), ringMat);
    this.innerRing = new THREE.Mesh(new THREE.TorusGeometry(42, 2.2, 8, 36), innerMat);
    this.pillar = new THREE.Mesh(
      new THREE.CylinderGeometry(18, 18, 900, 12, 1, true),
      pillarMat,
    );
    this.pillar.position.y = 0;

    this.group.add(this.ring);
    this.group.add(this.innerRing);
    this.group.add(this.pillar);
    scene.add(this.group);
  }

  setTarget(x: number, y: number, z: number, visible: boolean): void {
    this.group.visible = visible;
    if (visible) {
      this.group.position.set(x, y, z);
    }
  }

  update(simulationTime: number): void {
    if (!this.group.visible) return;
    this.ring.rotation.y = simulationTime * 0.7;
    this.innerRing.rotation.y = -simulationTime * 1.1;
    const pulse = 1 + Math.sin(simulationTime * 3.0) * 0.08;
    this.ring.scale.setScalar(pulse);
  }

  dispose(): void {
    this.group.parent?.remove(this.group);
    this.ring.geometry.dispose();
    this.innerRing.geometry.dispose();
    this.pillar.geometry.dispose();
    (this.ring.material as THREE.Material).dispose();
    (this.innerRing.material as THREE.Material).dispose();
    (this.pillar.material as THREE.Material).dispose();
  }
}
