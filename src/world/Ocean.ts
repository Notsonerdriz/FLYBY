import * as THREE from 'three';

export const OCEAN_SIZE = 12000;
const OCEAN_SEGMENTS = 384;

interface WaveComponent {
  amplitude: number;
  kx: number;
  kz: number;
  speed: number;
  phase: number;
}

const WAVES: readonly WaveComponent[] = [
  { amplitude: 0.42, kx: 0.032, kz: 0.021, speed: 0.72, phase: 0.0 },
  { amplitude: 0.22, kx: -0.052, kz: 0.043, speed: 1.08, phase: 1.7 },
  { amplitude: 0.09, kx: 0.06, kz: 0.05, speed: -1.55, phase: 0.4 },
];

/** CPU counterpart of the ocean vertex shader's wave function. */
export function sampleOceanHeight(x: number, z: number, time: number): number {
  let height = 0;
  for (const wave of WAVES) {
    const phase = wave.kx * x + wave.kz * z + wave.speed * time + wave.phase;
    height += wave.amplitude * Math.sin(phase);
  }
  return height;
}

const VERTEX_SHADER = `
  uniform float uTime;
  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;

  float waveHeight(vec2 p) {
    float a = 0.42 * sin(0.032 * p.x + 0.021 * p.y + 0.72 * uTime);
    float b = 0.22 * sin(-0.052 * p.x + 0.043 * p.y + 1.08 * uTime + 1.7);
    float c = 0.09 * sin(0.06 * p.x + 0.05 * p.y - 1.55 * uTime + 0.4);
    return a + b + c;
  }

  vec2 waveSlope(vec2 p) {
    float pa = 0.032 * p.x + 0.021 * p.y + 0.72 * uTime;
    float pb = -0.052 * p.x + 0.043 * p.y + 1.08 * uTime + 1.7;
    float pc = 0.06 * p.x + 0.05 * p.y - 1.55 * uTime + 0.4;
    float dx = 0.42 * 0.032 * cos(pa) + 0.22 * -0.052 * cos(pb) + 0.09 * 0.06 * cos(pc);
    float dz = 0.42 * 0.021 * cos(pa) + 0.22 * 0.043 * cos(pb) + 0.09 * 0.05 * cos(pc);
    return vec2(dx, dz);
  }

  void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    float h = waveHeight(world.xz);
    vec2 slope = waveSlope(world.xz);
    world.y += h;
    vWorldPosition = world.xyz;
    vWorldNormal = normalize(vec3(-slope.x, 1.0, -slope.y));
    vWaveHeight = h;
    gl_Position = projectionMatrix * viewMatrix * world;
  }
`;

