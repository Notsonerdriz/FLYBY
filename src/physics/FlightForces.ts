import * as THREE from 'three';
import type { FlightState } from './FlightModel';
import {
  DEFAULT_AIRCRAFT_CONFIG,
  type AircraftConfig,
} from '../aircraft/AircraftConfig';
import { calculateStandardAtmosphere } from './Atmosphere';

export const SUBSONIC_DRAG_DIVERGENCE_MACH = 0.8;
const TRANSONIC_PEAK_MACH = 1.1;
const SUPERSONIC_MAX_REFERENCE_MACH = 2.0;

const PEAK_WAVE_DRAG_COEFFICIENT = 0.06;
const SUPERSONIC_WAVE_DRAG_COEFFICIENT = 0.04;
const TRANSONIC_LIFT_BUMP = 0.14;
const SUPERSONIC_LIFT_REDUCTION = 0.4;
const SUPERSONIC_INDUCED_DRAG_INCREASE = 1.2;

export interface MachAerodynamics {
  waveDragCoefficient: number;
  liftSlopeScale: number;
  zeroAngleLiftScale: number;
  inducedDragScale: number;
  sideForceScale: number;
}

export interface FlightForces {
  thrust: THREE.Vector3;
  lift: THREE.Vector3;
  drag: THREE.Vector3;
  sideForce: THREE.Vector3;
  gravity: THREE.Vector3;
  total: THREE.Vector3;
  angleOfAttack: number;
  sideslipAngle: number;
  liftCoefficient: number;
  dragCoefficient: number;
  waveDragCoefficient: number;
  atmosphericDensityKgM3: number;
  temperatureK: number;
  pressurePa: number;
  speedOfSoundMps: number;
  mach: number;
}

function smootherstep(edge0: number, edge1: number, x: number): number {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * t * (t * (t * 6 - 15) + 10);
}

export function calculateMachAerodynamics(mach: number): MachAerodynamics {
  if (!Number.isFinite(mach) || mach <= SUBSONIC_DRAG_DIVERGENCE_MACH) {
    return {
      waveDragCoefficient: 0,
      liftSlopeScale: 1,
      zeroAngleLiftScale: 1,
      inducedDragScale: 1,
      sideForceScale: 1,
    };
  }

  // Smooth C2 transonic drag rise from Mach 0.8 to a peak around Mach 1.1,
  // then smooth relaxation toward the Mach 2 supersonic wave-drag plateau.
  const transonicRise = smootherstep(
    SUBSONIC_DRAG_DIVERGENCE_MACH,
    TRANSONIC_PEAK_MACH,
    mach,
  );
  const supersonicRelief = smootherstep(
    TRANSONIC_PEAK_MACH,
    SUPERSONIC_MAX_REFERENCE_MACH,
    mach,
  );
  const waveDragCoefficient =
    transonicRise *
    THREE.MathUtils.lerp(
      PEAK_WAVE_DRAG_COEFFICIENT,
      SUPERSONIC_WAVE_DRAG_COEFFICIENT,
      supersonicRelief,
    );

  // Bounded transonic compressibility lift rise transitioning smoothly into
  // supersonic lift-slope attenuation up to Mach 2.
  const compressibilityProgress = smootherstep(
    SUBSONIC_DRAG_DIVERGENCE_MACH,
    1.15,
    mach,
  );
  const transonicBump =
    TRANSONIC_LIFT_BUMP * Math.sin(Math.PI * compressibilityProgress);
  const supersonicDecay = smootherstep(
    1.0,
    SUPERSONIC_MAX_REFERENCE_MACH,
    mach,
  );
  const zeroAngleLiftScale = 1 - SUPERSONIC_LIFT_REDUCTION * supersonicDecay;
  const liftSlopeScale = zeroAngleLiftScale + transonicBump;

  // Loss of leading-edge suction increases drag-due-to-lift above Mach 0.8.
  const inducedDragScale =
    1 +
    SUPERSONIC_INDUCED_DRAG_INCREASE *
      smootherstep(
        SUBSONIC_DRAG_DIVERGENCE_MACH,
        SUPERSONIC_MAX_REFERENCE_MACH,
        mach,
      );

  return {
    waveDragCoefficient,
    liftSlopeScale,
    zeroAngleLiftScale,
    inducedDragScale,
    sideForceScale: liftSlopeScale,
  };
}

function calculateLiftCoefficient(
  angleOfAttack: number,
  config: AircraftConfig,
  machAero: MachAerodynamics,
): number {
  const linearCoefficient =
    config.zeroAngleLiftCoefficient * machAero.zeroAngleLiftScale +
    config.liftSlopePerRadian * machAero.liftSlopeScale * angleOfAttack;

  const preStallCoefficient = THREE.MathUtils.clamp(
    linearCoefficient,
    config.minLiftCoefficient,
    config.maxLiftCoefficient,
  );

  const stallAngle = THREE.MathUtils.degToRad(config.stallAngleDeg);
  const postStallAngle = THREE.MathUtils.degToRad(config.postStallAngleDeg);
  const absoluteAngle = Math.abs(angleOfAttack);

  if (absoluteAngle <= stallAngle) {
    return preStallCoefficient;
  }

  const stallProgress = THREE.MathUtils.clamp(
    (absoluteAngle - stallAngle) / (postStallAngle - stallAngle),
    0,
    1,
  );

  const postStallCoefficient =
    Math.sign(angleOfAttack) * config.postStallLiftCoefficient;

  return THREE.MathUtils.lerp(
    preStallCoefficient,
    postStallCoefficient,
    stallProgress,
  );
}

