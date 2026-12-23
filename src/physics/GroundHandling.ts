import * as THREE from 'three';
import type { FlightState } from './FlightModel';

import {
  AIRCRAFT_GROUND_CONTACT_POINTS,
  PLACEHOLDER_GEAR_HEIGHT,
} from '../aircraft/AircraftModel';

import {
  CARRIER_DECK_SURFACE_HEIGHT,
  OCEAN_SURFACE_HEIGHT,
  isOnCarrierDeck,
} from '../world/carrierLayout';
import { sampleOceanHeight } from '../world/Ocean';
import { detectAirfieldSurface } from '../world/airfields/AirfieldManager';

const GROUND_TOLERANCE = 0.015;
const LATERAL_FRICTION = 5.0;
const ROLLING_RESISTANCE = 0.45;
const CARRIER_ROLLOUT_BRAKING = 2.0;
const WATER_SINK_DELAY_SECONDS = 0.65;
const WATER_SINK_SPEED_MPS = 2.6;
const AIRFRAME_SCRAPE_FRICTION = 6.0;
const GROUND_ROLL_LEVEL_RATE = 20.0;

const MIN_GROUND_PITCH = THREE.MathUtils.degToRad(-1.7);
const MAX_GROUND_PITCH = THREE.MathUtils.degToRad(14);

const MIN_UPRIGHT_DOT = Math.cos(
  THREE.MathUtils.degToRad(60),
);

export interface GroundContactResult {
  grounded: boolean;
  onRunway: boolean;
  altitudeAGL: number;
  waterContact?: boolean;
  waterImpactSpeed?: number;
  landingImpactSpeed?: number;
  landingQuality?: 'NONE' | 'SMOOTH' | 'FIRM' | 'HARD';
}

export class GroundHandling {
  private readonly gearScale: number;
  private readonly contactVector = new THREE.Vector3();
  private readonly attitudeEuler = new THREE.Euler(0, 0, 0, 'YXZ');
  private readonly worldContact = new THREE.Vector3();
  private elapsedTime = 0;
  private waterCrashElapsed = 0;
  private landingQuality: 'NONE' | 'SMOOTH' | 'FIRM' | 'HARD' = 'NONE';
  private landingImpactSpeed = 0;
  private wasGrounded = false;

  constructor(
    private readonly gearHeight: number,
  ) {
    this.gearScale = this.gearHeight / PLACEHOLDER_GEAR_HEIGHT;
  }

  update(
    state: FlightState,
    deltaTime: number,
  ): GroundContactResult {
    this.elapsedTime += Math.max(0, deltaTime);

    if (state.crashed) {
      return this.continueWaterSink(state, deltaTime);
    }

    const onCarrierDeck = isOnCarrierDeck(
      state.position.x,
      state.position.z,
    );

    if (onCarrierDeck) {
      return this.resolveSurfaceContact(state, deltaTime, CARRIER_DECK_SURFACE_HEIGHT);
    }

    const airfield = detectAirfieldSurface(state.position.x, state.position.z);
    if (airfield) {
      return this.resolveSurfaceContact(state, deltaTime, airfield.surfaceY);
    }

    return this.resolveWaterContact(state);
  }

