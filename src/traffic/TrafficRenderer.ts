import * as THREE from 'three';
import type { TrafficAircraftSnapshot } from './TrafficTypes';

const DEFAULT_RENDER_VISIBILITY_M = 18000;

/**
 * Lightweight shared-geometry 3D renderer for AI traffic aircraft.
 * Separates rendering visibility from simulation lifecycle: aircraft beyond
 * render distance remain simulated in the regional airspace without popping.
 */
export class TrafficRenderer {
  private readonly group = new THREE.Group();
  private readonly models = new Map<string, THREE.Group>();

  private readonly fuselageGeometry = new THREE.ConeGeometry(1.15, 11.5, 8);
  private readonly wingGeometry = new THREE.BoxGeometry(11.2, 0.24, 2.2);
  private readonly tailWingGeometry = new THREE.BoxGeometry(4.4, 0.18, 1.15);
  private readonly tailFinGeometry = new THREE.BoxGeometry(0.22, 2.4, 1.8);
  private readonly beaconGeometry = new THREE.SphereGeometry(0.42, 6, 6);

  private readonly bodyMaterial = new THREE.MeshStandardMaterial({
    color: 0xd4dee6,
    roughness: 0.45,
    metalness: 0.35,
  });
  private readonly darkTrimMaterial = new THREE.MeshStandardMaterial({
    color: 0x2a3946,
    roughness: 0.55,
    metalness: 0.4,
  });

  constructor(
    scene: THREE.Scene,
    private readonly renderVisibilityM = DEFAULT_RENDER_VISIBILITY_M,
  ) {
    this.group.name = 'flyby-ai-traffic';
    // Orient cone nose toward -Z (FLYBY forward axis).
    this.fuselageGeometry.rotateX(-Math.PI / 2);
    scene.add(this.group);
  }

  sync(
    snapshots: readonly TrafficAircraftSnapshot[],
    cameraPosition?: THREE.Vector3,
  ): void {
    const seen = new Set<string>();
    const maxDistSq = this.renderVisibilityM * this.renderVisibilityM;

    for (const snap of snapshots) {
      seen.add(snap.id);
      let model = this.models.get(snap.id);
      if (!model) {
        model = this.createAircraftMesh(snap);
        this.models.set(snap.id, model);
        this.group.add(model);
      }
      model.position.set(snap.position.x, snap.position.y, snap.position.z);
      model.quaternion.set(
        snap.orientation.x,
        snap.orientation.y,
        snap.orientation.z,
        snap.orientation.w,
      );

      if (cameraPosition) {
        const dx = snap.position.x - cameraPosition.x;
        const dy = snap.position.y - cameraPosition.y;
        const dz = snap.position.z - cameraPosition.z;
        model.visible = snap.active && dx * dx + dy * dy + dz * dz <= maxDistSq;
      } else {
        model.visible = snap.active;
      }
    }

    for (const [id, model] of this.models.entries()) {
      if (seen.has(id)) continue;
      this.group.remove(model);
      this.disposeModelAccent(model);
      this.models.delete(id);
    }
  }

  dispose(): void {
    for (const model of this.models.values()) {
      this.disposeModelAccent(model);
      this.group.remove(model);
    }
    this.models.clear();
    this.group.parent?.remove(this.group);

    this.fuselageGeometry.dispose();
    this.wingGeometry.dispose();
    this.tailWingGeometry.dispose();
    this.tailFinGeometry.dispose();
    this.beaconGeometry.dispose();
    this.bodyMaterial.dispose();
    this.darkTrimMaterial.dispose();
  }

  private createAircraftMesh(snap: TrafficAircraftSnapshot): THREE.Group {
    const aircraft = new THREE.Group();
    aircraft.name = `ai-aircraft-${snap.callsign}`;

    const fuselage = new THREE.Mesh(this.fuselageGeometry, this.bodyMaterial);
    aircraft.add(fuselage);

    const wings = new THREE.Mesh(this.wingGeometry, this.bodyMaterial);
    wings.position.set(0, 0, 0.9);
    aircraft.add(wings);

    const tailWing = new THREE.Mesh(this.tailWingGeometry, this.darkTrimMaterial);
    tailWing.position.set(0, 0.2, 4.7);
    aircraft.add(tailWing);

    const tailFin = new THREE.Mesh(this.tailFinGeometry, this.darkTrimMaterial);
    tailFin.position.set(0, 1.25, 4.5);
    aircraft.add(tailFin);

    const beaconMaterial = new THREE.MeshBasicMaterial({ color: snap.accentColor });
    beaconMaterial.userData.perAircraft = true;
    const beacon = new THREE.Mesh(this.beaconGeometry, beaconMaterial);
    beacon.position.set(0, 2.45, 4.5);
    aircraft.add(beacon);

    const scale = snap.category === 'civilian' ? 1.15 : snap.category === 'patrol' ? 0.95 : 1.05;
    aircraft.scale.setScalar(scale);

    return aircraft;
  }

  private disposeModelAccent(model: THREE.Group): void {
    model.traverse((obj) => {
      if (!(obj instanceof THREE.Mesh)) return;
      const mat = obj.material;
      if (mat instanceof THREE.Material && mat.userData.perAircraft) {
        mat.dispose();
      }
    });
  }
}
