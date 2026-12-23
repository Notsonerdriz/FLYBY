import * as THREE from 'three';
import { calculateStandardAtmosphere } from '../physics/Atmosphere';
import { ENGINE_FUEL_CAPACITY_KG } from '../physics/EngineModel';
import type { FlightState } from '../physics/FlightModel';
import type { GroundContactResult } from '../physics/GroundHandling';

export interface QaVector3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface QaQuaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface QaTelemetrySnapshot {
  readonly position: QaVector3;
  readonly velocity: QaVector3;
  readonly orientation: QaQuaternion;
  readonly angularVelocity: QaVector3;
  /** True 3D airspeed magnitude |v| in m/s (assuming calm air). */
  readonly airspeed: number;
  /** Ratio of true 3D airspeed to ISA local speed of sound at altitude. */
  readonly mach: number;
  readonly speedOfSoundMps: number;
  /** Magnitude of horizontal world velocity in m/s. */
  readonly groundSpeed: number;
  readonly forwardGroundSpeed: number;
  /** World Y position in metres, relative to the simulator world origin. */
  readonly altitude: number;
  readonly altitudeAGL: number;
  readonly throttle: number;
  readonly engineSpool: number;
  readonly afterburnerLevel: number;
  readonly engineMode: 'IDLE' | 'MIL' | 'AB';
  readonly fuelKg: number;
  readonly fuelPercent: number;
  readonly grounded: boolean;
  readonly onRunway: boolean;
  readonly waterContact: boolean;
  readonly waterImpactSpeed: number;
  readonly crashed: boolean;
  readonly landingImpactSpeed: number;
  readonly landingQuality: 'NONE' | 'SMOOTH' | 'FIRM' | 'HARD';
  readonly physicsSteps: number;
  readonly simulationTime: number;
}

export interface FlybyQaInterface {
  readonly getTelemetry: () => QaTelemetrySnapshot;
  readonly getStealth?: () => {
    mode: 'NORMAL' | 'STEALTH';
    enabled: boolean;
    signature: number;
    signaturePercent: number;
    status: string;
  };
  readonly getOpposingSensors?: () => {
    status: 'CLEAR' | 'CAUTION' | 'DETECTED';
    maxConfidence: number;
    confidencePercent: number;
    detectingCount: number;
    trackingCount: number;
  };
  readonly getTrafficCount?: () => number;
}

declare global {
  interface Window {
    __FLYBY_QA__?: FlybyQaInterface;
  }
}

export function buildQaTelemetrySnapshot(
  state: FlightState,
  groundContact: GroundContactResult,
  physicsSteps: number,
  simulationTime: number,
): QaTelemetrySnapshot {
  // Local aircraft forward is -Z, matching FlightForces.ts
  const localVelocity = state.velocity
    .clone()
    .applyQuaternion(state.orientation.clone().invert());
  const airspeed = state.velocity.length();
  const atmosphere = calculateStandardAtmosphere(state.position.y);
  const mach =
    atmosphere.speedOfSoundMps > 0
      ? airspeed / atmosphere.speedOfSoundMps
      : 0;
  const fuelPercent = THREE.MathUtils.clamp(
    (state.fuelKg / ENGINE_FUEL_CAPACITY_KG) * 100,
    0,
    100,
  );

  return Object.freeze({
    position: Object.freeze({
      x: state.position.x,
      y: state.position.y,
      z: state.position.z,
    }),
    velocity: Object.freeze({
      x: state.velocity.x,
      y: state.velocity.y,
      z: state.velocity.z,
    }),
    orientation: Object.freeze({
      x: state.orientation.x,
      y: state.orientation.y,
      z: state.orientation.z,
      w: state.orientation.w,
    }),
    angularVelocity: Object.freeze({
      x: state.angularVelocity.x,
      y: state.angularVelocity.y,
      z: state.angularVelocity.z,
    }),
    airspeed,
    mach,
    speedOfSoundMps: atmosphere.speedOfSoundMps,
    groundSpeed: Math.hypot(state.velocity.x, state.velocity.z),
    forwardGroundSpeed: -localVelocity.z,
    altitude: state.position.y,
    altitudeAGL: groundContact.altitudeAGL,
    throttle: state.throttle,
    engineSpool: state.engineSpool,
    afterburnerLevel: state.afterburnerLevel,
    engineMode: state.engineMode,
    fuelKg: state.fuelKg,
    fuelPercent,
    grounded: state.grounded,
    onRunway: groundContact.onRunway,
    waterContact: groundContact.waterContact ?? false,
    waterImpactSpeed: groundContact.waterImpactSpeed ?? 0,
    crashed: state.crashed,
    landingImpactSpeed: groundContact.landingImpactSpeed ?? 0,
    landingQuality: groundContact.landingQuality ?? 'NONE',
    physicsSteps,
    simulationTime,
  });
}
