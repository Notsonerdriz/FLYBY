import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { FlightModel, type FlightInput } from './FlightModel';
import { GroundHandling } from './GroundHandling';
import { CARRIER_DECK_SURFACE_HEIGHT } from '../world/carrierLayout';

const DT = 1 / 120;
const NEUTRAL_INPUT: FlightInput = {
  pitch: 0,
  yaw: 0,
  roll: 0,
  throttle: 0,
};

function runScenario(
  model: FlightModel,
  seconds: number,
  input: FlightInput = NEUTRAL_INPUT,
): void {
  const steps = Math.round(seconds / DT);
  for (let i = 0; i < steps; i += 1) {
    model.update(DT, input);
  }
}

function expectFiniteState(model: FlightModel): void {
  const values = [
    model.state.position.x,
    model.state.position.y,
    model.state.position.z,
    model.state.velocity.x,
    model.state.velocity.y,
    model.state.velocity.z,
    model.state.acceleration.x,
    model.state.acceleration.y,
    model.state.acceleration.z,
    model.state.orientation.x,
    model.state.orientation.y,
    model.state.orientation.z,
    model.state.orientation.w,
    model.state.angularVelocity.x,
    model.state.angularVelocity.y,
    model.state.angularVelocity.z,
  ];

  for (const value of values) {
    expect(Number.isFinite(value)).toBe(true);
  }

  expect(model.state.orientation.length()).toBeCloseTo(1, 5);
}

