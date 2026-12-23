import * as THREE from 'three';

import { Aircraft } from '../aircraft/Aircraft';
import { CameraController } from '../camera/CameraController';
import { Environment } from '../world/Environment';
import { WaypointMarker } from '../world/WaypointMarker';
import { CARRIER_DECK_SURFACE_HEIGHT } from '../world/carrierLayout';
import type { AirfieldId } from '../world/airfields/AirfieldDefinition';
import {
  getAirfieldById,
  getAirfieldTakeoffSpawn,
} from '../world/airfields/AirfieldManager';

import { InputController } from '../input/InputController';
import { Simulation } from './Simulation';
import { createDefaultSimulationConfig } from './SimulationConfig';
import { ENGINE_FUEL_CAPACITY_KG } from '../physics/EngineModel';
import { FlightAudio } from '../audio/FlightAudio';
import { FlightHud } from '../ui/FlightHud';
import { FlightHelp } from '../ui/FlightHelp';
import { RadarHud } from '../ui/RadarHud';
import { AvionicsMfd } from '../ui/AvionicsMfd';
import {
  AVIONICS_KEYBINDINGS,
  AvionicsManager,
} from '../avionics/AvionicsManager';
import { DEFAULT_SORTIE_ROUTE } from '../avionics/NavigationSystem';
import type { NavWaypoint } from '../avionics/DisplayState';
import { computeApproachGuidance } from '../avionics/ApproachGuidance';
import { computeRadarFrame } from '../radar/RadarModel';
import { TrafficRenderer } from '../traffic/TrafficRenderer';
import { MissionManager } from '../missions/MissionManager';
import type { MissionDefinition } from '../missions/MissionDefinition';
import { FlightRecorder } from '../missions/FlightRecorder';
import { TutorialController } from '../flight-school/TutorialController';
import { ProgressionManager } from '../progression/ProgressionManager';
import { MissionPanel } from '../ui/MissionPanel';
import { MainMenu } from '../ui/MainMenu';
import { METERS_TO_FEET } from '../ui/hudModel';
import {
  cycleTimeOfDay,
  loadVisualSettings,
  resolvePixelRatio,
  saveVisualSettings,
  type VisualSettings,
} from '../world/timeOfDay';

type SpawnLocation = 'carrier' | AirfieldId;

function disposeSceneResources(scene: THREE.Scene): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();

  scene.traverse((object) => {
    let renderableMaterials: THREE.Material[];
    if (object instanceof THREE.Mesh) {
      geometries.add(object.geometry);
      renderableMaterials = Array.isArray(object.material)
        ? object.material
        : [object.material];
    } else if (object instanceof THREE.Sprite) {
      renderableMaterials = [object.material];
    } else {
      return;
    }

    for (const material of renderableMaterials) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) textures.add(value);
      }
    }
  });

  textures.forEach((texture) => texture.dispose());
  geometries.forEach((geometry) => geometry.dispose());
  materials.forEach((material) => material.dispose());
}

export class App {
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene: THREE.Scene;
  private readonly camera: THREE.PerspectiveCamera;
  private readonly environment: Environment;
  private readonly hemisphereLight: THREE.HemisphereLight;
  private readonly sunLight: THREE.DirectionalLight;
  private readonly waypointMarker: WaypointMarker;
  private readonly aircraft: Aircraft;
  private readonly trafficRenderer: TrafficRenderer;
  private readonly cameraController: CameraController;

  private readonly simulation: Simulation;
  private readonly avionics: AvionicsManager;
  private readonly missions: MissionManager;
  private readonly flightRecorder = new FlightRecorder();
  private readonly tutorial: TutorialController;
  private readonly progression: ProgressionManager;
  private readonly inputController: InputController;
  private readonly audio: FlightAudio;

