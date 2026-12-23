import * as THREE from 'three';
import {
  buildFlightPlanFromRoute,
  FlightPlanManager,
} from './FlightPlanManager';
import { FormationController } from './FormationController';
import { TrafficAwareness } from './TrafficAwareness';
import { TrafficStateMachine } from './TrafficStateMachine';
import type {
  FlightPlan,
  FormationRole,
  FormationType,
  RegionalAirspaceConfig,
  TrafficAircraftConfig,
  TrafficAircraftSnapshot,
  TrafficBehavior,
  TrafficProximityAlert,
  TrafficReferenceFrame,
  TrafficRoute,
  TrafficWaypoint,
} from './TrafficTypes';

const DEFAULT_GRAVITY_MPS2 = 9.80665;
const MIN_WAYPOINT_CAPTURE_RADIUS_M = 340;
const CAPTURE_SPEED_LEAD_SECONDS = 2.6;
const MAX_BANK_RAD = THREE.MathUtils.degToRad(32);

export const DEFAULT_REGIONAL_AIRSPACE: RegionalAirspaceConfig = {
  halfExtentM: 60000,
  centerX: 0,
  centerZ: 0,
  distantLodThresholdM: 18000,
  distantUpdateIntervalS: 0.2,
};

const DECONFLICTION_INTERVAL_S = 0.2;
const SEPARATION_HORIZONTAL_M = 950;
const SEPARATION_VERTICAL_M = 190;
const PLAYER_SEPARATION_HORIZONTAL_M = 520;
const PLAYER_SEPARATION_VERTICAL_M = 130;

export const DEFAULT_TRAFFIC_ROUTES: readonly TrafficRoute[] = [
  {
    id: 'west-maritime-regional',
    mode: 'transit',
    waypoints: [
      { x: -3800, y: 920, z: 3200 },
      { x: -7200, y: 1120, z: -4800 },
      { x: -4600, y: 1260, z: -13500 },
      { x: 1800, y: 1180, z: -21000 },
    ],
  },
  {
    id: 'east-coastal-regional',
    mode: 'transit',
    waypoints: [
      { x: 4200, y: 1280, z: 2400 },
      { x: 8600, y: 1460, z: -6200 },
      { x: 5400, y: 1620, z: -14800 },
      { x: -1200, y: 1520, z: -22500 },
    ],
  },
  {
    id: 'north-airway-cruise',
    mode: 'transit',
    waypoints: [
      { x: -11500, y: 2450, z: -5800 },
      { x: -2200, y: 2620, z: -7400 },
      { x: 7600, y: 2740, z: -9200 },
      { x: 18200, y: 2680, z: -10800 },
    ],
  },
  {
    id: 'high-express-cruise',
    mode: 'transit',
    waypoints: [
      { x: 10800, y: 3450, z: 4200 },
      { x: 2600, y: 3620, z: -3400 },
      { x: -6400, y: 3560, z: -11800 },
      { x: -16200, y: 3480, z: -20400 },
    ],
  },
  {
    id: 'outer-maritime-patrol',
    mode: 'circuit',
    waypoints: [
      { x: -2400, y: 780, z: -6800 },
      { x: 6400, y: 860, z: -9600 },
      { x: 10200, y: 940, z: 1200 },
      { x: 1800, y: 820, z: 8600 },
      { x: -8400, y: 880, z: 2200 },
    ],
  },
  {
    id: 'southern-corridor-cruise',
    mode: 'transit',
    waypoints: [
      { x: -6800, y: 2920, z: 11200 },
      { x: -800, y: 3080, z: 2600 },
      { x: 4800, y: 3140, z: -6800 },
      { x: 11400, y: 3020, z: -17200 },
    ],
  },
  {
    id: 'far-horizon-regional',
    mode: 'transit',
    waypoints: [
      { x: 7400, y: 1860, z: -2600 },
      { x: 14200, y: 2040, z: -11400 },
      { x: 8800, y: 2120, z: -21200 },
      { x: -3200, y: 1960, z: -26400 },
    ],
  },
];

