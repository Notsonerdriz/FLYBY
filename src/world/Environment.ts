import * as THREE from 'three';
import { CARRIER_DECK_SURFACE_HEIGHT } from './carrierLayout';
import { Ocean, sampleOceanHeight } from './Ocean';
import { addAirfieldsToScene } from './airfields/AirfieldRenderer';
import {
  CloudDensity,
  TIME_OF_DAY_PRESETS,
  TimeOfDay,
} from './timeOfDay';

const HORIZON_COLOR = 0x9bc8d9;
const ZENITH_COLOR = 0x183c60;
const BOTTOM_COLOR = 0x3b677c;
const AIR_FOG_NEAR = 1800;
const AIR_FOG_FAR = 10500;
const SKY_RADIUS = 15000;

const UNDERWATER_SHALLOW_HORIZON = 0x0e586e;
const UNDERWATER_DEEP_HORIZON = 0x032030;
const UNDERWATER_SHALLOW_TOP = 0x1d7c91;
const UNDERWATER_DEEP_TOP = 0x073347;
const UNDERWATER_SHALLOW_BOTTOM = 0x052a3b;
const UNDERWATER_DEEP_BOTTOM = 0x02121d;
const UNDERWATER_SHALLOW_FOG_NEAR = 2;
const UNDERWATER_SHALLOW_FOG_FAR = 125;
const UNDERWATER_DEEP_FOG_NEAR = 0.5;
const UNDERWATER_DEEP_FOG_FAR = 58;

const SKY_VERTEX_SHADER = `
  varying vec3 vDirection;
  void main() {
    vDirection = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT_SHADER = `
  uniform vec3 topColor;
  uniform vec3 horizonColor;
  uniform vec3 bottomColor;
  varying vec3 vDirection;
  void main() {
    vec3 color;
    if (vDirection.y >= 0.0) {
      float blend = pow(clamp(vDirection.y, 0.0, 1.0), 0.58);
      color = mix(horizonColor, topColor, blend);
    } else {
      float blend = pow(clamp(-vDirection.y, 0.0, 1.0), 0.52);
      color = mix(horizonColor, bottomColor, blend);
    }
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
  }
