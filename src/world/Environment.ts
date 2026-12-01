
import * as THREE from 'three';
import { createRunway } from './Runway';

const HORIZON_COLOR = 0xcfe6f5;
const ZENITH_COLOR = 0x3a78c2;

const SKY_RADIUS = 15000;
const GROUND_SIZE = 20000;
const GROUND_TILE_METERS = 100;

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
  varying vec3 vDirection;

  void main() {
    float height = clamp(vDirection.y, 0.0, 1.0);
    float blend = pow(height, 0.5);
    gl_FragColor = vec4(mix(horizonColor, topColor, blend), 1.0);
    #include <colorspace_fragment>
  }
`;

function createGroundTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const half = size / 2;

  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;

  const context = canvas.getContext('2d');
  if (!context) {
    throw new Error('Could not create a 2D canvas context for the ground texture');
  }

  const lightGreen = '#5b8c3e';
  const darkGreen = '#507d35';

  context.fillStyle = lightGreen;
  context.fillRect(0, 0, size, size);
  context.fillStyle = darkGreen;
  context.fillRect(0, 0, half, half);
  context.fillRect(half, half, half, half);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = maxAnisotropy;

  const repeats = GROUND_SIZE / (GROUND_TILE_METERS * 2);
  texture.repeat.set(repeats, repeats);

  return texture;
}

export class Environment {
  private readonly sky: THREE.Mesh;

  constructor(scene: THREE.Scene, maxAnisotropy: number) {
    scene.fog = new THREE.Fog(HORIZON_COLOR, 500, 8000);

    // Sky dome
    const skyMaterial = new THREE.ShaderMaterial({
      uniforms: {
        topColor: { value: new THREE.Color(ZENITH_COLOR) },
        horizonColor: { value: new THREE.Color(HORIZON_COLOR) },
      },
      vertexShader: SKY_VERTEX_SHADER,
      fragmentShader: SKY_FRAGMENT_SHADER,
      side: THREE.BackSide,
      depthWrite: false,
    });

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(SKY_RADIUS, 32, 16),
      skyMaterial,
    );
    this.sky.frustumCulled = false;
    scene.add(this.sky);

    // Ground
    const groundMaterial = new THREE.MeshStandardMaterial({
      map: createGroundTexture(maxAnisotropy),
      roughness: 1,
      metalness: 0,
    });

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(GROUND_SIZE, GROUND_SIZE),
      groundMaterial,
    );

    ground.rotation.x = -Math.PI / 2;
    scene.add(ground);

    // Runway
    scene.add(createRunway());
  }

  update(cameraPosition: THREE.Vector3): void {
    this.sky.position.copy(cameraPosition);
  }
}
