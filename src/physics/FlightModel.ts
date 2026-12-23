import * as THREE from 'three';
import { calculateFlightForces } from './FlightForces';
import { EngineModel, ENGINE_FUEL_CAPACITY_KG, type EngineTelemetryState } from './EngineModel';
import {
  DEFAULT_AIRCRAFT_CONFIG,
  type AircraftConfig,
} from '../aircraft/AircraftConfig';

export interface FlightInput {
  pitch: number;
  yaw: number;
  roll: number;
  throttle: number;
  afterburner?: boolean;
}

export interface FlightState extends EngineTelemetryState {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  acceleration: THREE.Vector3;
  orientation: THREE.Quaternion;
  angularVelocity: THREE.Vector3;
  throttle: number;
  grounded: boolean;
  crashed: boolean;
}

const ANGULAR_RESPONSE = 3.0;
const THROTTLE_RATE = 0.35;

// Simplified fictional-aircraft stability model (radians / second).
const MAX_PITCH_RATE = 0.95;
const MAX_YAW_RATE = 0.7;
const MAX_ROLL_RATE = 1.5;
const MAX_SIDESLIP_CORRECTION = 0.5;
const SIDESLIP_YAW_GAIN = 1.8;
const MIN_STABILITY_SPEED = 3.0;
const MAX_COORDINATED_TURN_RATE = 0.6;
const MAX_COORDINATED_BANK = THREE.MathUtils.degToRad(60);

const WORLD_UP = new THREE.Vector3(0, 1, 0);
const MIN_STEER_SPEED = 0.25;
const FULL_STEER_SPEED = 8.0;
const STEER_HIGH_SPEED_FALLOFF = 35.0;
const MAX_GROUND_STEER_SPEED = 0.55;
const GROUND_STEER_RESPONSE = 6.0;
const MAX_GROUND_PITCH_SPEED = 0.6;
const PITCH_AIRSPEED_AUTHORITY = 15.0;

export class FlightModel {
  readonly state: FlightState;
  private readonly initialPosition: THREE.Vector3;
  private readonly config: AircraftConfig;
  private readonly engineModel = new EngineModel();

  constructor(
    initialPosition = new THREE.Vector3(0, 0, 0),
    config: AircraftConfig = DEFAULT_AIRCRAFT_CONFIG,
  ) {
    this.initialPosition = initialPosition.clone();
    this.config = config;

    this.state = {
      position: initialPosition.clone(),
      velocity: new THREE.Vector3(),
      acceleration: new THREE.Vector3(),
      orientation: new THREE.Quaternion(),
      angularVelocity: new THREE.Vector3(),
      throttle: 0,
      engineSpool: 0,
      afterburnerLevel: 0,
      fuelKg: ENGINE_FUEL_CAPACITY_KG,
      engineMode: 'IDLE',
      grounded: false,
      crashed: false,
    };
  }

  update(deltaTime: number, input?: FlightInput): void {
    if (deltaTime <= 0 || this.state.crashed) return;

    if (input) this.updateControls(deltaTime, input);
    this.engineModel.update(this.state, deltaTime, input?.afterburner ?? false);

    const forces = calculateFlightForces(this.state, this.config);

    this.state.acceleration
      .copy(forces.total)
      .divideScalar(this.config.massKg);

    this.state.velocity.addScaledVector(
      this.state.acceleration,
      deltaTime,
    );

    this.state.position.addScaledVector(
      this.state.velocity,
      deltaTime,
    );
  }