describe('Flight scenario validation', () => {
  it('1. steady level flight remains numerically stable for five seconds', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);
    model.state.throttle = 0.35;

    runScenario(model, 5);

    expectFiniteState(model);
    expect(model.state.velocity.length()).toBeGreaterThan(1);
    expect(model.state.velocity.length()).toBeLessThan(150);
    expect(Math.abs(model.state.position.y)).toBeLessThan(500);
  });

  it('2. climb scenario gains altitude under pitch-up and high throttle', () => {
    const model = new FlightModel(new THREE.Vector3(0, 500, 0));
    model.state.velocity.set(0, 0, -140);
    model.state.throttle = 0.9;
    model.state.engineSpool = 0.9;

    runScenario(model, 3, { pitch: 0.25, yaw: 0, roll: 0, throttle: 0 });

    expectFiniteState(model);
    expect(model.state.position.y).toBeGreaterThan(500);
  });

  it('3. descent scenario loses altitude under slight nose-down command', () => {
    const model = new FlightModel(new THREE.Vector3(0, 1200, 0));
    model.state.velocity.set(0, 0, -120);
    model.state.throttle = 0.2;
    model.state.engineSpool = 0.2;

    runScenario(model, 3, { pitch: -0.25, yaw: 0, roll: 0, throttle: 0 });

    expectFiniteState(model);
    expect(model.state.position.y).toBeLessThan(1200);
  });

  it('4. acceleration scenario increases airspeed under sustained full throttle', () => {
    const model = new FlightModel(new THREE.Vector3(0, 500, 0));
    model.state.velocity.set(0, 0, -60);
    model.state.throttle = 1.0;
    model.state.engineSpool = 1.0;

    runScenario(model, 4, { pitch: 0, yaw: 0, roll: 0, throttle: 0 });

    expectFiniteState(model);
    expect(model.state.velocity.length()).toBeGreaterThan(60);
  });

  it('5. deceleration scenario smoothly slows from supersonic Mach 1.6 through transonic', () => {
    const model = new FlightModel(new THREE.Vector3(0, 10000, 0));
    model.state.velocity.set(0, 0, -480);

    let prevSpeed = model.state.velocity.length();
    const steps = Math.round(6 / DT);
    for (let i = 0; i < steps; i += 1) {
      model.update(DT, NEUTRAL_INPUT);
      const speed = model.state.velocity.length();
      expect(speed).toBeLessThanOrEqual(prevSpeed + 1e-6);
      prevSpeed = speed;
    }

    expectFiniteState(model);
    expect(prevSpeed).toBeLessThan(350);
    expect(prevSpeed).toBeGreaterThan(100);
  });

  it('6. coordinated turn produces opposite yaw rates for mirrored bank angles', () => {
    const leftBank = new FlightModel();
    const rightBank = new FlightModel();
    leftBank.state.velocity.set(0, 0, -50);
    rightBank.state.velocity.set(0, 0, -50);

    leftBank.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(25),
    );
    rightBank.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(-25),
    );

    runScenario(leftBank, 3);
    runScenario(rightBank, 3);

    expectFiniteState(leftBank);
    expectFiniteState(rightBank);
    expect(leftBank.state.angularVelocity.y).toBeGreaterThan(0);
    expect(rightBank.state.angularVelocity.y).toBeLessThan(0);
    expect(Math.abs(leftBank.state.angularVelocity.y)).toBeLessThanOrEqual(0.6);
    expect(Math.abs(rightBank.state.angularVelocity.y)).toBeLessThanOrEqual(0.6);
  });

  it('7. roll response banks the aircraft cleanly under right roll input', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -80);

    runScenario(model, 1.0, { pitch: 0, yaw: 0, roll: 0.6, throttle: 0 });

    expectFiniteState(model);
    const euler = new THREE.Euler().setFromQuaternion(model.state.orientation, 'YXZ');
    expect(euler.z).toBeLessThan(-0.1);
  });

  it('8. pitch response raises nose under sustained pitch-up input', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);

    runScenario(model, 2, { pitch: 0.2, yaw: 0, roll: 0, throttle: 0 });

    expectFiniteState(model);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(model.state.orientation);
    expect(forward.y).toBeGreaterThan(0.05);
  });

  it('9. yaw response rotates nose heading right under positive yaw input', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -60);

    runScenario(model, 1.0, { pitch: 0, yaw: 0.5, roll: 0, throttle: 0 });

    expectFiniteState(model);
    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(model.state.orientation);
    expect(forward.x).toBeGreaterThan(0.05);
  });

  it('10. sideslip disturbance damps lateral velocity smoothly', () => {
    const model = new FlightModel();
    model.state.velocity.set(8, 0, -50);
    const initialLateralSpeed = Math.abs(model.state.velocity.x);

    runScenario(model, 2);

    expectFiniteState(model);
    expect(Math.abs(model.state.velocity.x)).toBeLessThan(initialLateralSpeed);
  });

  it('11. carrier landing and rollout braking settle aircraft on deck', () => {
    const gearHeight = 1.47;
    const model = new FlightModel(
      new THREE.Vector3(0, CARRIER_DECK_SURFACE_HEIGHT + gearHeight + 0.01, 200),
    );
    const ground = new GroundHandling(gearHeight);
    model.state.velocity.set(0, -1.2, -38);

    const touchdown = ground.update(model.state, DT);
    expect(touchdown.grounded).toBe(true);
    expect(touchdown.onRunway).toBe(true);
    expect(touchdown.landingQuality).toBe('SMOOTH');

    const initialForward = Math.abs(model.state.velocity.z);
    for (let i = 0; i < Math.round(3 / DT); i += 1) {
      ground.update(model.state, DT);
    }
    expect(Math.abs(model.state.velocity.z)).toBeLessThan(initialForward);
    expect(model.state.position.y).toBeGreaterThanOrEqual(CARRIER_DECK_SURFACE_HEIGHT);
  });

  it('12. water impact triggers terminal crash state and begins sinking after delay', () => {
    const gearHeight = 1.47;
    const model = new FlightModel(new THREE.Vector3(2000, 0.2, 2000));
    const ground = new GroundHandling(gearHeight);
    model.state.velocity.set(0, -25, -50);

    const impact = ground.update(model.state, DT);
    expect(impact.waterContact).toBe(true);
    expect(model.state.crashed).toBe(true);
    expect(model.state.throttle).toBe(0);
    expect(model.state.engineMode).toBe('IDLE');

    const surfaceY = model.state.position.y;
    for (let i = 0; i < Math.round(2.5 / DT); i += 1) {
      ground.update(model.state, DT);
    }
    expect(model.state.position.y).toBeLessThan(surfaceY - 2.0);
  });
});