`;

interface CloudLayerConfig {
  readonly count: number;
  readonly minAltitude: number;
  readonly maxAltitude: number;
  readonly spread: number;
  readonly minWidth: number;
  readonly maxWidth: number;
  readonly minHeight: number;
  readonly maxHeight: number;
  readonly opacity: number;
  readonly seedOffset: number;
}

interface CloudMaterialEntry {
  readonly material: THREE.SpriteMaterial;
  readonly baseOpacity: number;
}

function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createCloudTexture(variant: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Unable to create cloud texture canvas');

  const rand = createSeededRandom(9137 + variant * 4999);

  const drawSoftLobe = (
    x: number,
    y: number,
    radiusX: number,
    radiusY: number,
    r: number,
    g: number,
    b: number,
    opacity: number,
    rotation = 0,
  ): void => {
    context.save();
    context.translate(x, y);
    if (rotation !== 0) context.rotate(rotation);
    context.scale(radiusX, radiusY);
    const gradient = context.createRadialGradient(0, -0.06, 0.04, 0, 0, 1);
    gradient.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${opacity})`);
    gradient.addColorStop(0.38, `rgba(${r}, ${g}, ${b}, ${opacity * 0.78})`);
    gradient.addColorStop(0.7, `rgba(${r}, ${g}, ${b}, ${opacity * 0.28})`);
    gradient.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
    context.fillStyle = gradient;
    context.fillRect(-1, -1, 2, 2);
    context.restore();
  };

  const baseY = 170 + (rand() - 0.5) * 14;
  const spanX = 165 + rand() * 35;

  // Soft cool-grey shadow base typical of cumulus clouds.
  for (let i = 0; i < 12; i += 1) {
    const t = (i / 11) * 2 - 1;
    const x = 256 + t * spanX * (0.85 + rand() * 0.18);
    const y = baseY + (rand() - 0.4) * 18;
    const rx = 52 + rand() * 48;
    const ry = 22 + rand() * 18;
    drawSoftLobe(x, y, rx, ry, 182, 200, 214, 0.16 + rand() * 0.1, (rand() - 0.5) * 0.2);
  }

  // Broad feathered body lobes to break up silhouettes.
  for (let i = 0; i < 22; i += 1) {
    const t = (rand() - 0.5) * 2;
    const envelope = Math.max(0.18, 1 - t * t * 0.92);
    const x = 256 + t * spanX * 0.95;
    const y = baseY - 12 - rand() * 68 * envelope;
    const rx = 44 + rand() * 58;
    const ry = 28 + rand() * 34;
    const shade = Math.round(230 + (baseY - y) * 0.28);
    const r = Math.min(255, shade - 4);
    const g = Math.min(255, shade);
    const b = Math.min(255, shade + 6);
    drawSoftLobe(x, y, rx, ry, r, g, b, 0.26 + rand() * 0.2, (rand() - 0.5) * 0.45);
  }

  // Bright sunlit cumulus crown puffs with gentle organic irregularity.
  const towerOffset = (variant - 1) * 34;
  for (let i = 0; i < 26; i += 1) {
    const u = rand() * 2 - 1;
    const peak = Math.exp(-Math.pow((u - towerOffset / 220) * 1.45, 2));
    const x = 256 + u * (spanX * 0.88);
    const y = baseY - 26 - peak * (72 + rand() * 46) - rand() * 20;
    const rx = 28 + rand() * 46;
    const ry = 22 + rand() * 34;
    drawSoftLobe(x, y, rx, ry, 255, 255, 253, 0.28 + rand() * 0.24, (rand() - 0.5) * 0.6);
  }

  // Fine bright wisp highlights near the upper sunlit edge.
  for (let i = 0; i < 14; i += 1) {
    const u = (rand() - 0.5) * 1.5;
    const peak = Math.exp(-u * u * 2.2);
    const x = 256 + u * spanX * 0.78 + towerOffset * 0.6;
    const y = baseY - 48 - peak * (68 + rand() * 34);
    drawSoftLobe(
      x,
      y,
      18 + rand() * 28,
      14 + rand() * 20,
      255,
      255,
      255,
      0.32 + rand() * 0.22,
      (rand() - 0.5) * 0.5,
    );
  }

  // Subtle horizontal edge fade so sprite borders are never visible.
  context.globalCompositeOperation = 'destination-in';
  const mask = context.createRadialGradient(256, 134, 48, 256, 134, 248);
  mask.addColorStop(0, 'rgba(255, 255, 255, 1)');
  mask.addColorStop(0.76, 'rgba(255, 255, 255, 0.92)');
  mask.addColorStop(1, 'rgba(255, 255, 255, 0)');
  context.fillStyle = mask;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.globalCompositeOperation = 'source-over';

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  return texture;
}

const CLOUD_LAYERS: readonly CloudLayerConfig[] = [
  {
    count: 44,
    minAltitude: 850,
    maxAltitude: 1250,
    spread: 14000,
    minWidth: 460,
    maxWidth: 880,
    minHeight: 155,
    maxHeight: 270,
    opacity: 0.9,
    seedOffset: 101,
  },
  {
    count: 48,
    minAltitude: 1450,
    maxAltitude: 2050,
    spread: 19000,
    minWidth: 700,
    maxWidth: 1280,
    minHeight: 220,
    maxHeight: 370,
    opacity: 0.82,
    seedOffset: 202,
  },
  {
    count: 42,
    minAltitude: 2350,
    maxAltitude: 3250,
    spread: 24000,
    minWidth: 980,
    maxWidth: 1800,
    minHeight: 200,
    maxHeight: 350,
    opacity: 0.58,
    seedOffset: 303,
  },
  {
    count: 34,
    minAltitude: 3800,
    maxAltitude: 4900,
    spread: 28000,
    minWidth: 1450,
    maxWidth: 2600,
    minHeight: 110,
    maxHeight: 195,
    opacity: 0.36,
    seedOffset: 404,
  },
];