const FRAGMENT_SHADER = `
  uniform vec3 uFogColor;
  uniform float uFogNear;
  uniform float uFogFar;
  uniform float uUnderwater;
  uniform vec3 uUnderwaterSurfaceColor;
  uniform vec3 uDeepColor;
  uniform vec3 uCrestColor;
  uniform vec3 uFresnelColor;
  uniform vec3 uSpecularColor;
  uniform float uSpecularStrength;
  uniform vec3 uLightDir;

  varying vec3 vWorldPosition;
  varying vec3 vWorldNormal;
  varying float vWaveHeight;

  void main() {
    vec3 normal = normalize(vWorldNormal);
    vec3 toCamera = cameraPosition - vWorldPosition;
    float viewDist = length(toCamera);
    vec3 viewDir = toCamera / max(viewDist, 0.0001);
    vec3 lightDir = normalize(uLightDir);

    vec3 color;
    if (gl_FrontFacing) {
      float diffuse = max(dot(normal, lightDir), 0.0);
      float fresnel = pow(1.0 - max(dot(normal, viewDir), 0.0), 4.0);
      vec3 reflected = reflect(-lightDir, normal);
      float specular = pow(max(dot(reflected, viewDir), 0.0), 72.0);

      float crest = smoothstep(0.32, 0.62, vWaveHeight);
      color = mix(uDeepColor, uCrestColor, crest * 0.55);
      color *= 0.48 + diffuse * 0.52;
      color += uFresnelColor * fresnel * 0.42;
      color += uSpecularColor * specular * uSpecularStrength;
    } else {
      // Backlit ocean underside (visible when submerged) with a soft Snell's window glow.
      vec3 underNormal = -normal;
      float upAlignment = clamp(-viewDir.y, 0.0, 1.0);
      float snellsWindow = pow(upAlignment, 2.4);
      float ripple = smoothstep(-0.35, 0.55, vWaveHeight);
      float lightCatch = max(dot(underNormal, -lightDir), 0.0);

      vec3 deepUnder = uFogColor * 0.72;
      vec3 litUnder = mix(uFogColor, uUnderwaterSurfaceColor, 0.68);
      color = mix(deepUnder, litUnder, snellsWindow * (0.72 + ripple * 0.28));
      color += uUnderwaterSurfaceColor * lightCatch * 0.18 * (0.35 + uUnderwater * 0.65);
      color += vec3(0.28, 0.62, 0.72) * pow(upAlignment, 7.0) * (0.32 + ripple * 0.18);
    }

    float fogFactor = smoothstep(uFogNear, uFogFar, viewDist);
    color = mix(color, uFogColor, fogFactor);

    gl_FragColor = vec4(color, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export class Ocean {
  readonly mesh: THREE.Mesh;
  private readonly material: THREE.ShaderMaterial;

  constructor(scene: THREE.Scene) {
    const geometry = new THREE.PlaneGeometry(
      OCEAN_SIZE,
      OCEAN_SIZE,
      OCEAN_SEGMENTS,
      OCEAN_SEGMENTS,
    );
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTime: { value: 0 },
        uFogColor: { value: new THREE.Color(0x9bc8d9) },
        uFogNear: { value: 1800 },
        uFogFar: { value: 10500 },
        uUnderwater: { value: 0 },
        uUnderwaterSurfaceColor: { value: new THREE.Color(0x2a8f9e) },
        uDeepColor: { value: new THREE.Color(0x02131f) },
        uCrestColor: { value: new THREE.Color(0x093040) },
        uFresnelColor: { value: new THREE.Color(0x7ab8d1) },
        uSpecularColor: { value: new THREE.Color(0xb8e0f5) },
        uSpecularStrength: { value: 0.82 },
        uLightDir: { value: new THREE.Vector3(-0.42, 0.82, 0.36) },
      },
      vertexShader: VERTEX_SHADER,
      fragmentShader: FRAGMENT_SHADER,
      side: THREE.DoubleSide,
    });

    this.mesh = new THREE.Mesh(geometry, this.material);
    this.mesh.name = 'flyby-dynamic-ocean';
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.position.y = 0;
    this.mesh.frustumCulled = false;
    scene.add(this.mesh);
  }

  update(cameraPosition: THREE.Vector3, simulationTime: number): void {
    this.material.uniforms.uTime.value = simulationTime;
    this.mesh.position.x = cameraPosition.x;
    this.mesh.position.z = cameraPosition.z;
  }

  setAtmosphere(
    fogColor: THREE.Color,
    fogNear: number,
    fogFar: number,
    underwater: number,
  ): void {
    (this.material.uniforms.uFogColor.value as THREE.Color).copy(fogColor);
    this.material.uniforms.uFogNear.value = fogNear;
    this.material.uniforms.uFogFar.value = fogFar;
    this.material.uniforms.uUnderwater.value = underwater;
  }

  setLighting(
    deepColor: number,
    crestColor: number,
    fresnelColor: number,
    specularColor: number,
    specularStrength: number,
    lightDir: readonly [number, number, number],
  ): void {
    (this.material.uniforms.uDeepColor.value as THREE.Color).setHex(deepColor);
    (this.material.uniforms.uCrestColor.value as THREE.Color).setHex(crestColor);
    (this.material.uniforms.uFresnelColor.value as THREE.Color).setHex(fresnelColor);
    (this.material.uniforms.uSpecularColor.value as THREE.Color).setHex(specularColor);
    this.material.uniforms.uSpecularStrength.value = specularStrength;
    (this.material.uniforms.uLightDir.value as THREE.Vector3)
      .set(lightDir[0], lightDir[1], lightDir[2])
      .normalize();
  }
}