  private readonly clock = new THREE.Clock();
  private readonly hud: FlightHud;
  private readonly radarHud: RadarHud;
  private readonly avionicsMfd: AvionicsMfd;
  private readonly flightHelp: FlightHelp;
  private readonly missionPanel: MissionPanel;
  private readonly mainMenu: MainMenu;
  private readonly stealthVignette: HTMLDivElement;
  private readonly quickBar: HTMLDivElement;
  private readonly crashBanner: HTMLDivElement;
  private readonly muteBtn: HTMLButtonElement;
  private readonly timeOfDayBtn: HTMLButtonElement;
  private visualSettings: VisualSettings;

  private animationFrameId = 0;
  private running = false;
  private disposed = false;
  private previousWaterContact = false;
  private previousGrounded = true;
  private previousCompletedObjectives = 0;
  private currentSpawn: SpawnLocation = 'carrier';
  private activeTargetBeaconId: string | null = null;

  constructor(container: HTMLElement) {
    this.visualSettings = loadVisualSettings();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });

    this.renderer.setPixelRatio(
      resolvePixelRatio(this.visualSettings.graphicsQuality, window.devicePixelRatio),
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;

    container.appendChild(this.renderer.domElement);

    // Subtle full-screen stealth mode vignette
    this.stealthVignette = document.createElement('div');
    this.stealthVignette.className = 'flyby-stealth-vignette';
    container.appendChild(this.stealthVignette);

    this.audio = new FlightAudio();
    this.hud = new FlightHud(container);
    this.avionics = new AvionicsManager();
    this.radarHud = new RadarHud(container);
    this.avionicsMfd = new AvionicsMfd(
      container,
      this.avionics.mfd,
      this.radarHud.getElement(),
      () => {
        this.avionics.navigation.cycleWaypoint();
      },
    );

    this.missions = new MissionManager();
    this.tutorial = new TutorialController();
    this.progression = new ProgressionManager();
    this.missionPanel = new MissionPanel(container, {
      onSelectAndStartMission: (id) => {
        if (this.missions.selectMission(id)) {
          const m = this.missions.getActiveMission();
          const loc: SpawnLocation =
            m?.startLocation ?? m?.startAirfieldId ?? 'carrier';
          this.spawnAtLocation(loc);
          this.flightRecorder.reset();
          this.missions.startMission(this.simulation.state.fuelKg);
          this.previousCompletedObjectives = 0;
          if (m) this.syncMissionToNavigation(m);
        }
      },
      onRetryMission: () => {
        const m = this.missions.getActiveMission();
        const loc: SpawnLocation =
          m?.startLocation ?? m?.startAirfieldId ?? this.currentSpawn;
        this.spawnAtLocation(loc);
        this.flightRecorder.reset();
        this.missions.restartMission(this.simulation.state.fuelKg);
        this.previousCompletedObjectives = 0;
        if (m) this.syncMissionToNavigation(m);
      },
      onAbortMission: () => {
        this.missions.abortMission();
        this.flightRecorder.reset();
        this.activeTargetBeaconId = null;
        this.previousCompletedObjectives = 0;
        this.waypointMarker.setTarget(0, 0, 0, false);
        this.avionics.navigation.setRoute(DEFAULT_SORTIE_ROUTE);
      },
      onStartLesson: (id) => {
        if (id === 'lesson-13-runway-landing') {
          this.spawnAtLocation('aurel-main');
        } else if (id === 'lesson-14-carrier-landing') {
          this.spawnAtLocation('carrier');
        }
        this.tutorial.startLesson(id, this.simulation.getStealthState().mode);
      },
      onNextStep: () => {
        const finished = this.tutorial.nextStep();
        if (finished) {
          const lesson = this.tutorial.getActiveLesson();
          if (lesson) {
            this.progression.recordLessonCompleted(lesson.id);
            this.missionPanel.setProfile(this.progression.data, this.progression.rank);
            this.audio.playWaypointCaptured();
          }
          this.tutorial.exitLesson();
        }
      },
      onRetryLesson: () => {
        this.tutorial.retryLesson(this.simulation.getStealthState().mode);
      },
      onTogglePauseLesson: () => this.tutorial.togglePause(),
      onExitLesson: () => this.tutorial.exitLesson(),
    });
    this.missionPanel.setCatalog(
      this.missions.getMissions(),
      this.tutorial.getLessons(),
    );
    this.missionPanel.setProfile(this.progression.data, this.progression.rank);

    // Compact Spawn Switcher + Reset + Display + Sound Bar
    this.quickBar = document.createElement('div');
    this.quickBar.className = 'flyby-quick-bar';
    this.quickBar.innerHTML = `
      <button type="button" data-quick="menu" title="Open Main Menu (Esc)">MENU</button>
      <button type="button" data-spawn="carrier" title="Spawn on CVX-01 Carrier">CVX-01</button>
      <button type="button" data-spawn="aurel-main" title="Spawn at AUREL Main Airbase">AUREL</button>
      <button type="button" data-spawn="kestrel-strip" title="Spawn at Kestrel Remote Airstrip">KSTRL</button>
      <button type="button" data-spawn="harbor-field" title="Spawn at Harbor Coastal Airfield">HRBR</button>
      <button type="button" data-quick="reset" class="is-reset" title="Restart at current location (Backspace)">RESET</button>
      <button type="button" data-quick="tod" title="Cycle Time of Day (T)">DAY</button>
      <button type="button" data-quick="mute" title="Toggle audio">SFX ON</button>
    `;
    this.quickBar.addEventListener('click', this.handleQuickBarClick);
    container.appendChild(this.quickBar);
    this.muteBtn = this.quickBar.querySelector('[data-quick="mute"]')!;
    this.timeOfDayBtn = this.quickBar.querySelector('[data-quick="tod"]')!;

    // Crash Recovery Banner
    this.crashBanner = document.createElement('div');
    this.crashBanner.className = 'flyby-crash-banner';
    this.crashBanner.hidden = true;
    this.crashBanner.innerHTML = `
      <h2>AIRCRAFT LOST</h2>
      <p>Water impact detected. Press Restart or Backspace to launch again.</p>
      <button type="button" data-crash-restart>RESTART FLIGHT</button>
    `;
    this.crashBanner
      .querySelector('[data-crash-restart]')
      ?.addEventListener('click', () => this.restartCurrent());
    container.appendChild(this.crashBanner);

    this.flightHelp = new FlightHelp(container);

    this.mainMenu = new MainMenu(container, {
      initialSettings: this.visualSettings,
      onPlay: () => {
        this.audio.unlock();
        this.dismissMainMenu();
      },
      onOpenMissions: () => {
        this.audio.unlock();
        this.dismissMainMenu();
        this.missionPanel.openTab('MISSIONS');
      },
      onOpenFlightSchool: () => {
        this.audio.unlock();
        this.dismissMainMenu();
        this.missionPanel.openTab('SCHOOL');
      },
      onSettingsChange: (next) => {
        this.audio.unlock();
        this.applyVisualSettings(next, true);
      },
    });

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
    this.waypointMarker = new WaypointMarker(this.scene);

    this.hemisphereLight = new THREE.HemisphereLight(
      0xffffff,
      0x667755,
      2,
    );
    this.scene.add(this.hemisphereLight);

    this.sunLight = new THREE.DirectionalLight(0xffffff, 2);
    this.sunLight.position.set(-300, 500, -200);
    this.scene.add(this.sunLight);

    this.aircraft = new Aircraft();
    this.scene.add(this.aircraft.object);

    this.trafficRenderer = new TrafficRenderer(this.scene);

    const inputController = new InputController();
    this.inputController = inputController;

    this.simulation = new Simulation(
      createDefaultSimulationConfig(this.aircraft.gearHeight),
      inputController,
    );

    if (import.meta.env.DEV) {
      window.__FLYBY_QA__ = Object.freeze({
        getTelemetry: () => this.simulation.getTelemetry(),
        getStealth: () => {
          const s = this.simulation.getStealthState();
          return {
            mode: s.mode,
            enabled: s.enabled,
            signature: s.signature,
            signaturePercent: s.signaturePercent,
            status: s.status,
          };
        },
        getOpposingSensors: () => {
          const o = this.simulation.getOpposingSensorAssessment();
          return {
            status: o.status,
            maxConfidence: o.maxConfidence,
            confidencePercent: o.confidencePercent,
            detectingCount: o.detectingCount,
            trackingCount: o.trackingCount,
          };
        },
        getTrafficCount: () => this.simulation.getTrafficSnapshots().length,
      });
    }

    this.aircraft.setPose(
      this.simulation.state.position,
      this.simulation.state.orientation,
    );

    this.cameraController = new CameraController(
      this.camera,
      this.aircraft.object,
      this.renderer.domElement,
    );

    this.applyVisualSettings(this.visualSettings, false);
    this.enterMainMenu(false);

    const initialTelemetry = this.simulation.getTelemetry();
    const initialTraffic = this.simulation.getTrafficSnapshots();
    const initialStealth = this.simulation.getStealthState();
    const initialSensors = this.simulation.getOpposingSensorAssessment();
    const initialRadarFrame = computeRadarFrame(
      initialTelemetry,
      initialTraffic,
      initialStealth,
      this.radarHud.currentRangeNm,
      this.radarHud.currentOrientationMode,
      { previousStates: this.radarHud.previousContactStates },
    );
    this.trafficRenderer.sync(initialTraffic, this.camera.position);
    this.hud.update(initialTelemetry);
    this.hud.updateStealth(initialStealth, initialSensors);
    this.hud.updateApproachGuidance(
      computeApproachGuidance(initialTelemetry, this.activeTargetBeaconId),
    );
    this.radarHud.update(
      initialRadarFrame,
      true,
      { x: initialTelemetry.position.x, z: initialTelemetry.position.z },
      this.activeTargetBeaconId,
    );
    this.avionicsMfd.update(
      this.avionics.update(
        initialTelemetry,
        initialStealth,
        initialSensors,
        initialRadarFrame,
        this.simulation.getTrafficAlerts(),
      ),
    );

    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleSystemKeyDown);
    window.addEventListener('pointerdown', this.handleFirstGesture, { once: true });
  }

  start(): void {
    if (this.running || this.disposed) return;

    this.running = true;
    this.clock.start();
    this.tick();
  }

  stop(): void {
    this.running = false;
    cancelAnimationFrame(this.animationFrameId);
    this.clock.stop();
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.stop();

    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleSystemKeyDown);
    window.removeEventListener('pointerdown', this.handleFirstGesture);
    this.quickBar.removeEventListener('click', this.handleQuickBarClick);

    this.cameraController.dispose();
    this.trafficRenderer.dispose();
    this.waypointMarker.dispose();
    this.simulation.dispose();
    this.avionicsMfd.dispose();
    this.radarHud.dispose();
    this.hud.dispose();
    this.missionPanel.dispose();
    this.flightHelp.dispose();
    this.mainMenu.dispose();
    this.audio.dispose();

    this.stealthVignette.remove();
    this.quickBar.remove();
    this.crashBanner.remove();

    disposeSceneResources(this.scene);

    if (import.meta.env.DEV && window.__FLYBY_QA__) {
      delete window.__FLYBY_QA__;
    }

    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private spawnAtLocation(location: SpawnLocation): void {
    this.currentSpawn = location;
    const state = this.simulation.state;

    if (location === 'carrier') {
      state.position.set(0, this.aircraft.gearHeight + CARRIER_DECK_SURFACE_HEIGHT, 340);
    } else {
      const sp = getAirfieldTakeoffSpawn(location);
      if (sp) {
        state.position.set(sp.x, sp.y + this.aircraft.gearHeight, sp.z);
      }
    }

    state.velocity.set(0, 0, 0);
    state.acceleration.set(0, 0, 0);
    state.angularVelocity.set(0, 0, 0);
    state.orientation.identity();
    state.crashed = false;
    state.grounded = true;
    state.throttle = 0;
    state.engineSpool = 0;
    state.afterburnerLevel = 0;
    state.engineMode = 'IDLE';
    state.fuelKg = ENGINE_FUEL_CAPACITY_KG;

    this.previousWaterContact = false;
    this.previousGrounded = true;
    this.crashBanner.hidden = true;
    this.aircraft.setPose(state.position, state.orientation);
    this.cameraController.enterChaseMode();
  }

  private restartCurrent(): void {
    if (this.missions.getState() === 'ACTIVE' || this.missions.getState() === 'FAILED') {
      const m = this.missions.getActiveMission();
      const loc: SpawnLocation =
        m?.startLocation ?? m?.startAirfieldId ?? this.currentSpawn;
      this.spawnAtLocation(loc);
      this.flightRecorder.reset();
      this.missions.restartMission(this.simulation.state.fuelKg);
      this.previousCompletedObjectives = 0;
      if (m) this.syncMissionToNavigation(m);
    } else {
      this.spawnAtLocation(this.currentSpawn);
    }
  }

  private tick = (): void => {
    if (!this.running || this.disposed) return;

    const deltaSeconds = Math.min(this.clock.getDelta(), 0.05);

    this.simulation.update(deltaSeconds);

    this.aircraft.setPose(
      this.simulation.state.position,
      this.simulation.state.orientation,
    );

    const telemetry = this.simulation.getTelemetry();
    const traffic = this.simulation.getTrafficSnapshots();
    const stealth = this.simulation.getStealthState();
    const sensors = this.simulation.getOpposingSensorAssessment();

    this.aircraft.updateEngineEffects(
      deltaSeconds,
      this.simulation.state.throttle,
      telemetry.afterburnerLevel,
      telemetry.engineSpool,
    );
    this.audio.updateEngine(
      telemetry.engineSpool,
      telemetry.afterburnerLevel,
      telemetry.crashed,
    );
    this.stealthVignette.classList.toggle('is-active', stealth.enabled);
    this.crashBanner.hidden = !telemetry.crashed;

    this.cameraController.update(deltaSeconds);
    this.trafficRenderer.sync(traffic, this.camera.position);

    const radarFrame = computeRadarFrame(
      telemetry,
      traffic,
      stealth,
      this.radarHud.currentRangeNm,
      this.radarHud.currentOrientationMode,
      { previousStates: this.radarHud.previousContactStates },
    );

    const nextObj = this.missions.getObjectives().find((o) => !o.completed);
    if (nextObj?.def.targetAirfieldId) {
      this.activeTargetBeaconId = nextObj.def.targetAirfieldId;
    } else if (nextObj?.def.type === 'LAND_ANY_SAFE') {
      this.activeTargetBeaconId = 'carrier-cvx01';
    } else if (this.missions.getState() !== 'ACTIVE') {
      this.activeTargetBeaconId = null;
    }

    // Update 3D floating sky checkpoint ring for active mission objective.
    if (
      this.missions.getState() === 'ACTIVE' &&
      nextObj?.def.type === 'REACH_WAYPOINT' &&
      nextObj.def.targetX !== undefined &&
      nextObj.def.targetZ !== undefined
    ) {
      this.waypointMarker.setTarget(nextObj.def.targetX, 650, nextObj.def.targetZ, true);
    } else if (
      this.missions.getState() === 'ACTIVE' &&
      nextObj?.def.type === 'LAND_AIRFIELD' &&
      nextObj.def.targetAirfieldId
    ) {
      const af = getAirfieldById(nextObj.def.targetAirfieldId);
      if (af) {
        this.waypointMarker.setTarget(
          af.runway.centerX,
          af.runway.elevationY + 260,
          af.runway.centerZ,
          true,
        );
      }
    } else if (
      this.missions.getState() === 'ACTIVE' &&
      nextObj?.def.type === 'LAND_ANY_SAFE'
    ) {
      this.waypointMarker.setTarget(0, CARRIER_DECK_SURFACE_HEIGHT + 240, 0, true);
    } else {
      this.waypointMarker.setTarget(0, 0, 0, false);
    }
    this.waypointMarker.update(telemetry.simulationTime);

    this.hud.update(telemetry);
    this.hud.updateStealth(stealth, sensors);
    this.hud.updateApproachGuidance(
      computeApproachGuidance(telemetry, this.activeTargetBeaconId),
    );
    this.radarHud.update(
      radarFrame,
      false,
      { x: telemetry.position.x, z: telemetry.position.z },
      this.activeTargetBeaconId,
    );
    this.avionicsMfd.update(
      this.avionics.update(
        telemetry,
        stealth,
        sensors,
        radarFrame,
        this.simulation.getTrafficAlerts(),
      ),
    );
    this.environment.update(
      this.camera.position,
      telemetry.simulationTime,
      deltaSeconds,
    );

    // Touchdown audio feedback
    if (
      telemetry.grounded &&
      !this.previousGrounded &&
      !telemetry.waterContact &&
      telemetry.landingQuality !== 'NONE'
    ) {
      this.audio.playTouchdown(telemetry.landingQuality);
      this.progression.recordLanding(telemetry.onRunway);
    }
    this.previousGrounded = telemetry.grounded;

    if (telemetry.waterContact && !this.previousWaterContact) {
      this.environment.triggerWaterImpact(
        this.simulation.state.position,
        telemetry.waterImpactSpeed,
        telemetry.simulationTime,
      );
      this.audio.playSplash();
    }
    this.previousWaterContact = telemetry.waterContact;

    this.progression.addFlightTime(deltaSeconds);
    const prevMissionState = this.missions.getState();
    const nextMissionState = this.missions.update(deltaSeconds, telemetry, radarFrame);
    if (nextMissionState === 'ACTIVE') {
      this.flightRecorder.record(deltaSeconds, telemetry);
    }
    const objectives = this.missions.getObjectives();
    const completedCount = objectives.filter((o) => o.completed).length;
    if (completedCount > this.previousCompletedObjectives) {
      this.previousCompletedObjectives = completedCount;
      this.audio.playWaypointCaptured();
    }

    this.missionPanel.updateActiveMission(
      nextMissionState,
      this.missions.getActiveMission()?.title ?? null,
      objectives,
    );
    if (
      prevMissionState === 'ACTIVE' &&
      (nextMissionState === 'COMPLETED' || nextMissionState === 'FAILED')
    ) {
      const debrief = this.missions.getDebrief();
      if (debrief) {
        if (nextMissionState === 'COMPLETED') {
          this.progression.recordMissionCompleted(debrief.missionId, debrief.score);
          this.missionPanel.setProfile(this.progression.data, this.progression.rank);
        }
        this.missionPanel.showDebrief(debrief, this.flightRecorder.getSamples());
      }
    }

    const lessonFinished = this.tutorial.evaluate({
      telemetry,
      radarFrame,
      stealth,
      activeMfdPage: this.avionics.mfd.activePage,
      pitchPressed: this.inputController.getInput().pitch !== 0,
    });
    if (lessonFinished) {
      const activeLesson = this.tutorial.getActiveLesson();
      if (activeLesson) {
        this.progression.recordLessonCompleted(activeLesson.id);
        this.missionPanel.setProfile(this.progression.data, this.progression.rank);
        this.audio.playWaypointCaptured();
      }
      this.tutorial.exitLesson();
    }
    this.missionPanel.updateActiveLesson(
      this.tutorial.getActiveLesson(),
      this.tutorial.getCurrentStep(),
      this.tutorial.getStepIndex(),
      this.tutorial.isPaused(),
    );

    this.renderer.render(this.scene, this.camera);

    this.animationFrameId = requestAnimationFrame(this.tick);
  };

  private syncMissionToNavigation(mission: MissionDefinition): void {
    const route: NavWaypoint[] = [];
    for (const obj of mission.objectives) {
      if (obj.type === 'REACH_WAYPOINT' && obj.targetX !== undefined && obj.targetZ !== undefined) {
        route.push({
          id: obj.id,
          label: obj.description.replace(/^Reach |^Pass |^Approach |^Complete /i, '').slice(0, 8).toUpperCase(),
          x: obj.targetX,
          y: 1200,
          z: obj.targetZ,
          targetAltitudeFt: Math.round(1200 * METERS_TO_FEET),
        });
      } else if (obj.type === 'LAND_AIRFIELD' && obj.targetAirfieldId) {
        const af = getAirfieldById(obj.targetAirfieldId);
        if (af) {
          route.push({
            id: obj.id,
            label: af.id === 'aurel-main' ? 'AUREL' : af.id === 'kestrel-strip' ? 'KSTRL' : 'HRBR',
            x: af.runway.centerX,
            y: af.runway.elevationY + 60,
            z: af.runway.centerZ,
            targetAltitudeFt: Math.round((af.runway.elevationY + 60) * METERS_TO_FEET),
          });
        }
      } else if (obj.type === 'LAND_ANY_SAFE') {
        route.push({
          id: obj.id,
          label: 'CVX-01',
          x: 0,
          y: 80,
          z: 0,
          targetAltitudeFt: Math.round(80 * METERS_TO_FEET),
        });
      }
    }
    if (route.length > 0) {
      this.avionics.navigation.setRoute(route);
    }
  }

  private handleFirstGesture = (): void => {
    this.audio.unlock();
  };

  private handleQuickBarClick = (event: MouseEvent): void => {
    this.audio.unlock();
    const target = (event.target as HTMLElement).closest<HTMLElement>('button');
    if (!target) return;
    const spawn = target.dataset.spawn as SpawnLocation | undefined;
    if (spawn) {
      this.spawnAtLocation(spawn);
      return;
    }
    if (target.dataset.quick === 'menu') {
      this.enterMainMenu(false);
    } else if (target.dataset.quick === 'tod') {
      this.cycleTimeOfDay();
    } else if (target.dataset.quick === 'reset') {
      this.restartCurrent();
    } else if (target.dataset.quick === 'mute') {
      const muted = this.audio.toggleMute();
      this.applyVisualSettings(
        {
          ...this.visualSettings,
          audioEnabled: !muted,
        },
        true,
      );
    }
  };

  private handleSystemKeyDown = (event: KeyboardEvent): void => {
    this.audio.unlock();
    if (event.repeat || event.ctrlKey || event.metaKey || event.altKey) return;

    if (event.code === 'KeyT') {
      event.preventDefault();
      this.cycleTimeOfDay();
      return;
    }

    if (event.code === 'Escape') {
      if (this.mainMenu.isOpen()) {
        if (this.mainMenu.isSettingsOpen()) {
          event.preventDefault();
          this.mainMenu.closeSettings();
          this.mainMenu.syncSettings(this.visualSettings);
        }
        return;
      }
      if (event.defaultPrevented || this.flightHelp.hasOpenPanel()) {
        return;
      }
      if (this.missionPanel.isOpen()) {
        event.preventDefault();
        this.missionPanel.close();
        return;
      }
      event.preventDefault();
      this.enterMainMenu(false);
      return;
    }

    if (this.mainMenu.isOpen()) {
      return;
    }

    if (event.code === 'KeyG') {
      event.preventDefault();
      const next = this.simulation.toggleStealth();
      this.audio.playStealthToggle(next === 'STEALTH');
    } else if (event.code === 'KeyR') {
      event.preventDefault();
      this.radarHud.cycleRange();
    } else if (event.code === 'KeyH') {
      event.preventDefault();
      this.radarHud.toggleOrientationMode();
    } else if (event.code === 'Backspace') {
      event.preventDefault();
      this.restartCurrent();
    } else if (event.code === AVIONICS_KEYBINDINGS.pageFlight) {
      this.avionics.mfd.setPage('FLIGHT');
    } else if (event.code === AVIONICS_KEYBINDINGS.pageNavigation) {
      this.avionics.mfd.setPage('NAVIGATION');
    } else if (event.code === AVIONICS_KEYBINDINGS.pageEngine) {
      this.avionics.mfd.setPage('ENGINE');
    } else if (event.code === AVIONICS_KEYBINDINGS.pageRadar) {
      this.avionics.mfd.setPage('RADAR');
    } else if (event.code === AVIONICS_KEYBINDINGS.pageStatus) {
      this.avionics.mfd.setPage('STATUS');
    } else if (event.code === AVIONICS_KEYBINDINGS.cyclePage) {
      this.avionics.mfd.nextPage();
    } else if (event.code === AVIONICS_KEYBINDINGS.cycleWaypoint) {
      this.avionics.navigation.cycleWaypoint();
    } else if (event.code === 'F2') {
      event.preventDefault();
      this.missionPanel.toggle('MISSIONS');
    } else if (event.code === 'F3') {
      event.preventDefault();
      this.missionPanel.toggle('SCHOOL');
    }
  };

  private handleResize = (): void => {
    if (this.disposed) return;

    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(
      resolvePixelRatio(this.visualSettings.graphicsQuality, window.devicePixelRatio),
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);
  };

  private cycleTimeOfDay(): void {
    this.applyVisualSettings(
      {
        ...this.visualSettings,
        timeOfDay: cycleTimeOfDay(this.visualSettings.timeOfDay),
      },
      true,
    );
  }

  private applyVisualSettings(next: VisualSettings, persist: boolean): void {
    this.visualSettings = next;
    if (persist) {
      saveVisualSettings(next);
    }

    this.renderer.setPixelRatio(
      resolvePixelRatio(next.graphicsQuality, window.devicePixelRatio),
    );
    this.renderer.setSize(window.innerWidth, window.innerHeight);

    this.environment.setTimeOfDay(
      next.timeOfDay,
      this.hemisphereLight,
      this.sunLight,
    );
    this.environment.setCloudDensity(next.cloudDensity);
    this.environment.setFogEnabled(next.fogEnabled);

    const muted = !next.audioEnabled;
    this.audio.setMuted(muted);

    this.muteBtn.textContent = muted ? 'SFX OFF' : 'SFX ON';
    this.muteBtn.classList.toggle('is-muted', muted);
    this.timeOfDayBtn.textContent = next.timeOfDay;
    this.timeOfDayBtn.dataset.tod = next.timeOfDay;
    this.mainMenu.syncSettings(next);
  }

  private enterMainMenu(showSettings: boolean): void {
    this.mainMenu.open(showSettings);
    this.inputController.setEnabled(false);
    this.cameraController.setMenuPreview(true);
    this.hud.setVisible(false);
    this.avionicsMfd.setVisible(false);
    this.missionPanel.setVisible(false);
    this.flightHelp.setVisible(false);
    this.quickBar.hidden = true;
  }

  private dismissMainMenu(): void {
    this.mainMenu.close();
    this.cameraController.setMenuPreview(false);
    this.cameraController.enterChaseMode();
    this.inputController.setEnabled(true);
    this.hud.setVisible(true);
    this.avionicsMfd.setVisible(true);
    this.missionPanel.setVisible(true);
    this.flightHelp.setVisible(true);
    this.quickBar.hidden = false;
  }
}