export const DEFAULT_TRAFFIC_CONFIGS: readonly TrafficAircraftConfig[] = [
  {
    id: 'traffic-sky-204',
    callsign: 'SKY-204',
    aircraftType: 'C-410 Liner',
    category: 'civilian',
    behavior: 'regional',
    cruiseSpeedMps: 138,
    maxTurnRateRadPerSec: 0.14,
    maxClimbRateMps: 18,
    signature: 0.88,
    sensorCapability: 0.45,
    accentColor: 0x7be3ff,
    route: DEFAULT_TRAFFIC_ROUTES[0],
    initialWaypointIndex: 1,
    minAltitudeM: 750,
    maxAltitudeM: 1850,
  },
  {
    id: 'traffic-atlas-1',
    callsign: 'ATLAS-1',
    aircraftType: 'F-24A Sentinel',
    category: 'patrol',
    behavior: 'regional',
    cruiseSpeedMps: 152,
    maxTurnRateRadPerSec: 0.16,
    maxClimbRateMps: 22,
    signature: 0.72,
    sensorCapability: 1.0,
    accentColor: 0x6de8a4,
    route: DEFAULT_TRAFFIC_ROUTES[1],
    initialWaypointIndex: 1,
    minAltitudeM: 800,
    maxAltitudeM: 2100,
    formationId: 'atlas-pair',
    formationType: 'PAIR',
    formationRole: 'LEADER',
    formationSlotIndex: 0,
  },
  {
    id: 'traffic-atlas-2',
    callsign: 'ATLAS-2',
    aircraftType: 'F-24A Sentinel',
    category: 'patrol',
    behavior: 'regional',
    cruiseSpeedMps: 162,
    maxTurnRateRadPerSec: 0.22,
    maxClimbRateMps: 26,
    signature: 0.68,
    sensorCapability: 0.95,
    accentColor: 0x6de8a4,
    route: DEFAULT_TRAFFIC_ROUTES[1],
    initialWaypointIndex: 1,
    minAltitudeM: 800,
    maxAltitudeM: 2100,
    formationId: 'atlas-pair',
    formationType: 'PAIR',
    formationRole: 'WINGMAN',
    formationLeaderId: 'traffic-atlas-1',
    formationSlotIndex: 1,
  },
  {
    id: 'traffic-nomad-4',
    callsign: 'NOMAD-4',
    aircraftType: 'T-780 Transport',
    category: 'civilian',
    behavior: 'cruise',
    cruiseSpeedMps: 188,
    maxTurnRateRadPerSec: 0.1,
    maxClimbRateMps: 22,
    signature: 0.94,
    sensorCapability: 0.4,
    accentColor: 0xffbe5c,
    route: DEFAULT_TRAFFIC_ROUTES[2],
    initialWaypointIndex: 1,
    minAltitudeM: 2100,
    maxAltitudeM: 3600,
  },
  {
    id: 'traffic-orion-1',
    callsign: 'ORION-1',
    aircraftType: 'X-14 Survey',
    category: 'research',
    behavior: 'cruise',
    cruiseSpeedMps: 196,
    maxTurnRateRadPerSec: 0.1,
    maxClimbRateMps: 24,
    signature: 0.82,
    sensorCapability: 0.82,
    accentColor: 0xaad4ff,
    route: DEFAULT_TRAFFIC_ROUTES[3],
    initialWaypointIndex: 1,
    minAltitudeM: 2800,
    maxAltitudeM: 4200,
    formationId: 'orion-vic',
    formationType: 'VIC3',
    formationRole: 'LEADER',
    formationSlotIndex: 0,
  },
  {
    id: 'traffic-orion-2',
    callsign: 'ORION-2',
    aircraftType: 'X-14 Survey',
    category: 'research',
    behavior: 'cruise',
    cruiseSpeedMps: 206,
    maxTurnRateRadPerSec: 0.18,
    maxClimbRateMps: 26,
    signature: 0.78,
    sensorCapability: 0.78,
    accentColor: 0xaad4ff,
    route: DEFAULT_TRAFFIC_ROUTES[3],
    initialWaypointIndex: 1,
    minAltitudeM: 2800,
    maxAltitudeM: 4200,
    formationId: 'orion-vic',
    formationType: 'VIC3',
    formationRole: 'WINGMAN',
    formationLeaderId: 'traffic-orion-1',
    formationSlotIndex: 1,
  },
  {
    id: 'traffic-orion-3',
    callsign: 'ORION-3',
    aircraftType: 'X-14 Survey',
    category: 'research',
    behavior: 'cruise',
    cruiseSpeedMps: 206,
    maxTurnRateRadPerSec: 0.18,
    maxClimbRateMps: 26,
    signature: 0.78,
    sensorCapability: 0.78,
    accentColor: 0xaad4ff,
    route: DEFAULT_TRAFFIC_ROUTES[3],
    initialWaypointIndex: 1,
    minAltitudeM: 2800,
    maxAltitudeM: 4200,
    formationId: 'orion-vic',
    formationType: 'VIC3',
    formationRole: 'WINGMAN',
    formationLeaderId: 'traffic-orion-1',
    formationSlotIndex: 2,
  },
  {
    id: 'traffic-vex-12',
    callsign: 'VEX-12',
    aircraftType: 'S-9 Recon',
    category: 'patrol',
    behavior: 'patrol',
    cruiseSpeedMps: 132,
    maxTurnRateRadPerSec: 0.17,
    maxClimbRateMps: 24,
    signature: 0.52,
    sensorCapability: 1.05,
    accentColor: 0x6de8a4,
    route: DEFAULT_TRAFFIC_ROUTES[4],
    initialWaypointIndex: 1,
    minAltitudeM: 520,
    maxAltitudeM: 1280,
  },
  {
    id: 'traffic-meridian-8',
    callsign: 'MRD-8',
    aircraftType: 'C-520 Express',
    category: 'civilian',
    behavior: 'cruise',
    cruiseSpeedMps: 196,
    maxTurnRateRadPerSec: 0.1,
    maxClimbRateMps: 20,
    signature: 0.9,
    sensorCapability: 0.42,
    accentColor: 0xffbe5c,
    route: DEFAULT_TRAFFIC_ROUTES[5],
    initialWaypointIndex: 1,
    minAltitudeM: 2400,
    maxAltitudeM: 3800,
  },
  {
    id: 'traffic-pelican-5',
    callsign: 'PLC-5',
    aircraftType: 'R-31 Maritime',
    category: 'research',
    behavior: 'regional',
    cruiseSpeedMps: 164,
    maxTurnRateRadPerSec: 0.14,
    maxClimbRateMps: 22,
    signature: 0.66,
    sensorCapability: 0.78,
    accentColor: 0x7be3ff,
    route: DEFAULT_TRAFFIC_ROUTES[6],
    initialWaypointIndex: 1,
    minAltitudeM: 1350,
    maxAltitudeM: 2550,
  },
];