function addCloudLayers(
  scene: THREE.Scene,
): { group: THREE.Group; materials: CloudMaterialEntry[] } {
  const group = new THREE.Group();
  group.name = 'cloud-layers';
  scene.add(group);

  const textures = [
    createCloudTexture(0),
    createCloudTexture(1),
    createCloudTexture(2),
    createCloudTexture(3),
  ];

  const materials: CloudMaterialEntry[] = [];

  for (let layerIndex = 0; layerIndex < CLOUD_LAYERS.length; layerIndex += 1) {
    const layer = CLOUD_LAYERS[layerIndex];
    const rand = createSeededRandom(4409 + layer.seedOffset * 73);
    const layerMaterials = textures.map((texture) => {
      const material = new THREE.SpriteMaterial({
        map: texture,
        color: 0xffffff,
        transparent: true,
        opacity: layer.opacity,
        depthWrite: false,
        fog: true,
      });
      materials.push({ material, baseOpacity: layer.opacity });
      return material;
    });

    const halfSpread = layer.spread * 0.5;
    for (let index = 0; index < layer.count; index += 1) {
      const material = layerMaterials[(index + layerIndex) % layerMaterials.length];
      const sprite = new THREE.Sprite(material);
      sprite.name = `soft-white-cumulus-L${layerIndex + 1}-${index + 1}`;
      const x = (rand() * 2 - 1) * halfSpread;
      const z = (rand() * 2 - 1) * halfSpread;
      const y = THREE.MathUtils.lerp(layer.minAltitude, layer.maxAltitude, rand());
      const width = THREE.MathUtils.lerp(layer.minWidth, layer.maxWidth, rand());
      const height = THREE.MathUtils.lerp(layer.minHeight, layer.maxHeight, rand());
      sprite.position.set(x, y, z);
      sprite.scale.set(width, height, 1);
      sprite.userData.cloudSparseKeep = layerIndex < 2 && index % 2 === 0;
      group.add(sprite);
    }
  }

  return { group, materials };
}

function addBox(
  parent: THREE.Object3D,
  name: string,
  size: THREE.Vector3,
  position: THREE.Vector3,
  material: THREE.Material,
): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.BoxGeometry(size.x, size.y, size.z),
    material,
  );
  mesh.name = name;
  mesh.position.copy(position);
  parent.add(mesh);
  return mesh;
}

function addDeckLine(
  parent: THREE.Group,
  x: number,
  z: number,
  width: number,
  length: number,
  color: number,
  y = CARRIER_DECK_SURFACE_HEIGHT + 0.035,
  rotation = 0,
): void {
  const line = new THREE.Mesh(
    new THREE.BoxGeometry(width, 0.035, length),
    new THREE.MeshBasicMaterial({ color }),
  );
  line.name = 'carrier-deck-marking';
  line.position.set(x, y, z);
  line.rotation.y = rotation;
  parent.add(line);
}

function createHullGeometry(): THREE.BufferGeometry {
  const stations = [
    { z: -450, top: 1.5, bottom: 1.0 },
    { z: -420, top: 22, bottom: 15 },
    { z: -360, top: 48, bottom: 36 },
    { z: -250, top: 61, bottom: 45 },
    { z: 0, top: 63, bottom: 46 },
    { z: 250, top: 61, bottom: 45 },
    { z: 360, top: 48, bottom: 36 },
    { z: 420, top: 22, bottom: 15 },
    { z: 450, top: 1.5, bottom: 1.0 },
  ];
  const vertices: number[] = [];
  const indices: number[] = [];
  const topY = 11.5;
  const keelY = -8.5;

  for (const station of stations) {
    vertices.push(
      -station.top, topY, station.z,
      station.top, topY, station.z,
      -station.bottom, keelY, station.z,
      station.bottom, keelY, station.z,
    );
  }

  for (let i = 0; i < stations.length - 1; i++) {
    const a = i * 4;
    const b = (i + 1) * 4;
    // Port side, starboard side, and keel.
    indices.push(a, a + 2, b, b, a + 2, b + 2);
    indices.push(a + 1, b + 1, a + 3, b + 1, b + 3, a + 3);
    indices.push(a + 2, a + 3, b + 2, a + 3, b + 3, b + 2);
  }

  // Close the bow and stern.
  indices.push(0, 1, 2, 1, 3, 2);
  const last = (stations.length - 1) * 4;
  indices.push(last, last + 2, last + 1, last + 1, last + 2, last + 3);

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

function createDeckGeometry(): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-60, 450);
  shape.lineTo(-75, 385);
  shape.lineTo(-75, -450);
  shape.lineTo(75, -450);
  shape.lineTo(75, 385);
  shape.lineTo(60, 450);
  shape.closePath();

  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth: 3,
    bevelEnabled: false,
    curveSegments: 2,
  });
  // Shape Y becomes world -Z; extrusion becomes world +Y.
  geometry.rotateX(-Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
}