export function calculateFlightForces(
  state: FlightState,
  config: AircraftConfig = DEFAULT_AIRCRAFT_CONFIG,
): FlightForces {
  const orientation = state.orientation;

  const forward = new THREE.Vector3(0, 0, -1)
    .applyQuaternion(orientation);

  const bodyUp = new THREE.Vector3(0, 1, 0)
    .applyQuaternion(orientation);

  const velocity = state.velocity;
  const speed = velocity.length();

  const localVelocity = velocity.clone()
    .applyQuaternion(orientation.clone().invert());

  const forwardSpeed = -localVelocity.z;

  // Position Y is the simulation altitude above its sea-level datum.
  const atmosphere = calculateStandardAtmosphere(state.position.y);
  const mach = atmosphere.speedOfSoundMps > 0
    ? speed / atmosphere.speedOfSoundMps
    : 0;
  const machAero = calculateMachAerodynamics(mach);

  let angleOfAttack = 0;
  let sideslipAngle = 0;
  let liftCoefficient = 0;

  if (forwardSpeed > 1) {
    angleOfAttack = Math.atan2(-localVelocity.y, forwardSpeed);
    sideslipAngle = Math.atan2(localVelocity.x, forwardSpeed);
    liftCoefficient = calculateLiftCoefficient(angleOfAttack, config, machAero);
  }

  // Preserve custom aircraft sea-level density while applying ISA altitude scaling.
  const atmosphericDensityKgM3 =
    config.airDensityKgM3 * (atmosphere.densityKgM3 / 1.225);
  const dynamicPressure =
    0.5 * atmosphericDensityKgM3 * speed * speed;

  const engineThrustFactor = state.engineSpool * (1 + state.afterburnerLevel * 0.4);
  const thrust = forward.clone()
    .multiplyScalar(config.maxThrustN * engineThrustFactor);

  const liftDirection = bodyUp.clone();

  if (speed > 0) {
    const airflowDirection = velocity.clone().normalize();
    liftDirection.addScaledVector(
      airflowDirection,
      -bodyUp.dot(airflowDirection),
    );
  }

  const lift = speed > 0 && liftDirection.lengthSq() > 1e-8
    ? liftDirection.normalize().multiplyScalar(
        dynamicPressure * config.wingAreaM2 * liftCoefficient,
      )
    : new THREE.Vector3();

  const dragCoefficient =
    config.parasiticDragCoefficient +
    machAero.waveDragCoefficient +
    config.inducedDragFactor *
      machAero.inducedDragScale *
      liftCoefficient *
      liftCoefficient;

  const drag = speed > 0
    ? velocity.clone().normalize().multiplyScalar(
        -dynamicPressure * config.wingAreaM2 * dragCoefficient,
      )
    : new THREE.Vector3();

  // A positive sideslip means the relative airflow has a body-right
  // component. The aerodynamic side force opposes that lateral airflow.
  // Project the body-right axis onto the plane normal to the airflow so
  // the side force does not accidentally add an axial component.
  const bodyRight = new THREE.Vector3(1, 0, 0)
    .applyQuaternion(orientation);
  const sideForceDirection = bodyRight.clone();

  if (speed > 0) {
    const airflowDirection = velocity.clone().normalize();
    sideForceDirection.addScaledVector(
      airflowDirection,
      -bodyRight.dot(airflowDirection),
    );
  }

  const sideForce = speed > 1 && forwardSpeed > 1 &&
      sideForceDirection.lengthSq() > 1e-8
    ? sideForceDirection.normalize().multiplyScalar(
        -dynamicPressure *
        config.wingAreaM2 *
        config.sideForceCoefficientPerRadian *
        machAero.sideForceScale *
        sideslipAngle,
      )
    : new THREE.Vector3();

  const gravity = new THREE.Vector3(
    0,
    -config.massKg * config.gravityMps2,
    0,
  );

  const total = new THREE.Vector3()
    .add(thrust)
    .add(lift)
    .add(drag)
    .add(sideForce)
    .add(gravity);

  return {
    thrust,
    lift,
    drag,
    sideForce,
    gravity,
    total,
    angleOfAttack,
    sideslipAngle,
    liftCoefficient,
    dragCoefficient,
    waveDragCoefficient: machAero.waveDragCoefficient,
    atmosphericDensityKgM3,
    temperatureK: atmosphere.temperatureK,
    pressurePa: atmosphere.pressurePa,
    speedOfSoundMps: atmosphere.speedOfSoundMps,
    mach,
  };
}