function wrapAngleRad(angle: number): number {
  let result = angle % (Math.PI * 2);
  if (result > Math.PI) result -= Math.PI * 2;
  if (result < -Math.PI) result += Math.PI * 2;
  return result;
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

function hashString(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i += 1) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function inferBehavior(config: TrafficAircraftConfig): TrafficBehavior {
  if (config.behavior) return config.behavior;
  if (config.route.mode === 'circuit') return 'patrol';
  return config.category === 'civilian' ? 'cruise' : 'regional';
}

function defaultSensorCapability(category: TrafficAircraftConfig['category']): number {
  if (category === 'patrol') return 1.0;
  if (category === 'research') return 0.82;
  return 0.45;
}

function defaultAircraftType(category: TrafficAircraftConfig['category']): string {
  if (category === 'patrol') return 'F-24A Sentinel';
  if (category === 'research') return 'X-14 Survey';
  return 'C-410 Liner';
}

interface TrafficAircraftRuntime {
  readonly config: TrafficAircraftConfig;
  readonly aircraftType: string;
  readonly behavior: TrafficBehavior;
  readonly sensorCapability: number;
  readonly stateMachine: TrafficStateMachine;
  readonly rand: () => number;
  plan: FlightPlan;
  routeId: string;
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  orientation: THREE.Quaternion;
  headingRad: number;
  pitchRad: number;
  bankRad: number;
  routesCompleted: number;
  timeOnCurrentLeg: number;
  lastWaypointDist: number;
  distantAccumDt: number;
  deconflictionYawBias: number;
  deconflictionAltBias: number;
  formationId: string | null;
  formationType: FormationType | null;
  formationRole: FormationRole;
  formationLeaderId: string | null;
  formationSlotIndex: number;
  active: boolean;
}

/**
 * AI Traffic v2 Manager coordinating independent flight plans, local-frame
 * formations, state machine transitions, separation deconfliction, and
 * player proximity alerts inside a configurable regional airspace.
 */
export class TrafficManager {
  private readonly entities: TrafficAircraftRuntime[] = [];
  private readonly entityById = new Map<string, TrafficAircraftRuntime>();
  private readonly callsigns = new Set<string>();
  private readonly airspace: Required<RegionalAirspaceConfig>;
  private readonly flightPlans = new FlightPlanManager();
  private readonly formations = new FormationController();
  private readonly awareness = new TrafficAwareness();
  private readonly euler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly slotTarget = new THREE.Vector3();

  private maxPopulation: number;
  private deconflictionTimer = 0;
  private lastAlerts: TrafficProximityAlert[] = [];

  constructor(
    configs: readonly TrafficAircraftConfig[] = DEFAULT_TRAFFIC_CONFIGS,
    maxPopulation = configs.length,
    airspace: RegionalAirspaceConfig = DEFAULT_REGIONAL_AIRSPACE,
  ) {
    this.maxPopulation = Math.max(0, maxPopulation);
    this.airspace = {
      halfExtentM: airspace.halfExtentM,
      centerX: airspace.centerX ?? 0,
      centerZ: airspace.centerZ ?? 0,
      distantLodThresholdM: airspace.distantLodThresholdM ?? 18000,
      distantUpdateIntervalS: airspace.distantUpdateIntervalS ?? 0.2,
    };
    for (const config of configs) {
      this.addAircraft(config);
    }
    this.alignInitialFormations();
  }

  get population(): number {
    return this.entities.length;
  }

  get airspaceConfig(): Readonly<Required<RegionalAirspaceConfig>> {
    return this.airspace;
  }

  setMaxPopulation(limit: number): void {
    this.maxPopulation = Math.max(0, Math.floor(limit));
    for (let i = 0; i < this.entities.length; i += 1) {
      this.entities[i].active = i < this.maxPopulation;
    }
  }

  addAircraft(config: TrafficAircraftConfig): boolean {
    if (config.route.waypoints.length < 2) {
      throw new Error(`Traffic route "${config.route.id}" requires at least 2 waypoints.`);
    }
    if (this.entityById.has(config.id) || this.callsigns.has(config.callsign)) {
      return false;
    }

    const entity = this.createRuntime(config);
    entity.active = this.entities.length < this.maxPopulation;
    this.entities.push(entity);
    this.entityById.set(config.id, entity);
    this.callsigns.add(config.callsign);
    return true;
  }

  removeAircraft(id: string): boolean {
    const index = this.entities.findIndex((entity) => entity.config.id === id);
    if (index === -1) return false;
    const [removed] = this.entities.splice(index, 1);
    this.entityById.delete(removed.config.id);
    this.callsigns.delete(removed.config.callsign);
    return true;
  }

  getProximityAlerts(): readonly TrafficProximityAlert[] {
    return this.lastAlerts;
  }

  update(deltaSeconds: number, observer?: TrafficReferenceFrame): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;

    this.deconflictionTimer += deltaSeconds;
    const shouldCheckTraffic = this.deconflictionTimer >= DECONFLICTION_INTERVAL_S;
    if (shouldCheckTraffic) {
      this.deconflictionTimer = 0;
      this.updateDeconfliction(observer);
    }

    const lodThreshold = this.airspace.distantLodThresholdM;
    const lodInterval = this.airspace.distantUpdateIntervalS;

    for (const entity of this.entities) {
      if (!entity.active) continue;

      if (observer) {
        const distFromObserver = Math.hypot(
          entity.position.x - observer.position.x,
          entity.position.z - observer.position.z,
        );
        if (distFromObserver > lodThreshold) {
          entity.distantAccumDt += deltaSeconds;
          if (entity.distantAccumDt < lodInterval) continue;
          const stepDt = entity.distantAccumDt;
          entity.distantAccumDt = 0;
          this.stepAircraft(entity, stepDt);
          continue;
        }
      }

      if (entity.distantAccumDt > 0) {
        const combinedDt = entity.distantAccumDt + deltaSeconds;
        entity.distantAccumDt = 0;
        this.stepAircraft(entity, combinedDt);
      } else {
        this.stepAircraft(entity, deltaSeconds);
      }
    }

    if (shouldCheckTraffic && observer) {
      this.lastAlerts = this.awareness.evaluatePlayerProximity(
        observer,
        this.getSnapshots(),
      );
    } else if (!observer) {
      this.lastAlerts = [];
    }
  }

  getSnapshots(): TrafficAircraftSnapshot[] {
    const snapshots: TrafficAircraftSnapshot[] = [];
    for (const entity of this.entities) {
      if (!entity.active) continue;
      const headingDeg = (THREE.MathUtils.radToDeg(entity.headingRad) + 360) % 360;
      snapshots.push(
        Object.freeze({
          id: entity.config.id,
          callsign: entity.config.callsign,
          aircraftType: entity.aircraftType,
          category: entity.config.category,
          behavior: entity.behavior,
          state: entity.stateMachine.state,
          position: Object.freeze({
            x: entity.position.x,
            y: entity.position.y,
            z: entity.position.z,
          }),
          velocity: Object.freeze({
            x: entity.velocity.x,
            y: entity.velocity.y,
            z: entity.velocity.z,
          }),
          orientation: Object.freeze({
            x: entity.orientation.x,
            y: entity.orientation.y,
            z: entity.orientation.z,
            w: entity.orientation.w,
          }),
          headingDeg,
          altitudeM: entity.position.y,
          speedMps: entity.velocity.length(),
          bankDeg: THREE.MathUtils.radToDeg(entity.bankRad),
          signature: entity.config.signature,
          sensorCapability: entity.sensorCapability,
          accentColor: entity.config.accentColor,
          routeId: entity.routeId,
          flightPlanId: entity.plan.planId,
          routeMode: entity.config.route.mode,
          activeWaypointIndex: entity.plan.currentWaypointIndex,
          routesCompleted: entity.routesCompleted,
          formationId: entity.formationId,
          formationRole: entity.formationRole,
          active: entity.active,
        }),
      );
    }
    return snapshots;
  }

  reset(): void {
    this.deconflictionTimer = 0;
    this.lastAlerts = [];
    for (let i = 0; i < this.entities.length; i += 1) {
      const fresh = this.createRuntime(this.entities[i].config);
      fresh.active = i < this.maxPopulation;
      this.entities[i] = fresh;
      this.entityById.set(fresh.config.id, fresh);
    }
    this.alignInitialFormations();
  }

  private alignInitialFormations(): void {
    for (const entity of this.entities) {
      if (entity.formationRole !== 'WINGMAN' || !entity.formationLeaderId || !entity.formationType) {
        continue;
      }
      const leader = this.entityById.get(entity.formationLeaderId);
      if (!leader) {
        entity.formationRole = 'SOLO';
        continue;
      }
      this.formations.getWorldSlotPosition(
        leader.position,
        leader.headingRad,
        entity.formationType,
        entity.formationSlotIndex,
        this.slotTarget,
      );
      entity.position.copy(this.slotTarget);
      entity.headingRad = leader.headingRad;
      entity.pitchRad = leader.pitchRad;
      entity.bankRad = leader.bankRad;
      entity.velocity.copy(leader.velocity);
      entity.orientation.copy(leader.orientation);
    }
  }

  private createRuntime(config: TrafficAircraftConfig): TrafficAircraftRuntime {
    const waypoints = config.route.waypoints.map((wp) => ({ ...wp }));
    const startWp = waypoints[0];
    const targetIdx = THREE.MathUtils.clamp(
      config.initialWaypointIndex ?? 1,
      1,
      waypoints.length - 1,
    );
    const targetWp = waypoints[targetIdx];

    const dx = targetWp.x - startWp.x;
    const dy = targetWp.y - startWp.y;
    const dz = targetWp.z - startWp.z;
    const headingRad = Math.atan2(dx, -dz);
    const horizDist = Math.max(1e-3, Math.hypot(dx, dz));
    const pitchRad = THREE.MathUtils.clamp(Math.atan2(dy, horizDist), -0.25, 0.25);

    const speed = config.cruiseSpeedMps;
    const velocity = new THREE.Vector3(
      Math.sin(headingRad) * Math.cos(pitchRad) * speed,
      Math.sin(pitchRad) * speed,
      -Math.cos(headingRad) * Math.cos(pitchRad) * speed,
    );

    this.euler.set(pitchRad, -headingRad, 0, 'YXZ');
    const orientation = new THREE.Quaternion().setFromEuler(this.euler);

    const role: FormationRole = config.formationRole ?? 'SOLO';
    const captureRadius = Math.max(
      MIN_WAYPOINT_CAPTURE_RADIUS_M,
      speed * CAPTURE_SPEED_LEAD_SECONDS,
    );
    const plan = buildFlightPlanFromRoute(
      `${config.route.id}-plan-0`,
      config.id,
      waypoints,
      speed,
      targetIdx,
      captureRadius,
    );

    const sm = new TrafficStateMachine('SPAWNING');
    sm.transition(role === 'WINGMAN' ? 'FORMATION' : 'NAVIGATING');

    return {
      config,
      aircraftType: config.aircraftType ?? defaultAircraftType(config.category),
      behavior: inferBehavior(config),
      sensorCapability:
        config.sensorCapability ?? defaultSensorCapability(config.category),
      stateMachine: sm,
      rand: createSeededRandom(hashString(config.id) ^ 0x9e3779b9),
      plan,
      routeId: config.route.id,
      position: new THREE.Vector3(startWp.x, startWp.y, startWp.z),
      velocity,
      orientation,
      headingRad,
      pitchRad,
      bankRad: 0,
      routesCompleted: 0,
      timeOnCurrentLeg: 0,
      lastWaypointDist: horizDist,
      distantAccumDt: 0,
      deconflictionYawBias: 0,
      deconflictionAltBias: 0,
      formationId: config.formationId ?? null,
      formationType: config.formationType ?? null,
      formationRole: role,
      formationLeaderId: config.formationLeaderId ?? null,
      formationSlotIndex: config.formationSlotIndex ?? 0,
      active: true,
    };
  }

  private getAltitudeBounds(config: TrafficAircraftConfig): [number, number] {
    const firstAlt = config.route.waypoints[0].y;
    const minAlt = config.minAltitudeM ?? Math.max(350, firstAlt - 450);
    const maxAlt = config.maxAltitudeM ?? Math.max(minAlt + 400, firstAlt + 650);
    return [minAlt, maxAlt];
  }

  private generateContinuationRoute(entity: TrafficAircraftRuntime): TrafficWaypoint[] {
    const [minAlt, maxAlt] = this.getAltitudeBounds(entity.config);
    const rand = entity.rand;
    const nextWaypoints: TrafficWaypoint[] = [];

    let cursorX = entity.position.x;
    let cursorZ = entity.position.z;
    let legHeading = entity.headingRad;

    const legCount = entity.behavior === 'regional' ? 4 : 3;
    const minLegLen =
      entity.behavior === 'cruise'
        ? 12000
        : entity.behavior === 'regional'
          ? 7000
          : 5500;
    const maxLegLen =
      entity.behavior === 'cruise'
        ? 22000
        : entity.behavior === 'regional'
          ? 13500
          : 11000;

    const { centerX, centerZ, halfExtentM } = this.airspace;
    const softBoundary = halfExtentM * 0.85;

    for (let i = 0; i < legCount; i += 1) {
      const offsetX = cursorX - centerX;
      const offsetZ = cursorZ - centerZ;
      const outsideSoftBoundary =
        Math.abs(offsetX) > softBoundary || Math.abs(offsetZ) > softBoundary;

      let headingDelta: number;
      if (outsideSoftBoundary) {
        const bearingToCenter = Math.atan2(centerX - cursorX, -(centerZ - cursorZ));
        const err = wrapAngleRad(bearingToCenter - legHeading);
        headingDelta = THREE.MathUtils.clamp(err * 0.72, -0.8, 0.8);
      } else if (entity.behavior === 'cruise') {
        headingDelta = (rand() - 0.5) * 0.44;
      } else if (entity.behavior === 'regional') {
        headingDelta = (rand() - 0.5) * 1.1;
      } else {
        const turnSign = (entity.routesCompleted + i) % 2 === 0 ? 1 : -1;
        headingDelta = turnSign * (0.52 + rand() * 0.5);
      }

      legHeading = wrapAngleRad(legHeading + headingDelta);
      const legLength = THREE.MathUtils.lerp(minLegLen, maxLegLen, rand());
      cursorX += Math.sin(legHeading) * legLength;
      cursorZ -= Math.cos(legHeading) * legLength;
      const alt = THREE.MathUtils.lerp(minAlt, maxAlt, rand());
      nextWaypoints.push({ x: cursorX, y: alt, z: cursorZ });
    }

    return nextWaypoints;
  }

  private updateDeconfliction(observer?: TrafficReferenceFrame): void {
    for (const entity of this.entities) {
      entity.deconflictionYawBias = 0;
      entity.deconflictionAltBias = 0;
    }

    for (let i = 0; i < this.entities.length; i += 1) {
      const a = this.entities[i];
      if (!a.active) continue;

      for (let j = i + 1; j < this.entities.length; j += 1) {
        const b = this.entities[j];
        if (!b.active) continue;

        // Formation wingmen stay tight with their own flight members.
        if (a.formationId && a.formationId === b.formationId) continue;

        const dx = b.position.x - a.position.x;
        const dy = b.position.y - a.position.y;
        const dz = b.position.z - a.position.z;
        const distXZ = Math.hypot(dx, dz);

        if (distXZ < SEPARATION_HORIZONTAL_M && Math.abs(dy) < SEPARATION_VERTICAL_M) {
          const proximity = 1 - distXZ / SEPARATION_HORIZONTAL_M;
          const bearingAB = Math.atan2(dx, -dz);
          const rel = wrapAngleRad(bearingAB - a.headingRad);
          const nudge = (rel >= 0 ? -1 : 1) * 0.2 * proximity;
          a.deconflictionYawBias += nudge;
          b.deconflictionYawBias -= nudge;
          const altSign = dy >= 0 ? -1 : 1;
          a.deconflictionAltBias += altSign * 80 * proximity;
          b.deconflictionAltBias -= altSign * 80 * proximity;
        }
      }

      if (observer) {
        const dx = observer.position.x - a.position.x;
        const dy = observer.position.y - a.position.y;
        const dz = observer.position.z - a.position.z;
        const distXZ = Math.hypot(dx, dz);
        if (
          distXZ < PLAYER_SEPARATION_HORIZONTAL_M &&
          Math.abs(dy) < PLAYER_SEPARATION_VERTICAL_M
        ) {
          const proximity = 1 - distXZ / PLAYER_SEPARATION_HORIZONTAL_M;
          const bearingToPlayer = Math.atan2(dx, -dz);
          const rel = wrapAngleRad(bearingToPlayer - a.headingRad);
          a.deconflictionYawBias += (rel >= 0 ? -1 : 1) * 0.28 * proximity;
          a.deconflictionAltBias += (dy >= 0 ? -1 : 1) * 100 * proximity;
        }
      }
    }
  }

  private stepAircraft(entity: TrafficAircraftRuntime, dt: number): void {
    entity.stateMachine.tick(dt);

    const hasConflict =
      Math.abs(entity.deconflictionYawBias) > 0.04 ||
      Math.abs(entity.deconflictionAltBias) > 15;

    if (entity.formationRole === 'WINGMAN' && entity.formationLeaderId && entity.formationType) {
      const leader = this.entityById.get(entity.formationLeaderId);
      if (leader && leader.active) {
        this.stepFormationWingman(entity, leader, dt, hasConflict);
        return;
      }
      // Leader absent -> revert gracefully to independent navigation.
      entity.formationRole = 'SOLO';
      entity.stateMachine.transition('NAVIGATING', true);
    }

    let wp = this.flightPlans.getCurrentWaypoint(entity.plan);
    if (!wp) {
      this.assignContinuationPlan(entity);
      wp = this.flightPlans.getCurrentWaypoint(entity.plan)!;
    }

    const captureRadius = wp.acceptanceRadiusM;
    const dx = wp.position.x - entity.position.x;
    const dz = wp.position.z - entity.position.z;
    const horizDist = Math.hypot(dx, dz);
    entity.timeOnCurrentLeg += dt;

    const overshotClose =
      horizDist <= captureRadius * 2.2 &&
      entity.timeOnCurrentLeg > 2.0 &&
      horizDist > entity.lastWaypointDist + 1.5;

    const completed = this.flightPlans.update(
      entity.plan,
      horizDist,
      dt,
      overshotClose,
    );

    if (completed) {
      this.assignContinuationPlan(entity);
      wp = this.flightPlans.getCurrentWaypoint(entity.plan)!;
      entity.timeOnCurrentLeg = 0;
      entity.lastWaypointDist = Math.hypot(
        wp.position.x - entity.position.x,
        wp.position.z - entity.position.z,
      );
    } else if (entity.plan.status === 'HOLDING') {
      entity.stateMachine.transition('HOLDING');
      entity.lastWaypointDist = horizDist;
    } else {
      const nextWp = this.flightPlans.getCurrentWaypoint(entity.plan);
      if (nextWp && nextWp !== wp) {
        wp = nextWp;
        entity.timeOnCurrentLeg = 0;
        entity.lastWaypointDist = Math.hypot(
          wp.position.x - entity.position.x,
          wp.position.z - entity.position.z,
        );
      } else {
        entity.lastWaypointDist = horizDist;
      }
    }

    // Update behaviour state machine smoothly.
    if (hasConflict) {
      entity.stateMachine.transition('AVOIDING');
    } else if (entity.stateMachine.state === 'AVOIDING') {
      entity.stateMachine.transition('RETURNING_TO_ROUTE');
    } else if (entity.plan.status === 'ACTIVE') {
      const altError = wp.altitudeM - entity.position.y;
      if (altError > 120) entity.stateMachine.transition('CLIMBING');
      else if (entity.behavior === 'cruise') entity.stateMachine.transition('CRUISE');
      else entity.stateMachine.transition('NAVIGATING');
    }

    const targetX = wp.position.x;
    const targetY = wp.altitudeM + entity.deconflictionAltBias;
    const targetZ = wp.position.z;
    this.steerToward(entity, targetX, targetY, targetZ, entity.config.cruiseSpeedMps, dt);
  }

  private stepFormationWingman(
    entity: TrafficAircraftRuntime,
    leader: TrafficAircraftRuntime,
    dt: number,
    hasConflict: boolean,
  ): void {
    if (hasConflict) entity.stateMachine.transition('AVOIDING');
    else entity.stateMachine.transition('FORMATION');

    this.formations.getWorldSlotPosition(
      leader.position,
      leader.headingRad,
      entity.formationType!,
      entity.formationSlotIndex,
      this.slotTarget,
    );

    const dx = this.slotTarget.x - entity.position.x;
    const dy = this.slotTarget.y - entity.position.y;
    const dz = this.slotTarget.z - entity.position.z;
    const slotError = Math.hypot(dx, dz);

    // Match leader speed and smoothly close any slot lag without snapping.
    const forwardErr = dx * Math.sin(leader.headingRad) - dz * Math.cos(leader.headingRad);
    const speedAdjust = THREE.MathUtils.clamp(forwardErr * 0.25, -24, 28);
    const targetSpeed = THREE.MathUtils.clamp(
      leader.velocity.length() + speedAdjust,
      entity.config.cruiseSpeedMps * 0.65,
      entity.config.cruiseSpeedMps * 1.3,
    );

    // Blend aim point smoothly from slot position onto leader heading when tightly locked.
    const lookAhead = THREE.MathUtils.lerp(800, 140, THREE.MathUtils.clamp(slotError / 400, 0, 1));
    const aimX = this.slotTarget.x + Math.sin(leader.headingRad) * lookAhead;
    const aimZ = this.slotTarget.z - Math.cos(leader.headingRad) * lookAhead;
    const aimY = this.slotTarget.y + dy * 0.1 + entity.deconflictionAltBias;

    this.steerToward(entity, aimX, aimY, aimZ, targetSpeed, dt);
  }

  private steerToward(
    entity: TrafficAircraftRuntime,
    targetX: number,
    targetY: number,
    targetZ: number,
    speed: number,
    dt: number,
  ): void {
    const toX = targetX - entity.position.x;
    const toY = targetY - entity.position.y;
    const toZ = targetZ - entity.position.z;
    const distXZ = Math.max(1e-3, Math.hypot(toX, toZ));

    const desiredHeading = wrapAngleRad(
      Math.atan2(toX, -toZ) + entity.deconflictionYawBias,
    );
    const headingError = wrapAngleRad(desiredHeading - entity.headingRad);
    const maxTurnStep = entity.config.maxTurnRateRadPerSec * dt;
    const turnStep = THREE.MathUtils.clamp(headingError, -maxTurnStep, maxTurnStep);
    entity.headingRad = wrapAngleRad(entity.headingRad + turnStep);
    const actualTurnRate = turnStep / dt;

    const targetBank = THREE.MathUtils.clamp(
      -Math.atan((speed * actualTurnRate) / DEFAULT_GRAVITY_MPS2),
      -MAX_BANK_RAD,
      MAX_BANK_RAD,
    );
    entity.bankRad = THREE.MathUtils.lerp(
      entity.bankRad,
      targetBank,
      Math.min(dt * 3.0, 1),
    );

    const timeToWp = Math.max(distXZ / Math.max(speed, 1), 2.5);
    const desiredVy = THREE.MathUtils.clamp(
      toY / timeToWp,
      -entity.config.maxClimbRateMps,
      entity.config.maxClimbRateMps,
    );
    const sinPitch = THREE.MathUtils.clamp(
      desiredVy / Math.max(speed, 1),
      -0.32,
      0.32,
    );
    const targetPitch = Math.asin(sinPitch);
    entity.pitchRad = THREE.MathUtils.lerp(
      entity.pitchRad,
      targetPitch,
      Math.min(dt * 2.2, 1),
    );

    const cosPitch = Math.cos(entity.pitchRad);
    entity.velocity.set(
      Math.sin(entity.headingRad) * cosPitch * speed,
      Math.sin(entity.pitchRad) * speed,
      -Math.cos(entity.headingRad) * cosPitch * speed,
    );

    entity.position.addScaledVector(entity.velocity, dt);

    this.euler.set(entity.pitchRad, -entity.headingRad, entity.bankRad, 'YXZ');
    entity.orientation.setFromEuler(this.euler);
  }

  private assignContinuationPlan(entity: TrafficAircraftRuntime): void {
    entity.routesCompleted += 1;
    entity.routeId = `${entity.config.route.id}-seg-${entity.routesCompleted}`;
    const waypoints = this.generateContinuationRoute(entity);
    const captureRadius = Math.max(
      MIN_WAYPOINT_CAPTURE_RADIUS_M,
      entity.config.cruiseSpeedMps * CAPTURE_SPEED_LEAD_SECONDS,
    );
    entity.plan = buildFlightPlanFromRoute(
      `${entity.routeId}-plan`,
      entity.config.id,
      waypoints,
      entity.config.cruiseSpeedMps,
      0,
      captureRadius,
    );
  }
}