  private resolveSurfaceContact(
    state: FlightState,
    deltaTime: number,
    surfaceHeight: number,
  ): GroundContactResult {
    let minSupportHeight =
      surfaceHeight +
      this.getRequiredHeightAboveSurface(state.orientation);

    const touchingDeck =
      state.position.y <= minSupportHeight + GROUND_TOLERANCE;

    const bodyUp = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(state.orientation);
    const upright = bodyUp.y > MIN_UPRIGHT_DOT;
    const descendingTouchdown = touchingDeck && state.velocity.y <= 0;
    const grounded = upright && descendingTouchdown;
    const touchdown = grounded && !this.wasGrounded;
    const touchdownSinkRate = touchdown ? Math.max(0, -state.velocity.y) : 0;

    if (touchdown) {
      this.landingImpactSpeed = touchdownSinkRate;
      this.landingQuality = touchdownSinkRate <= 1.5
        ? 'SMOOTH'
        : touchdownSinkRate <= 3.5
          ? 'FIRM'
          : 'HARD';
      // Landing gear absorbs the vertical touchdown impulse; angular motion is
      // damped so the aircraft settles instead of bouncing off the deck.
      state.velocity.y = 0;
      state.acceleration.y = 0;
      state.angularVelocity.multiplyScalar(
        touchdownSinkRate > 3.5 ? 0.42 : 0.68,
      );
    } else if (!grounded && !touchingDeck) {
      this.landingQuality = 'NONE';
      this.landingImpactSpeed = 0;
    }

    if (grounded) {
      this.enforceGroundAttitude(state, deltaTime);
      minSupportHeight =
        surfaceHeight +
        this.getRequiredHeightAboveSurface(state.orientation);
      this.applyGroundFriction(state, deltaTime);
    } else if (!upright && touchingDeck && state.velocity.y <= 0) {
      this.applyScrapeDamping(state, deltaTime);
    }

    if (state.position.y <= minSupportHeight) {
      state.position.y = minSupportHeight;
      if (state.velocity.y < 0) state.velocity.y = 0;
      if (state.acceleration.y < 0) state.acceleration.y = 0;
    }

    state.grounded = grounded;
    this.wasGrounded = grounded;

    return {
      grounded,
      onRunway: true,
      altitudeAGL: Math.max(0, state.position.y - minSupportHeight),
      waterContact: false,
      waterImpactSpeed: 0,
      landingImpactSpeed: this.landingImpactSpeed,
      landingQuality: this.landingQuality,
    };
  }

  private resolveWaterContact(
    state: FlightState,
  ): GroundContactResult {
    const waterSupportHeight = this.getRequiredHeightAboveWater(
      state.position,
      state.orientation,
      this.elapsedTime,
    );
    const penetrated = state.position.y < waterSupportHeight - GROUND_TOLERANCE;
    const descendingIntoWater =
      state.position.y <= waterSupportHeight + GROUND_TOLERANCE &&
      state.velocity.y <= 0;
    const waterContact = penetrated || descendingIntoWater;

    state.grounded = false;
    this.wasGrounded = false;

    if (!waterContact) {
      return {
        grounded: false,
        onRunway: false,
        altitudeAGL: Math.max(0, state.position.y - waterSupportHeight),
        waterContact: false,
        waterImpactSpeed: 0,
        landingImpactSpeed: this.landingImpactSpeed,
        landingQuality: this.landingQuality,
      };
    }

    const impactSpeed = state.velocity.length();
    state.position.y = waterSupportHeight;

    // A water strike is a terminal crash state: cut the engine immediately,
    // stop aerodynamic/control updates, then let the airframe sink below sea level.
    state.crashed = true;
    state.throttle = 0;
    state.engineSpool = 0;
    state.afterburnerLevel = 0;
    state.engineMode = 'IDLE';
    state.velocity.set(0, 0, 0);
    state.acceleration.set(0, 0, 0);
    state.angularVelocity.set(0, 0, 0);
    this.waterCrashElapsed = 0;

    return {
      grounded: false,
      onRunway: false,
      altitudeAGL: 0,
      waterContact: true,
      waterImpactSpeed: impactSpeed,
      landingImpactSpeed: this.landingImpactSpeed,
      landingQuality: this.landingQuality,
    };
  }

  private continueWaterSink(
    state: FlightState,
    deltaTime: number,
  ): GroundContactResult {
    this.waterCrashElapsed += Math.max(0, deltaTime);
    if (this.waterCrashElapsed > WATER_SINK_DELAY_SECONDS) {
      state.position.y -= WATER_SINK_SPEED_MPS * Math.max(0, deltaTime);
    }
    state.grounded = false;
    state.throttle = 0;
    state.engineSpool = 0;
    state.afterburnerLevel = 0;
    state.engineMode = 'IDLE';
    state.velocity.set(0, 0, 0);
    state.acceleration.set(0, 0, 0);
    state.angularVelocity.set(0, 0, 0);

    return {
      grounded: false,
      onRunway: false,
      altitudeAGL: Math.max(0, state.position.y),
      waterContact: true,
      waterImpactSpeed: 0,
      landingImpactSpeed: this.landingImpactSpeed,
      landingQuality: this.landingQuality,
    };
  }