function createCarrier(): THREE.Group {
  const carrier = new THREE.Group();
  carrier.name = 'flyby-fictional-carrier';

  const hullMaterial = new THREE.MeshStandardMaterial({
    color: 0x35434b, roughness: 0.82, metalness: 0.28,
  });
  const deckMaterial = new THREE.MeshStandardMaterial({
    color: 0x343b40, roughness: 0.92, metalness: 0.12,
  });
  const structureMaterial = new THREE.MeshStandardMaterial({
    color: 0x68757b, roughness: 0.72, metalness: 0.32,
  });
  const darkMaterial = new THREE.MeshStandardMaterial({
    color: 0x202a30, roughness: 0.78, metalness: 0.25,
  });
  const windowMaterial = new THREE.MeshStandardMaterial({
    color: 0x102b3a, roughness: 0.22, metalness: 0.55,
    emissive: 0x071923, emissiveIntensity: 0.35,
  });

  const hull = new THREE.Mesh(createHullGeometry(), hullMaterial);
  hull.name = 'carrier-tapered-hull';
  carrier.add(hull);

  const deck = new THREE.Mesh(createDeckGeometry(), deckMaterial);
  deck.name = 'carrier-flight-deck';
  deck.position.y = CARRIER_DECK_SURFACE_HEIGHT - 3;
  carrier.add(deck);

  // Hull side bands and repeated portholes create scale cues.
  for (const side of [-1, 1]) {
    addBox(
      carrier,
      `hull-side-band-${side}`,
      new THREE.Vector3(0.5, 0.75, 700),
      new THREE.Vector3(side * 49, 2.4, 0),
      darkMaterial,
    );
    const portholeGeometry = new THREE.BoxGeometry(0.25, 0.48, 0.8);
    const portholeMaterial = new THREE.MeshBasicMaterial({ color: 0x8da8b1 });
    for (let z = -320; z <= 320; z += 28) {
      const porthole = new THREE.Mesh(portholeGeometry, portholeMaterial);
      porthole.position.set(side * 49.28, 5.2, z);
      carrier.add(porthole);
    }
  }

  // Island: stacked bridge levels, window bands, platforms and mast.
  const island = new THREE.Group();
  island.name = 'carrier-island';
  island.position.set(43, 0, -82);
  carrier.add(island);

  addBox(island, 'island-lower-block',
    new THREE.Vector3(22, 17, 42), new THREE.Vector3(0, 24.5, 0), structureMaterial);
  addBox(island, 'island-bridge',
    new THREE.Vector3(25, 6, 27), new THREE.Vector3(0, 35.5, 0),
    new THREE.MeshStandardMaterial({ color: 0x8c9a9e, roughness: 0.48, metalness: 0.35 }));
  addBox(island, 'island-window-band',
    new THREE.Vector3(25.2, 2.1, 27.2), new THREE.Vector3(0, 35.4, 0), windowMaterial);
  addBox(island, 'island-upper-bridge',
    new THREE.Vector3(17, 4.5, 19), new THREE.Vector3(0, 41, 0), structureMaterial);
  addBox(island, 'island-forward-platform',
    new THREE.Vector3(28, 0.8, 32), new THREE.Vector3(0, 31.5, 0), darkMaterial);
  addBox(island, 'island-aft-platform',
    new THREE.Vector3(26, 0.7, 29), new THREE.Vector3(0, 43.8, 0), darkMaterial);

  for (const z of [-10, -4, 2, 8]) {
    addBox(island, `bridge-window-${z}`,
      new THREE.Vector3(0.12, 1.1, 3.2), new THREE.Vector3(12.62, 35.5, z), windowMaterial);
  }

  const mast = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 1.0, 20, 8), darkMaterial,
  );
  mast.name = 'island-mast';
  mast.position.set(0, 51, 0);
  island.add(mast);
  const radar = addBox(island, 'island-radar-array',
    new THREE.Vector3(9, 1.2, 2.2), new THREE.Vector3(0, 60.5, 0),
    new THREE.MeshStandardMaterial({ color: 0xb8c5c7, metalness: 0.6, roughness: 0.35 }));
  radar.rotation.y = 0.12;

  const exhaustStack = new THREE.Mesh(
    new THREE.CylinderGeometry(2.4, 3.0, 8, 10), darkMaterial,
  );
  exhaustStack.name = 'island-exhaust-stack';
  exhaustStack.position.set(-5, 46, -12);
  island.add(exhaustStack);

  // Elevator panels, safety borders and deck service hatches.
  for (const [index, z] of [-205, 160].entries()) {
    const elevator = addBox(
      carrier,
      `aircraft-elevator-${index + 1}`,
      new THREE.Vector3(22, 0.045, 28),
      new THREE.Vector3(44, CARRIER_DECK_SURFACE_HEIGHT + 0.018, z),
      new THREE.MeshStandardMaterial({ color: 0x414a4f, roughness: 0.86, metalness: 0.22 }),
    );
    elevator.userData.interactive = true;
    for (const dx of [-11.4, 11.4]) {
      addDeckLine(carrier, 44 + dx, z, 0.32, 28, 0xd7b65e);
    }
    for (const dz of [-14.4, 14.4]) {
      addDeckLine(carrier, 44, z + dz, 22, 0.32, 0xd7b65e);
    }
  }

  for (const [x, z] of [[-55, -330], [55, -330], [-55, 330], [55, 330]]) {
    const hatch = addBox(
      carrier,
      `deck-service-hatch-${x}-${z}`,
      new THREE.Vector3(5, 0.04, 7),
      new THREE.Vector3(x, CARRIER_DECK_SURFACE_HEIGHT + 0.025, z),
      darkMaterial,
    );
    hatch.rotation.y = x < 0 ? -0.12 : 0.12;
  }

  // Deck edge safety stripes, centreline and visual launch/landing guides.
  addDeckLine(carrier, -70, 0, 0.7, 760, 0xe5e2cf);
  addDeckLine(carrier, 70, 0, 0.7, 760, 0xe5e2cf);
  addDeckLine(carrier, 0, 0, 0.34, 780, 0xe5dfc9);
  for (let z = -340; z <= 340; z += 52) {
    addDeckLine(carrier, 0, z, 0.9, 23, 0xf3f0df);
  }
  addDeckLine(carrier, -17, 15, 0.85, 440, 0xd6d9d3, undefined, -0.105);
  addDeckLine(carrier, -27, 15, 0.42, 440, 0xe6c66e, undefined, -0.105);
  for (const x of [-48, -35, -22]) {
    addDeckLine(carrier, x, -300, 0.55, 180, 0xd2d5d0);
  }

  // Edge lights and small safety lamps.
  const lightGeometry = new THREE.BoxGeometry(1.4, 0.8, 1.4);
  const lightMaterial = new THREE.MeshBasicMaterial({
    color: 0x8fd8e8,
    fog: false,
  });
  for (const side of [-1, 1]) {
    for (let z = -390; z <= 390; z += 48) {
      const light = new THREE.Mesh(lightGeometry, lightMaterial);
      light.name = 'carrier-deck-edge-light';
      light.position.set(side * 72, CARRIER_DECK_SURFACE_HEIGHT + 0.45, z);
      carrier.add(light);
    }
  }

  // Low deck-side safety barriers.
  for (const side of [-1, 1]) {
    for (let z = -350; z <= 350; z += 35) {
      addBox(
        carrier,
        `deck-edge-stanchion-${side}-${z}`,
        new THREE.Vector3(0.22, 1.25, 0.22),
        new THREE.Vector3(side * 73.5, CARRIER_DECK_SURFACE_HEIGHT + 0.62, z),
        structureMaterial,
      );
    }
  }

  carrier.userData.class = 'ATLAS';
  carrier.userData.designation = 'CVX-01';
  carrier.userData.edgeLightMaterial = lightMaterial;
  return carrier;
}

