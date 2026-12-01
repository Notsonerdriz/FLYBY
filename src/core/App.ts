
import * as THREE from 'three';
import { Aircraft } from '../aircraft/Aircraft';
import { ChaseCamera } from '../camera/ChaseCamera';
import { Environment } from '../world/Environment';

const DEMO_START_Z = 740;
const DEMO_END_Z = -700;
const DEMO_SPEED = 25;

export class App {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly environment: Environment;
  private readonly aircraft: Aircraft;
  private readonly chaseCamera: ChaseCamera;

  private readonly clock = new THREE.Clock();
  private readonly demoPosition = new THREE.Vector3(
    0,
    0,
    DEMO_START_Z,
  );
  private readonly demoOrientation = new THREE.Quaternion();

  private animationFrameId = 0;
  private running = false;

  constructor(container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });

    this.renderer.setPixelRatio(
      Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(
      window.innerWidth,
      window.innerHeight,
    );
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(
      60,
      window.innerWidth / window.innerHeight,
      0.1,
      20000,
    );

    this.environment = new Environment(
      this.scene,
      this.renderer.capabilities.getMaxAnisotropy(),
    );

    // Lighting
    const hemisphereLight = new THREE.HemisphereLight(
      0xffffff,
      0x667755,
      2,
    );
    this.scene.add(hemisphereLight);

    const sunLight = new THREE.DirectionalLight(0xffffff, 2);
    sunLight.position.set(-300, 500, -200);
    this.scene.add(sunLight);

    // Aircraft
    this.aircraft = new Aircraft();
    this.scene.add(this.aircraft.object);

    this.demoPosition.y = this.aircraft.gearHeight;
    this.aircraft.setPose(
      this.demoPosition,
      this.demoOrientation,
    );

    // Chase camera
    this.chaseCamera = new ChaseCamera(
      this.camera,
      this.aircraft.object,
    );
    this.chaseCamera.snap();

    window.addEventListener('resize', this.handleResize);
  }

  start(): void {
    if (this.running) return;

    this.running = true;
    this.clock.start();
    this.tick();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrameId);
    this.clock.stop();
  }

  private tick = (): void => {
    if (!this.running) return;

    const deltaSeconds = Math.min(
      this.clock.getDelta(),
      0.05,
    );

    this.updateDemoMotion(deltaSeconds);
    this.chaseCamera.update(deltaSeconds);
    this.environment.update(this.camera.position);

    this.renderer.render(this.scene, this.camera);

    this.animationFrameId = requestAnimationFrame(this.tick);
  };

  private updateDemoMotion(deltaSeconds: number): void {
    this.demoPosition.z -= DEMO_SPEED * deltaSeconds;

    if (this.demoPosition.z <= DEMO_END_Z) {
      this.demoPosition.z = DEMO_START_Z;

      this.aircraft.setPose(
        this.demoPosition,
        this.demoOrientation,
      );

      this.chaseCamera.snap();
      return;
    }

    this.aircraft.setPose(
      this.demoPosition,
      this.demoOrientation,
    );
  }

  private handleResize = (): void => {
    this.camera.aspect =
      window.innerWidth / window.innerHeight;

    this.camera.updateProjectionMatrix();

    this.renderer.setSize(
      window.innerWidth,
      window.innerHeight,
    );
  };
}