  private getRequiredHeightAboveWater(
    position: THREE.Vector3,
    orientation: THREE.Quaternion,
    time: number,
  ): number {
    let requiredHeight = OCEAN_SURFACE_HEIGHT;

    for (const point of AIRCRAFT_GROUND_CONTACT_POINTS) {
      this.worldContact
        .set(
          point.x * this.gearScale,
          point.y * this.gearScale,
          point.z * this.gearScale,
        )
        .applyQuaternion(orientation)
        .add(position);

      const surfaceHeight = OCEAN_SURFACE_HEIGHT +
        sampleOceanHeight(this.worldContact.x, this.worldContact.z, time);
      requiredHeight = Math.max(
        requiredHeight,
        surfaceHeight - (this.worldContact.y - position.y),
      );
    }

    return requiredHeight;
  }

  private getRequiredHeightAboveSurface(
    orientation: THREE.Quaternion,
  ): number {
    let minOffsetY = 0;

    for (const point of AIRCRAFT_GROUND_CONTACT_POINTS) {
      this.contactVector
        .set(
          point.x * this.gearScale,
          point.y * this.gearScale,
          point.z * this.gearScale,
        )
        .applyQuaternion(orientation);

      if (this.contactVector.y < minOffsetY) {
        minOffsetY = this.contactVector.y;
      }
    }

    return -minOffsetY;
  }

  private enforceGroundAttitude(
    state: FlightState,
    deltaTime: number,
  ): void {
    this.attitudeEuler.setFromQuaternion(state.orientation, 'YXZ');

    this.attitudeEuler.z *= Math.exp(-GROUND_ROLL_LEVEL_RATE * deltaTime);
    if (Math.abs(this.attitudeEuler.z) < 1e-4) {
      this.attitudeEuler.z = 0;
    }
    state.angularVelocity.z = 0;

    if (this.attitudeEuler.x < MIN_GROUND_PITCH) {
      this.attitudeEuler.x = MIN_GROUND_PITCH;
      if (state.angularVelocity.x < 0) state.angularVelocity.x = 0;
    } else if (this.attitudeEuler.x > MAX_GROUND_PITCH) {
      this.attitudeEuler.x = MAX_GROUND_PITCH;
      if (state.angularVelocity.x > 0) state.angularVelocity.x = 0;
    }

    state.orientation.setFromEuler(this.attitudeEuler);
  }

  private applyGroundFriction(
    state: FlightState,
    deltaTime: number,
  ): void {
    const forwardXZ = new THREE.Vector3(0, 0, -1).applyQuaternion(
      state.orientation,
    );
    forwardXZ.y = 0;

    if (forwardXZ.lengthSq() < 1e-6) return;

    forwardXZ.normalize();
    const rightXZ = new THREE.Vector3(-forwardXZ.z, 0, forwardXZ.x);

    const forwardSpeed =
      state.velocity.x * forwardXZ.x + state.velocity.z * forwardXZ.z;
    let lateralSpeed =
      state.velocity.x * rightXZ.x + state.velocity.z * rightXZ.z;

    lateralSpeed *= Math.exp(-LATERAL_FRICTION * deltaTime);

    const speedReduction =
      (ROLLING_RESISTANCE + CARRIER_ROLLOUT_BRAKING) * deltaTime;
    let newForwardSpeed = forwardSpeed;

    if (Math.abs(forwardSpeed) <= speedReduction) {
      newForwardSpeed = 0;
    } else {
      newForwardSpeed -= Math.sign(forwardSpeed) * speedReduction;
    }

    state.velocity.x =
      forwardXZ.x * newForwardSpeed + rightXZ.x * lateralSpeed;
    state.velocity.z =
      forwardXZ.z * newForwardSpeed + rightXZ.z * lateralSpeed;
  }

  private applyScrapeDamping(
    state: FlightState,
    deltaTime: number,
  ): void {
    const damping = Math.exp(-AIRFRAME_SCRAPE_FRICTION * deltaTime);
    state.velocity.x *= damping;
    state.velocity.z *= damping;
    state.angularVelocity.multiplyScalar(Math.exp(-8 * deltaTime));
  }
}