interface SplashParticle {
  mesh: THREE.Mesh;
  velocity: THREE.Vector3;
}

export class Environment {
  private readonly scene: THREE.Scene;
  private readonly sky: THREE.Mesh;
  private readonly skyMaterial: THREE.ShaderMaterial;
  private readonly fog: THREE.Fog;
  private readonly cloudGroup: THREE.Group;
  private readonly cloudMaterials: CloudMaterialEntry[];
  private readonly ocean: Ocean;
  private readonly carrierLightMaterial: THREE.MeshBasicMaterial | null;
  private readonly splashGroup = new THREE.Group();
  private readonly splashRing: THREE.Mesh;
  private readonly splashParticles: SplashParticle[] = [];
  private splashAge = 2;

  private currentTimeOfDay: TimeOfDay = 'DAY';
  private baseAirFogNear = AIR_FOG_NEAR;
  private baseAirFogFar = AIR_FOG_FAR;
  private airFogNear = AIR_FOG_NEAR;
  private airFogFar = AIR_FOG_FAR;
  private fogEnabled = true;

  private readonly airHorizon = new THREE.Color(HORIZON_COLOR);
  private readonly airZenith = new THREE.Color(ZENITH_COLOR);
  private readonly airBottom = new THREE.Color(BOTTOM_COLOR);
  private readonly underShallowHorizon = new THREE.Color(UNDERWATER_SHALLOW_HORIZON);
  private readonly underDeepHorizon = new THREE.Color(UNDERWATER_DEEP_HORIZON);
  private readonly underShallowTop = new THREE.Color(UNDERWATER_SHALLOW_TOP);
  private readonly underDeepTop = new THREE.Color(UNDERWATER_DEEP_TOP);
  private readonly underShallowBottom = new THREE.Color(UNDERWATER_SHALLOW_BOTTOM);
  private readonly underDeepBottom = new THREE.Color(UNDERWATER_DEEP_BOTTOM);
  private readonly targetHorizon = new THREE.Color();
  private readonly targetTop = new THREE.Color();
  private readonly targetBottom = new THREE.Color();

