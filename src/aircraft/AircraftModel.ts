import * as THREE from 'three';

export const PLACEHOLDER_GEAR_HEIGHT = 1.38;

function addStrut(
  parent: THREE.Group,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius = 0.045,
  material?: THREE.Material,
): void {
  const direction = new THREE.Vector3().subVectors(end, start);
  const length = direction.length();

  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, length, 8),
    material,
  );

  mesh.position.copy(start).add(end).multiplyScalar(0.5);
  mesh.quaternion.setFromUnitVectors(
    new THREE.Vector3(0, 1, 0),
    direction.normalize(),
  );

  parent.add(mesh);
}

function addWheel(
  parent: THREE.Group,
  position: THREE.Vector3,
  radius: number,
  material: THREE.Material,
): void {
  const wheel = new THREE.Mesh(
    new THREE.CylinderGeometry(radius, radius, 0.18, 16),
    material,
  );

  wheel.rotation.z = Math.PI / 2;
  wheel.position.copy(position);
  parent.add(wheel);
}

export function createPlaceholderAircraft(): THREE.Group {
  const aircraft = new THREE.Group();
  aircraft.name = 'placeholder-aircraft';

  const white = new THREE.MeshStandardMaterial({
    color: 0xe8edf2,
    roughness: 0.65,
  });

  const wingWhite = new THREE.MeshStandardMaterial({
    color: 0xf5f5f0,
    roughness: 0.7,
  });

  const red = new THREE.MeshStandardMaterial({
    color: 0xc62828,
    roughness: 0.55,
  });

  const glass = new THREE.MeshStandardMaterial({
    color: 0x244b63,
    metalness: 0.25,
    roughness: 0.2,
  });

  const darkMetal = new THREE.MeshStandardMaterial({
    color: 0x30343b,
    metalness: 0.65,
    roughness: 0.35,
  });

  const gearGrey = new THREE.MeshStandardMaterial({
    color: 0x9da3a8,
    metalness: 0.7,
    roughness: 0.35,
  });

  const rubber = new THREE.MeshStandardMaterial({
    color: 0x171717,
    roughness: 0.95,
  });

  // Main fuselage
  const fuselage = new THREE.Mesh(
    new THREE.CylinderGeometry(0.2, 0.55, 6.4, 16),
    white,
  );

  fuselage.rotation.x = Math.PI / 2;
  fuselage.position.z = 0.6;
  aircraft.add(fuselage);

  // Engine cowling
  const cowling = new THREE.Mesh(
    new THREE.CylinderGeometry(0.55, 0.55, 1.1, 16),
    red,
  );

  cowling.rotation.x = Math.PI / 2;
  cowling.position.z = -3.15;
  aircraft.add(cowling);

  // Nose spinner
  const spinner = new THREE.Mesh(
    new THREE.ConeGeometry(0.2, 0.5, 12),
    darkMetal,
  );

  spinner.rotation.x = -Math.PI / 2;
  spinner.position.z = -3.95;
  aircraft.add(spinner);

  // Propeller
  const propeller = new THREE.Group();
  propeller.name = 'propeller';
  propeller.position.z = -3.85;

  const propellerBlade = new THREE.Mesh(
    new THREE.BoxGeometry(0.16, 2.0, 0.05),
    darkMetal,
  );

  propeller.add(propellerBlade);
  aircraft.add(propeller);

  // Cockpit canopy
  const canopy = new THREE.Mesh(
    new THREE.SphereGeometry(1, 16, 12),
    glass,
  );

  canopy.scale.set(0.48, 0.42, 1.05);
  canopy.position.set(0, 0.48, -0.85);
  aircraft.add(canopy);

  // Main high wing
  const wing = new THREE.Mesh(
    new THREE.BoxGeometry(10.8, 0.12, 1.6),
    wingWhite,
  );

  wing.position.set(0, 0.65, -0.5);
  aircraft.add(wing);

  // Wing struts
  for (const side of [-1, 1]) {
    addStrut(
      aircraft,
      new THREE.Vector3(side * 1.1, 0.05, 0.15),
      new THREE.Vector3(side * 3.8, 0.62, -0.45),
      0.045,
      gearGrey,
    );
  }

  // Horizontal stabilizer
  const horizontalTail = new THREE.Mesh(
    new THREE.BoxGeometry(3.2, 0.1, 0.85),
    wingWhite,
  );

  horizontalTail.position.set(0, 0.25, 3.25);
  aircraft.add(horizontalTail);

  // Vertical stabilizer
  const verticalTail = new THREE.Mesh(
    new THREE.BoxGeometry(0.12, 1.15, 0.95),
    red,
  );

  verticalTail.position.set(0, 0.78, 3.25);
  aircraft.add(verticalTail);

  // Landing gear
  for (const side of [-1, 1]) {
    addStrut(
      aircraft,
      new THREE.Vector3(side * 0.35, -0.15, -0.85),
      new THREE.Vector3(side * 1.05, -1.05, -0.55),
      0.065,
      gearGrey,
    );

    addWheel(
      aircraft,
      new THREE.Vector3(side * 1.05, -1.15, -0.55),
      0.32,
      rubber,
    );
  }

  // Nose landing gear
  addStrut(
    aircraft,
    new THREE.Vector3(0, -0.15, -2.8),
    new THREE.Vector3(0, -1.05, -2.95),
    0.06,
    gearGrey,
  );

  addWheel(
    aircraft,
    new THREE.Vector3(0, -1.15, -2.95),
    0.25,
    rubber,
  );

  // Small wingtip details
  for (const side of [-1, 1]) {
    const tip = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, 0.14, 0.35),
      red,
    );

    tip.position.set(side * 5.35, 0.65, -0.5);
    aircraft.add(tip);
  }

  return aircraft;
}