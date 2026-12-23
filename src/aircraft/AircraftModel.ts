import * as THREE from 'three';

/**
 * FX-01 Wraith â€” original fictional near-future naval aircraft.
 * Local axes: +Y up, -Z forward, +X right.
 * Geometry is visual only; aerodynamic behaviour remains in the flight model.
 */
export const AIRCRAFT_GEAR_HEIGHT = 1.47;
/** Backward-compatible alias used by existing physics tests and callers. */
export const PLACEHOLDER_GEAR_HEIGHT = AIRCRAFT_GEAR_HEIGHT;

export interface AircraftContactPoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export const AIRCRAFT_GROUND_CONTACT_POINTS: readonly AircraftContactPoint[] = [
  { x: -1.35, y: -1.47, z: -0.8 },
  { x: 1.35, y: -1.47, z: -0.8 },
  { x: 0, y: -1.4, z: -3.15 },
  { x: 0, y: -0.38, z: 4.7 },
  { x: -7.15, y: 0.08, z: 2.7 },
  { x: 7.15, y: 0.08, z: 2.7 },
  { x: 0, y: 1.18, z: -1.15 },
];

function material(color: number, roughness: number, metalness: number): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness });
}

function addMesh<T extends THREE.BufferGeometry>(
  parent: THREE.Object3D,
  geometry: T,
  mat: THREE.Material,
  position: THREE.Vector3,
  name: string,
): THREE.Mesh<T, THREE.Material> {
  const mesh = new THREE.Mesh(geometry, mat);
  mesh.position.copy(position);
  mesh.name = name;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

interface FuselageStation {
  z: number;
  halfWidth: number;
  halfHeight: number;
}

/** A smooth elliptical loft gives the body a blended, non-cylindrical profile. */
function createFuselageGeometry(): THREE.BufferGeometry {
  const stations: FuselageStation[] = [
    { z: -6.85, halfWidth: 0.035, halfHeight: 0.045 },
    { z: -6.15, halfWidth: 0.17, halfHeight: 0.12 },
    { z: -5.2, halfWidth: 0.34, halfHeight: 0.21 },
    { z: -4.0, halfWidth: 0.62, halfHeight: 0.32 },
    { z: -2.4, halfWidth: 0.88, halfHeight: 0.40 },
    { z: -0.2, halfWidth: 1.08, halfHeight: 0.46 },
    { z: 1.8, halfWidth: 1.12, halfHeight: 0.42 },
    { z: 3.5, halfWidth: 0.98, halfHeight: 0.34 },
    { z: 4.8, halfWidth: 0.76, halfHeight: 0.27 },
    { z: 5.35, halfWidth: 0.55, halfHeight: 0.22 },
  ];
  const radialSegments = 32;
  const vertices: number[] = [];
  const indices: number[] = [];

  for (const station of stations) {
    for (let j = 0; j <= radialSegments; j++) {
      const angle = (j / radialSegments) * Math.PI * 2;
      vertices.push(
        Math.cos(angle) * station.halfWidth,
        Math.sin(angle) * station.halfHeight,
        station.z,
      );
    }
  }

  for (let i = 0; i < stations.length - 1; i++) {
    for (let j = 0; j < radialSegments; j++) {
      const a = i * (radialSegments + 1) + j;
      const b = a + radialSegments + 1;
      indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

interface WingPoint {
  x: number;
  leadingZ: number;
  trailingZ: number;
}

/**
 * Builds a thick, cambered half-wing from spanwise stations.
 * The left and right halves are mirrored from one shared definition.
 */
function createWingGeometry(side: -1 | 1): THREE.BufferGeometry {
  const stations: WingPoint[] = [
    { x: 0.62, leadingZ: -4.05, trailingZ: 4.15 },
    { x: 1.65, leadingZ: -3.95, trailingZ: 4.00 },
    { x: 3.25, leadingZ: -2.75, trailingZ: 3.78 },
    { x: 5.15, leadingZ: -0.95, trailingZ: 3.42 },
    { x: 7.25, leadingZ: 1.15, trailingZ: 2.98 },
  ];
  const spanSteps = 24;
  const chordSteps = 18;
  const vertices: number[] = [];
  const indices: number[] = [];

  const pointAt = (spanT: number, chordT: number, upper: boolean): THREE.Vector3 => {
    const scaled = spanT * (stations.length - 1);
    const index = Math.min(Math.floor(scaled), stations.length - 2);
    const local = scaled - index;
    const a = stations[index];
    const b = stations[index + 1];
    const xAbs = THREE.MathUtils.lerp(a.x, b.x, local);
    const leading = THREE.MathUtils.lerp(a.leadingZ, b.leadingZ, local);
    const trailing = THREE.MathUtils.lerp(a.trailingZ, b.trailingZ, local);
    const chord = trailing - leading;
    const thickness = 0.115 * chord * (
      0.2969 * Math.sqrt(Math.max(chordT, 0.0001))
      - 0.1260 * chordT
      - 0.3516 * chordT * chordT
      + 0.2843 * chordT ** 3
      - 0.1015 * chordT ** 4
    );
    const camber = 0.018 * chord * Math.sin(Math.PI * chordT);
    return new THREE.Vector3(
      side * xAbs,
      0.015 + camber + (upper ? thickness : -thickness),
      THREE.MathUtils.lerp(leading, trailing, chordT),
    );
  };

  // Upper and lower surfaces share a grid so the wing has real thickness.
  const surfaceVertexCount = (spanSteps + 1) * (chordSteps + 1);
  for (const upper of [true, false]) {
    for (let i = 0; i <= spanSteps; i++) {
      for (let j = 0; j <= chordSteps; j++) {
        const point = pointAt(i / spanSteps, j / chordSteps, upper);
        vertices.push(point.x, point.y, point.z);
      }
    }
  }

  for (let surface = 0; surface < 2; surface++) {
    const offset = surface * surfaceVertexCount;
    for (let i = 0; i < spanSteps; i++) {
      for (let j = 0; j < chordSteps; j++) {
        const a = offset + i * (chordSteps + 1) + j;
        const b = a + chordSteps + 1;
        if ((surface === 0) === (side === 1)) {
          indices.push(a, b, a + 1, a + 1, b, b + 1);
        } else {
          indices.push(a, a + 1, b, a + 1, b + 1, b);
        }
      }
    }
  }

  // Close the leading and trailing edges with narrow strips.
  for (const chordIndex of [0, chordSteps]) {
    for (let i = 0; i < spanSteps; i++) {
      const upperA = i * (chordSteps + 1) + chordIndex;
      const upperB = (i + 1) * (chordSteps + 1) + chordIndex;
      const lowerA = surfaceVertexCount + upperA;
      const lowerB = surfaceVertexCount + upperB;
      indices.push(upperA, lowerA, upperB, upperB, lowerA, lowerB);
    }
  }

  // Close the root and wingtip so the mesh reads as a solid airframe.
  for (const spanIndex of [0, spanSteps]) {
    for (let j = 0; j < chordSteps; j++) {
      const upperA = spanIndex * (chordSteps + 1) + j;
      const upperB = upperA + 1;
      const lowerA = surfaceVertexCount + upperA;
      const lowerB = surfaceVertexCount + upperB;
      indices.push(upperA, upperB, lowerA, upperB, lowerB, lowerA);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function addPanelLine(
  parent: THREE.Object3D,
  points: THREE.Vector3[],
  color: number,
  name: string,
): void {
  const geometry = new THREE.BufferGeometry().setFromPoints(points);
  const line = new THREE.Line(
    geometry,
    new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.72 }),
  );
  line.name = name;
  parent.add(line);
}

function createWingDetails(aircraft: THREE.Group, side: -1 | 1, panelLine: number): void {
  const sign = side;
  // Subtle spanwise panel breaks and service-panel outlines.
  for (const xAbs of [2.35, 4.25, 5.95]) {
    const t = (xAbs - 0.62) / (7.25 - 0.62);
    const z = THREE.MathUtils.lerp(-3.95, 1.15, t);
    addPanelLine(
      aircraft,
      [
        new THREE.Vector3(sign * xAbs, 0.075, z),
        new THREE.Vector3(sign * (xAbs + 0.08), 0.075, z + 1.75 - t * 0.55),
      ],
      panelLine,
      `wing-panel-line-${side}-${xAbs}`,
    );
  }

  const servicePanel = addMesh(
    aircraft,
    new THREE.BoxGeometry(0.9, 0.018, 0.52),
    material(0x46545a, 0.72, 0.45),
    new THREE.Vector3(sign * 3.55, 0.082, 1.12),
    `wing-service-panel-${side}`,
  );
  servicePanel.rotation.y = sign * -0.12;
}

function createControlSurface(
  aircraft: THREE.Group,
  side: -1 | 1,
  name: string,
  x: number,
  z: number,
  width: number,
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.name = name;
  pivot.position.set(side * x, 0.045, z);
  aircraft.add(pivot);

  const surface = addMesh(
    pivot,
    new THREE.BoxGeometry(width, 0.075, 0.72),
    material(0x303b41, 0.55, 0.68),
    new THREE.Vector3(0, 0, 0.32),
    `${name}-surface`,
  );
  surface.rotation.y = side * -0.08;

  addMesh(
    pivot,
    new THREE.BoxGeometry(width * 0.82, 0.012, 0.035),
    material(0x829097, 0.48, 0.72),
    new THREE.Vector3(0, 0.044, 0.56),
    `${name}-hinge-line`,
  );
  return pivot;
}

function createEngine(
  aircraft: THREE.Group,
  side: -1 | 1,
  panel: THREE.Material,
  exhaust: THREE.MeshStandardMaterial,
): void {
  const x = side * 0.91;
  const engine = new THREE.Group();
  engine.name = `engine-${side}`;
  engine.position.set(x, -0.12, 2.0);
  aircraft.add(engine);

  const nacelle = addMesh(
    engine,
    new THREE.CylinderGeometry(0.48, 0.58, 3.35, 28, 2),
    panel,
    new THREE.Vector3(0, 0, 0),
    `engine-nacelle-${side}`,
  );
  nacelle.rotation.x = Math.PI / 2;

  const collar = addMesh(
    engine,
    new THREE.CylinderGeometry(0.43, 0.49, 0.28, 28),
    material(0x66747a, 0.42, 0.78),
    new THREE.Vector3(0, 0, 1.68),
    `engine-exhaust-collar-${side}`,
  );
  collar.rotation.x = Math.PI / 2;

  const exhaustMesh = addMesh(
    engine,
    new THREE.CylinderGeometry(0.34, 0.40, 0.24, 28),
    exhaust,
    new THREE.Vector3(0, 0, 1.88),
    `engine-exhaust-${side}`,
  );
  exhaustMesh.rotation.x = Math.PI / 2;

  const inner = addMesh(
    engine,
    new THREE.CylinderGeometry(0.24, 0.29, 0.035, 24),
    new THREE.MeshBasicMaterial({ color: 0x18232a }),
    new THREE.Vector3(0, 0, 2.02),
    `engine-exhaust-inner-${side}`,
  );
  inner.rotation.x = Math.PI / 2;

  const glow = addMesh(
    engine,
    new THREE.ConeGeometry(0.22, 0.95, 20, 1, true),
    new THREE.MeshBasicMaterial({
      color: 0xff8a2b,
      transparent: true,
      opacity: 0.16,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
    new THREE.Vector3(0, 0, 2.42),
    `engine-glow-${side}`,
  );
  glow.rotation.x = Math.PI / 2;
  glow.scale.set(1, 0.55, 1);
}

function createLandingGear(aircraft: THREE.Group): void {
  const gearMaterial = material(0x9aa6aa, 0.34, 0.82);
  const darkMetal = material(0x3a454a, 0.52, 0.76);
  const rubber = material(0x111518, 0.92, 0.02);

  const wheelAssembly = (name: string, x: number, z: number, radius: number): void => {
    const assembly = new THREE.Group();
    assembly.name = name;
    assembly.position.set(x, -0.92, z);
    aircraft.add(assembly);

    const strut = addMesh(
      assembly,
      new THREE.CylinderGeometry(0.055, 0.075, 0.72, 10),
      gearMaterial,
      new THREE.Vector3(0, -0.23, 0),
      `${name}-strut`,
    );
    strut.rotation.z = x === 0 ? 0 : Math.sign(x) * 0.12;

    const fork = addMesh(
      assembly,
      new THREE.BoxGeometry(0.12, 0.12, 0.42),
      darkMetal,
      new THREE.Vector3(0, -0.57, 0),
      `${name}-fork`,
    );

    const wheel = addMesh(
      assembly,
      new THREE.CylinderGeometry(radius, radius, 0.19, 24),
      rubber,
      new THREE.Vector3(0, -0.61, 0),
      `${name}-wheel`,
    );
    wheel.rotation.z = Math.PI / 2;

    const hub = addMesh(
      assembly,
      new THREE.CylinderGeometry(radius * 0.43, radius * 0.43, 0.205, 20),
      gearMaterial,
      new THREE.Vector3(0, -0.61, 0),
      `${name}-hub`,
    );
    hub.rotation.z = Math.PI / 2;
    void fork;
  };

  wheelAssembly('main-gear-left', -1.35, -0.8, 0.32);
  wheelAssembly('main-gear-right', 1.35, -0.8, 0.32);
  wheelAssembly('nose-gear', 0, -3.15, 0.24);

  // Closed gear doors remain visible as separate components for later animation.
  for (const side of [-1, 1] as const) {
    const door = addMesh(
      aircraft,
      new THREE.BoxGeometry(0.76, 0.045, 1.22),
      material(0x46535a, 0.62, 0.64),
      new THREE.Vector3(side * 1.36, -0.42, -0.78),
      `main-gear-door-${side}`,
    );
    door.rotation.z = side * 0.08;
  }
  addMesh(
    aircraft,
    new THREE.BoxGeometry(0.42, 0.04, 0.92),
    material(0x46535a, 0.62, 0.64),
    new THREE.Vector3(0, -0.40, -3.12),
    'nose-gear-door',
  );
}

export function createAerospaceAircraft(): THREE.Group {
  const aircraft = new THREE.Group();
  aircraft.name = 'aurel-fx01-wraith';

  const airframe = material(0x56636a, 0.48, 0.72);
  const upperPanel = material(0x3b484f, 0.56, 0.68);
  const darkPanel = material(0x202a30, 0.62, 0.58);
  const trim = material(0x879398, 0.42, 0.74);
  const canopyMaterial = new THREE.MeshPhysicalMaterial({
    color: 0x16394d,
    roughness: 0.12,
    metalness: 0.28,
    clearcoat: 1,
    clearcoatRoughness: 0.08,
    transmission: 0.12,
    transparent: true,
    opacity: 0.94,
  });
  const exhaustMaterial = new THREE.MeshStandardMaterial({
    color: 0x303b42,
    emissive: 0x174b69,
    emissiveIntensity: 0.18,
    metalness: 0.78,
    roughness: 0.3,
  });

  // Blended central body and broad, thick flying-wing planform.
  addMesh(
    aircraft,
    createFuselageGeometry(),
    airframe,
    new THREE.Vector3(0, 0, 0),
    'fuselage',
  );

  for (const side of [-1, 1] as const) {
    const wing = addMesh(
      aircraft,
      createWingGeometry(side),
      airframe,
      new THREE.Vector3(0, 0, 0),
      `main-wing-${side}`,
    );
    wing.material.side = THREE.DoubleSide;
    createWingDetails(aircraft, side, 0x26343b);
    createEngine(aircraft, side, darkPanel, exhaustMaterial);
  }

  // Low-profile cockpit with a dark, elongated canopy and metallic sill.
  const canopy = addMesh(
    aircraft,
    new THREE.SphereGeometry(1, 32, 20),
    canopyMaterial,
    new THREE.Vector3(0, 0.49, -2.25),
    'cockpit-canopy',
  );
  canopy.scale.set(0.57, 0.39, 1.48);

  const canopySill = addMesh(
    aircraft,
    new THREE.TorusGeometry(0.58, 0.045, 8, 40),
    trim,
    new THREE.Vector3(0, 0.47, -2.25),
    'canopy-sill',
  );
  canopySill.scale.set(1, 0.72, 2.42);
  canopySill.rotation.x = Math.PI / 2;

  // Small dorsal spine and service access details.
  const spine = addMesh(
    aircraft,
    new THREE.BoxGeometry(0.62, 0.16, 2.15),
    upperPanel,
    new THREE.Vector3(0, 0.43, 1.75),
    'dorsal-spine',
  );
  spine.rotation.x = -0.035;

  for (const side of [-1, 1] as const) {
    // No vertical tail fins: the aircraft retains a clean flying-wing silhouette.
    createControlSurface(aircraft, side, `elevon-${side}`, 4.55, 2.56, 1.55);

    const navigationLight = addMesh(
      aircraft,
      new THREE.SphereGeometry(0.09, 12, 8),
      new THREE.MeshBasicMaterial({
        color: side === 1 ? 0x4fc4ff : 0xff5148,
      }),
      new THREE.Vector3(side * 7.08, 0.13, 2.08),
      `navigation-light-${side}`,
    );
    navigationLight.scale.set(1, 0.65, 1.35);

    const wingtipCap = addMesh(
      aircraft,
      new THREE.BoxGeometry(0.22, 0.11, 0.72),
      upperPanel,
      new THREE.Vector3(side * 7.12, 0.045, 2.22),
      `wingtip-cap-${side}`,
    );
    wingtipCap.rotation.y = side * -0.12;
  }

  // Restrained panel accents along the forward body.
  addMesh(
    aircraft,
    new THREE.BoxGeometry(0.055, 0.018, 2.8),
    trim,
    new THREE.Vector3(0, 0.405, -4.15),
    'nose-center-seam',
  );

  // Fictional AUREL identification marks, represented as small geometry rather than text.
  const insigniaMaterial = material(0xa7b6bc, 0.5, 0.55);
  for (const side of [-1, 1] as const) {
    const insignia = addMesh(
      aircraft,
      new THREE.BoxGeometry(0.48, 0.018, 0.26),
      insigniaMaterial,
      new THREE.Vector3(side * 2.55, 0.095, 0.85),
      `aurel-insignia-${side}`,
    );
    insignia.rotation.y = side * -0.18;
  }

  createLandingGear(aircraft);

  // Ensure the hierarchy is easy to inspect in browser devtools and future animation code.
  aircraft.userData.designation = 'AUREL FX-01 Wraith';
  aircraft.userData.manufacturer = 'AUREL Aerospace';
  aircraft.userData.configuration = 'fictional flying-wing demonstrator';

  return aircraft;
}