  private updateControls(deltaTime: number, input: FlightInput): void {
    this.state.throttle = THREE.MathUtils.clamp(
      this.state.throttle + input.throttle * THROTTLE_RATE * deltaTime,
      0,
      1,
    );

    if (this.state.grounded) {
      this.updateGroundControls(deltaTime, input);
      return;
    }

    // Resolve air-relative velocity in body axes. Positive local X means
    // the aircraft is moving sideways to its right relative to its nose.
    const localVelocity = this.state.velocity.clone()
      .applyQuaternion(this.state.orientation.clone().invert());
    const forwardSpeed = -localVelocity.z;

    // Directional stability gently yaws the nose toward the relative airflow.
    // Fade it out at very low speed, where the beta estimate is unreliable.
    const stabilityAuthority = THREE.MathUtils.clamp(
      (forwardSpeed - MIN_STABILITY_SPEED) / MIN_STABILITY_SPEED,
      0,
      1,
    );
    const sideslip = forwardSpeed > MIN_STABILITY_SPEED
      ? Math.atan2(localVelocity.x, forwardSpeed)
      : 0;
    const sideslipYawRate = THREE.MathUtils.clamp(
      -sideslip * SIDESLIP_YAW_GAIN * stabilityAuthority,
      -MAX_SIDESLIP_CORRECTION,
      MAX_SIDESLIP_CORRECTION,
    );

    // A banked aircraft naturally develops a turn because lift is tilted.
    // Add a bounded yaw-rate feed-forward so the nose follows that turn,
    // rather than relying on the pilot to hold continuous rudder/yaw input.
    const bodyUp = new THREE.Vector3(0, 1, 0)
      .applyQuaternion(this.state.orientation);
    const bankAngle = Math.atan2(-bodyUp.x, bodyUp.y);
    const limitedBank = THREE.MathUtils.clamp(
      bankAngle,
      -MAX_COORDINATED_BANK,
      MAX_COORDINATED_BANK,
    );
    const coordinatedTurnRate = forwardSpeed > MIN_STABILITY_SPEED
      ? THREE.MathUtils.clamp(
          this.config.gravityMps2 * Math.tan(limitedBank) / forwardSpeed,
          -MAX_COORDINATED_TURN_RATE,
          MAX_COORDINATED_TURN_RATE,
        )
      : 0;

    const targetAngularVelocity = new THREE.Vector3(
      input.pitch * MAX_PITCH_RATE,
      -input.yaw * MAX_YAW_RATE +
        sideslipYawRate +
        coordinatedTurnRate,
      -input.roll * MAX_ROLL_RATE,
    );

    // Rate response represents simplified rotational inertia and damping:
    // control input establishes a target rate; releasing it lets the rate decay.
    this.state.angularVelocity.lerp(
      targetAngularVelocity,
      Math.min(ANGULAR_RESPONSE * deltaTime, 1),
    );

    const rotation = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        this.state.angularVelocity.x * deltaTime,
        this.state.angularVelocity.y * deltaTime,
        this.state.angularVelocity.z * deltaTime,
        'XYZ',
      ),
    );

    this.state.orientation.multiply(rotation).normalize();
  }

  private updateGroundControls(deltaTime: number, input: FlightInput): void {
    const forward = new THREE.Vector3(0, 0, -1)
      .applyQuaternion(this.state.orientation);
    forward.y = 0;

    const forwardLenSq = forward.lengthSq();
    let groundForwardSpeed = 0;

    if (forwardLenSq > 1e-6) {
      forward.divideScalar(Math.sqrt(forwardLenSq));
      groundForwardSpeed =
        this.state.velocity.x * forward.x +
        this.state.velocity.z * forward.z;
    }

    const absSpeed = Math.abs(groundForwardSpeed);

    let targetYawRate = 0;
    if (absSpeed > MIN_STEER_SPEED && input.yaw !== 0) {
      const lowSpeedRamp = THREE.MathUtils.clamp(
        (absSpeed - MIN_STEER_SPEED) /
          (FULL_STEER_SPEED - MIN_STEER_SPEED),
        0,
        1,
      );
      const highSpeedRestraint =
        1 / (1 + absSpeed / STEER_HIGH_SPEED_FALLOFF);
      const steerDirection =
        groundForwardSpeed >= 0 ? -input.yaw : input.yaw;

      targetYawRate =
        steerDirection *
        MAX_GROUND_STEER_SPEED *
        lowSpeedRamp *
        highSpeedRestraint;
    }

    const pitchAuthority = input.pitch > 0
      ? THREE.MathUtils.clamp(absSpeed / PITCH_AIRSPEED_AUTHORITY, 0, 1)
      : 1;

    const targetPitchRate =
      input.pitch * MAX_GROUND_PITCH_SPEED * pitchAuthority;

    this.state.angularVelocity.x = THREE.MathUtils.lerp(
      this.state.angularVelocity.x,
      targetPitchRate,
      Math.min(ANGULAR_RESPONSE * deltaTime, 1),
    );

    this.state.angularVelocity.y = THREE.MathUtils.lerp(
      this.state.angularVelocity.y,
      targetYawRate,
      Math.min(GROUND_STEER_RESPONSE * deltaTime, 1),
    );

    this.state.angularVelocity.z = THREE.MathUtils.lerp(
      this.state.angularVelocity.z,
      0,
      Math.min(GROUND_STEER_RESPONSE * deltaTime, 1),
    );

    const localPitch = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(
        this.state.angularVelocity.x * deltaTime,
        0,
        0,
        'XYZ',
      ),
    );

    const worldYaw = new THREE.Quaternion().setFromAxisAngle(
      WORLD_UP,
      this.state.angularVelocity.y * deltaTime,
    );

    this.state.orientation
      .multiply(localPitch)
      .premultiply(worldYaw)
      .normalize();
  }

  reset(): void {
    this.state.position.copy(this.initialPosition);
    this.state.velocity.set(0, 0, 0);
    this.state.acceleration.set(0, 0, 0);
    this.state.orientation.identity();
    this.state.angularVelocity.set(0, 0, 0);
    this.state.throttle = 0;
    this.state.engineSpool = 0;
    this.state.afterburnerLevel = 0;
    this.state.fuelKg = ENGINE_FUEL_CAPACITY_KG;
    this.state.engineMode = 'IDLE';
    this.state.grounded = false;
  }
}
