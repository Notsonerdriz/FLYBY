
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FlightModel } from './FlightModel';

describe('FlightModel', () => {
  it('should initialize with the correct state', () => {
    const initialPosition = new THREE.Vector3(0, 2, 100);
    const model = new FlightModel(initialPosition);

    expect(model.state.position.x).toBe(0);
    expect(model.state.position.y).toBe(2);
    expect(model.state.position.z).toBe(100);
    expect(model.state.velocity.length()).toBe(0);
    expect(model.state.acceleration.length()).toBe(0);
    expect(model.state.throttle).toBe(0);
  });

  it('should update velocity and position', () => {
    const model = new FlightModel();
    model.state.throttle = 1;

    model.update(1 / 120);

    expect(model.state.velocity.z).toBeLessThan(0);
    expect(model.state.position.z).toBeLessThan(0);
    expect(model.state.acceleration.z).toBeLessThan(0);
  });

  it('should not update with zero or negative time', () => {
    const model = new FlightModel();
    model.state.throttle = 1;

    model.update(0);
    model.update(-1);

    expect(model.state.position.length()).toBe(0);
    expect(model.state.velocity.length()).toBe(0);
  });

  it('should reset the aircraft state to its initial position', () => {
    const initialPosition = new THREE.Vector3(0, 1.49, 740);
    const model = new FlightModel(initialPosition);

    model.state.position.set(10, 20, 30);
    model.state.velocity.set(5, 10, 15);
    model.state.acceleration.set(1, 2, 3);
    model.state.orientation.setFromEuler(
      new THREE.Euler(0.5, 0.5, 0.5),
    );
    model.state.angularVelocity.set(1, 1, 1);
    model.state.throttle = 0.8;
    model.state.grounded = true;

    model.reset();

    expect(model.state.position.equals(initialPosition)).toBe(true);
    expect(model.state.velocity.length()).toBe(0);
    expect(model.state.acceleration.length()).toBe(0);
    expect(model.state.angularVelocity.length()).toBe(0);
    expect(model.state.orientation.equals(
      new THREE.Quaternion(),
    )).toBe(true);
    expect(model.state.throttle).toBe(0);
    expect(model.state.grounded).toBe(false);
  });

  it('should yaw left on negative input (Q) and right on positive input (E) in flight', () => {
    const dt = 1 / 120;
    const leftModel = new FlightModel();
    const rightModel = new FlightModel();

    for (let i = 0; i < 30; i++) {
      leftModel.update(dt, { pitch: 0, yaw: -1, roll: 0, throttle: 0 });
      rightModel.update(dt, { pitch: 0, yaw: 1, roll: 0, throttle: 0 });
    }

    const leftForward = new THREE.Vector3(0, 0, -1).applyQuaternion(
      leftModel.state.orientation,
    );
    const rightForward = new THREE.Vector3(0, 0, -1).applyQuaternion(
      rightModel.state.orientation,
    );

    expect(leftForward.x).toBeLessThan(0);
    expect(rightForward.x).toBeGreaterThan(0);
  });

  it('should apply directional stability against positive sideslip', () => {
    const model = new FlightModel();
    model.state.velocity.set(8, 0, -40);

    model.update(1 / 120, {
      pitch: 0,
      yaw: 0,
      roll: 0,
      throttle: 0,
    });

    // Positive body-right sideslip should command a rightward nose correction.
    expect(model.state.angularVelocity.y).toBeLessThan(0);
  });

  it('should produce banked lift with a lateral component during a turn', async () => {
    const { calculateFlightForces } = await import('./FlightForces');
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);
    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(30),
    );

    const forces = calculateFlightForces(model.state);

    expect(Math.abs(forces.lift.x)).toBeGreaterThan(1);
    expect(forces.lift.y).toBeGreaterThan(0);
  });

  it('should decay angular rates when flight controls are released', () => {
    const model = new FlightModel();
    model.state.angularVelocity.set(0.5, -0.4, 0.6);

    model.update(1 / 60, {
      pitch: 0,
      yaw: 0,
      roll: 0,
      throttle: 0,
    });

    expect(Math.abs(model.state.angularVelocity.x)).toBeLessThan(0.5);
    expect(Math.abs(model.state.angularVelocity.y)).toBeLessThan(0.4);
    expect(Math.abs(model.state.angularVelocity.z)).toBeLessThan(0.6);
  });

  it('should coordinate a positive bank with a positive turn rate', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);
    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(30),
    );

    model.update(1 / 120, {
      pitch: 0,
      yaw: 0,
      roll: 0,
      throttle: 0,
    });

    expect(model.state.angularVelocity.y).toBeGreaterThan(0);
  });

  it('should coordinate a negative bank with a negative turn rate', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);
    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(-30),
    );

    model.update(1 / 120, {
      pitch: 0,
      yaw: 0,
      roll: 0,
      throttle: 0,
    });

    expect(model.state.angularVelocity.y).toBeLessThan(0);
  });

  it('should not add coordinated yaw when wings are level', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);

    model.update(1 / 120, {
      pitch: 0,
      yaw: 0,
      roll: 0,
      throttle: 0,
    });

    expect(model.state.angularVelocity.y).toBeCloseTo(0, 8);
  });

  it('should suppress coordinated yaw at very low forward speed', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -2);
    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(45),
    );

    model.update(1 / 120, {
      pitch: 0,
      yaw: 0,
      roll: 0,
      throttle: 0,
    });

    expect(model.state.angularVelocity.y).toBeCloseTo(0, 8);
  });

  it('should keep coordinated yaw rate bounded at steep bank angles', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -4);
    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(85),
    );

    model.update(1 / 120, {
      pitch: 0,
      yaw: 0,
      roll: 0,
      throttle: 0,
    });

    expect(model.state.angularVelocity.y).toBeGreaterThan(0);
    expect(model.state.angularVelocity.y).toBeLessThanOrEqual(0.6);
  });

  it('should apply speed-dependent world-Y ground steering without pitch or roll coupling', () => {
    const dt = 1 / 120;

    // Stationary on ground: steering should not spin the aircraft
    const parked = new FlightModel();
    parked.state.grounded = true;
    for (let i = 0; i < 30; i++) {
      parked.update(dt, { pitch: 0, yaw: 1, roll: 0, throttle: 0 });
    }
    expect(parked.state.angularVelocity.y).toBe(0);

    // Taxiing pitched nose-up: yaw rotates around world Y with zero roll leak
    const taxi = new FlightModel();
    taxi.state.grounded = true;
    taxi.state.velocity.set(0, 0, -10);
    taxi.state.orientation.setFromEuler(
      new THREE.Euler(THREE.MathUtils.degToRad(8), 0, 0, 'YXZ'),
    );

    for (let i = 0; i < 60; i++) {
      taxi.update(dt, { pitch: 0, yaw: 1, roll: 0, throttle: 0 });
    }

    const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(
      taxi.state.orientation,
    );
    const euler = new THREE.Euler().setFromQuaternion(
      taxi.state.orientation,
      'YXZ',
    );

    expect(forward.x).toBeGreaterThan(0);
    expect(euler.x).toBeCloseTo(THREE.MathUtils.degToRad(8), 5);
    expect(euler.z).toBeCloseTo(0, 5);
    expect(Math.abs(taxi.state.angularVelocity.y)).toBeLessThan(0.55);
  });

  it('should not modify the original initial position', () => {
    const initialPosition = new THREE.Vector3(0, 5, 100);
    const model = new FlightModel(initialPosition);

    model.state.position.set(10, 10, 10);

    expect(initialPosition.x).toBe(0);
    expect(initialPosition.y).toBe(5);
    expect(initialPosition.z).toBe(100);
  });
  it('should damp lateral velocity through aerodynamic side force in forward flight', () => {
    const model = new FlightModel();
    model.state.velocity.set(10, 0, -50);

    const initialLateralSpeed = Math.abs(model.state.velocity.x);
    for (let i = 0; i < 120; i++) {
      model.update(1 / 120);
    }

    expect(Math.abs(model.state.velocity.x)).toBeLessThan(initialLateralSpeed);
  });

});