  constructor(scene: THREE.Scene, _maxAnisotropy: number) {
    this.scene = scene;
    scene.background = new THREE.Color(HORIZON_COLOR);
    this.fog = new THREE.Fog(HORIZON_COLOR, AIR_FOG_NEAR, AIR_FOG_FAR);
    scene.fog = this.fog;

    this.skyMaterial = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color(ZENITH_COLOR) },
        horizonColor: { value: new THREE.Color(HORIZON_COLOR) },
        bottomColor: { value: new THREE.Color(BOTTOM_COLOR) },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
    });
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(SKY_RADIUS, 48, 24), this.skyMaterial,
    );
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    const clouds = addCloudLayers(scene);
    this.cloudGroup = clouds.group;
    this.cloudMaterials = clouds.materials;

    this.ocean = new Ocean(scene);
    const carrier = createCarrier();
    scene.add(carrier);
    this.carrierLightMaterial =
      (carrier.userData.edgeLightMaterial as THREE.MeshBasicMaterial | undefined)
      ?? null;
    addAirfieldsToScene(scene);

    this.splashGroup.name = 'ocean-impact-splash';
    this.splashGroup.visible = false;
    scene.add(this.splashGroup);

    this.splashRing = new THREE.Mesh(
      new THREE.TorusGeometry(1, 0.075, 8, 48),
      new THREE.MeshBasicMaterial({
        color: 0xc7e8f1, transparent: true, opacity: 0,
        depthWrite: false,
      }),
    );
    this.splashRing.rotation.x = -Math.PI / 2;
    this.splashGroup.add(this.splashRing);

    const particleGeometry = new THREE.SphereGeometry(0.16, 7, 5);
    for (let i = 0; i < 18; i++) {
      const particle = new THREE.Mesh(
        particleGeometry,
        new THREE.MeshBasicMaterial({
          color: 0xb9e2ed, transparent: true, opacity: 0,
          depthWrite: false,
        }),
      );
      this.splashGroup.add(particle);
      this.splashParticles.push({
        mesh: particle,
        velocity: new THREE.Vector3(),
      });
    }
  }

  update(
    cameraPosition: THREE.Vector3,
    simulationTime: number,
    deltaSeconds: number,
  ): void {
    this.sky.position.copy(cameraPosition);
    this.ocean.update(cameraPosition, simulationTime);
    this.updateUnderwaterAtmosphere(cameraPosition, simulationTime);
    this.updateSplash(deltaSeconds);
  }

  private updateUnderwaterAtmosphere(
    cameraPosition: THREE.Vector3,
    simulationTime: number,
  ): void {
    const surfaceHeight = sampleOceanHeight(
      cameraPosition.x,
      cameraPosition.z,
      simulationTime,
    );
    const depth = surfaceHeight - cameraPosition.y;
    const submersion = THREE.MathUtils.clamp((depth + 0.15) / 0.75, 0, 1);

    if (submersion <= 0.001) {
      this.fog.color.copy(this.airHorizon);
      this.fog.near = this.airFogNear;
      this.fog.far = this.airFogFar;
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this.airHorizon);
      }
      (this.skyMaterial.uniforms.topColor.value as THREE.Color).copy(this.airZenith);
      (this.skyMaterial.uniforms.horizonColor.value as THREE.Color).copy(this.airHorizon);
      (this.skyMaterial.uniforms.bottomColor.value as THREE.Color).copy(this.airBottom);
      this.cloudGroup.visible = true;
      for (const entry of this.cloudMaterials) {
        entry.material.opacity = entry.baseOpacity;
      }
      this.ocean.setAtmosphere(this.fog.color, this.fog.near, this.fog.far, 0);
      return;
    }

    const depthFactor = THREE.MathUtils.clamp(depth / 38, 0, 1);
    this.targetHorizon.lerpColors(
      this.underShallowHorizon,
      this.underDeepHorizon,
      depthFactor,
    );
    this.targetTop.lerpColors(
      this.underShallowTop,
      this.underDeepTop,
      depthFactor,
    );
    this.targetBottom.lerpColors(
      this.underShallowBottom,
      this.underDeepBottom,
      depthFactor,
    );

    const underFogNear = THREE.MathUtils.lerp(
      UNDERWATER_SHALLOW_FOG_NEAR,
      UNDERWATER_DEEP_FOG_NEAR,
      depthFactor,
    );
    const underFogFar = THREE.MathUtils.lerp(
      UNDERWATER_SHALLOW_FOG_FAR,
      UNDERWATER_DEEP_FOG_FAR,
      depthFactor,
    );

    this.fog.color.lerpColors(this.airHorizon, this.targetHorizon, submersion);
    this.fog.near = THREE.MathUtils.lerp(this.airFogNear, underFogNear, submersion);
    this.fog.far = THREE.MathUtils.lerp(this.airFogFar, underFogFar, submersion);

    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.fog.color);
    }
    (this.skyMaterial.uniforms.horizonColor.value as THREE.Color).copy(this.fog.color);
    (this.skyMaterial.uniforms.topColor.value as THREE.Color).lerpColors(
      this.airZenith,
      this.targetTop,
      submersion,
    );
    (this.skyMaterial.uniforms.bottomColor.value as THREE.Color).lerpColors(
      this.airBottom,
      this.targetBottom,
      submersion,
    );

    const cloudVisibility = 1 - submersion;
    this.cloudGroup.visible = cloudVisibility > 0.01;
    for (const entry of this.cloudMaterials) {
      entry.material.opacity = entry.baseOpacity * cloudVisibility;
    }

    this.ocean.setAtmosphere(
      this.fog.color,
      this.fog.near,
      this.fog.far,
      submersion,
    );
  }

  setTimeOfDay(
    timeOfDay: TimeOfDay,
    hemisphereLight?: THREE.HemisphereLight,
    sunLight?: THREE.DirectionalLight,
  ): void {
    this.currentTimeOfDay = timeOfDay;
    const preset = TIME_OF_DAY_PRESETS[timeOfDay];
    this.airHorizon.setHex(preset.horizonColor);
    this.airZenith.setHex(preset.zenithColor);
    this.airBottom.setHex(preset.bottomColor);
    this.baseAirFogNear = preset.fogNear;
    this.baseAirFogFar = preset.fogFar;
    this.syncAirFogDistances();

    this.fog.color.copy(this.airHorizon);
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.airHorizon);
    }
    (this.skyMaterial.uniforms.topColor.value as THREE.Color).copy(this.airZenith);
    (this.skyMaterial.uniforms.horizonColor.value as THREE.Color).copy(this.airHorizon);
    (this.skyMaterial.uniforms.bottomColor.value as THREE.Color).copy(this.airBottom);

    for (const entry of this.cloudMaterials) {
      entry.material.color.setHex(preset.cloudTint);
    }
    if (this.carrierLightMaterial) {
      this.carrierLightMaterial.color.setHex(preset.edgeLightColor);
    }

    this.ocean.setLighting(
      preset.oceanDeepColor,
      preset.oceanCrestColor,
      preset.oceanFresnelColor,
      preset.oceanSpecularColor,
      preset.oceanSpecularStrength,
      preset.oceanLightDir,
    );
    this.ocean.setAtmosphere(this.fog.color, this.fog.near, this.fog.far, 0);

    if (hemisphereLight) {
      hemisphereLight.color.setHex(preset.hemiSkyColor);
      hemisphereLight.groundColor.setHex(preset.hemiGroundColor);
      hemisphereLight.intensity = preset.hemiIntensity;
    }
    if (sunLight) {
      sunLight.color.setHex(preset.sunColor);
      sunLight.intensity = preset.sunIntensity;
      sunLight.position.set(
        preset.sunPosition[0],
        preset.sunPosition[1],
        preset.sunPosition[2],
      );
    }
  }

  getTimeOfDay(): TimeOfDay {
    return this.currentTimeOfDay;
  }

  setCloudDensity(density: CloudDensity): void {
    for (const child of this.cloudGroup.children) {
      child.visible =
        density === 'FULL' || child.userData.cloudSparseKeep === true;
    }
  }

  setFogEnabled(enabled: boolean): void {
    this.fogEnabled = enabled;
    this.syncAirFogDistances();
    this.ocean.setAtmosphere(this.fog.color, this.fog.near, this.fog.far, 0);
  }

  private syncAirFogDistances(): void {
    this.airFogNear = this.fogEnabled ? this.baseAirFogNear : 90000;
    this.airFogFar = this.fogEnabled ? this.baseAirFogFar : 100000;
    this.fog.near = this.airFogNear;
    this.fog.far = this.airFogFar;
  }

  triggerWaterImpact(
    position: THREE.Vector3,
    impactSpeed: number,
    simulationTime: number,
  ): void {
    this.splashAge = 0;
    this.splashGroup.visible = true;
    this.splashGroup.position.set(
      position.x,
      sampleOceanHeight(position.x, position.z, simulationTime) + 0.08,
      position.z,
    );
    this.splashRing.scale.setScalar(0.55);
    const strength = THREE.MathUtils.clamp(impactSpeed / 18, 0.35, 1.8);

    this.splashParticles.forEach((particle, index) => {
      const angle = (index / this.splashParticles.length) * Math.PI * 2;
      const speed = (2.0 + (index % 4) * 0.55) * strength;
      particle.mesh.position.set(0, 0.15, 0);
      particle.velocity.set(
        Math.cos(angle) * speed,
        (2.2 + (index % 3) * 0.55) * strength,
        Math.sin(angle) * speed,
      );
      const material = particle.mesh.material as THREE.MeshBasicMaterial;
      material.opacity = 0.82;
    });
    (this.splashRing.material as THREE.MeshBasicMaterial).opacity = 0.8;
  }

  private updateSplash(deltaSeconds: number): void {
    if (!this.splashGroup.visible) return;
    this.splashAge += deltaSeconds;
    const age = this.splashAge;
    if (age >= 1.25) {
      this.splashGroup.visible = false;
      return;
    }

    const fade = 1 - age / 1.25;
    this.splashRing.scale.setScalar(0.55 + age * 5.2);
    (this.splashRing.material as THREE.MeshBasicMaterial).opacity = fade * 0.8;

    for (const particle of this.splashParticles) {
      particle.velocity.y -= 7.5 * deltaSeconds;
      particle.mesh.position.addScaledVector(particle.velocity, deltaSeconds);
      (particle.mesh.material as THREE.MeshBasicMaterial).opacity = fade * 0.82;
    }
  }
}
