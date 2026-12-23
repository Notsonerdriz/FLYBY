
import * as THREE from 'three';
import {
  RUNWAY_LENGTH_METERS,
  RUNWAY_WIDTH_METERS,
  RUNWAY_SURFACE_HEIGHT,
  computeRunwayMarkings,
} from './runwayLayout';

const ASPHALT_HEIGHT = RUNWAY_SURFACE_HEIGHT;
const MARKING_HEIGHT = 0.04;
const NUMBER_HEIGHT = 0.05;

const NUMBER_SIZE = 15;
const NUMBER_DISTANCE_FROM_END = 52;

function createNumberTexture(label: string): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Could not create a 2D canvas context for the runway number');
  }

  context.clearRect(0, 0, size, size);
  context.fillStyle = '#ffffff';
  context.font = 'bold 200px Arial, Helvetica, sans-serif';
  context.textAlign = 'center';
  context.textBaseline = 'middle';
  context.fillText(label, size / 2, size / 2 + 10);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

function createNumberMesh(
  label: string,
  z: number,
  readFromNorthEnd: boolean,
): THREE.Mesh {
  const material = new THREE.MeshStandardMaterial({
    map: createNumberTexture(label),
    transparent: true,
    depthWrite: false,
    roughness: 0.9,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: -6,
    polygonOffsetUnits: -6,
  });

  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(NUMBER_SIZE, NUMBER_SIZE),
    material,
  );

  mesh.rotation.set(-Math.PI / 2, 0, readFromNorthEnd ? Math.PI : 0);
  mesh.position.set(0, NUMBER_HEIGHT, z);

  return mesh;
}

export function createRunway(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'runway';

  // Asphalt
  const asphalt = new THREE.Mesh(
    new THREE.PlaneGeometry(RUNWAY_WIDTH_METERS, RUNWAY_LENGTH_METERS),
    new THREE.MeshStandardMaterial({
      color: 0x3b3e42,
      roughness: 0.95,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );

  asphalt.rotation.x = -Math.PI / 2;
  asphalt.position.y = ASPHALT_HEIGHT;
  group.add(asphalt);

  // White markings
  const rects = computeRunwayMarkings(
    RUNWAY_LENGTH_METERS,
    RUNWAY_WIDTH_METERS,
  );

  const markings = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshStandardMaterial({
      color: 0xf2f2f2,
      roughness: 0.9,
      metalness: 0,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
    rects.length,
  );

  const flat = new THREE.Quaternion().setFromEuler(
    new THREE.Euler(-Math.PI / 2, 0, 0),
  );

  const matrix = new THREE.Matrix4();
  const position = new THREE.Vector3();
  const scale = new THREE.Vector3();

  rects.forEach((rect, index) => {
    position.set(rect.x, MARKING_HEIGHT, rect.z);
    scale.set(rect.width, rect.length, 1);
    matrix.compose(position, flat, scale);
    markings.setMatrixAt(index, matrix);
  });

  markings.instanceMatrix.needsUpdate = true;
  markings.frustumCulled = false;
  group.add(markings);

  // Runway numbers
  const halfLength = RUNWAY_LENGTH_METERS / 2;

  group.add(
    createNumberMesh('37', halfLength - NUMBER_DISTANCE_FROM_END, false),
  );

  group.add(
    createNumberMesh('18', -halfLength + NUMBER_DISTANCE_FROM_END, true),
  );

  return group;
}
