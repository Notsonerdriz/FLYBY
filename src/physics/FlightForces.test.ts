import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FlightModel } from './FlightModel';
import { calculateFlightForces } from './FlightForces';

describe('FlightForces', () => {
  it('should calculate gravity correctly', () => {
    const model = new FlightModel();
    const forces = calculateFlightForces(model.state);

    expect(forces.gravity.x).toBe(0);
    expect(forces.gravity.y).toBeCloseTo(-10791);
    expect(forces.gravity.z).toBe(0);
  });

  it('should produce no thrust at zero throttle', () => {
    const model = new FlightModel();
    model.state.throttle = 0;

    const forces = calculateFlightForces(model.state);

    expect(forces.thrust.length()).toBe(0);
  });

  it('should produce forward thrust at full engine spool', () => {
    const model = new FlightModel();
    model.state.throttle = 1;
    // FlightForces uses engineSpool (actual engine output), not throttle
    // (the pilot command). Set spool to 1 to test maximum military thrust.
    model.state.engineSpool = 1;
    model.state.afterburnerLevel = 0;

    const forces = calculateFlightForces(model.state);

    expect(forces.thrust.x).toBeCloseTo(0);
    expect(forces.thrust.y).toBeCloseTo(0);
    expect(forces.thrust.z).toBeCloseTo(-16000);
  });

  it('should produce lift and drag when moving forward', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);

    const forces = calculateFlightForces(model.state);

    expect(forces.lift.y).toBeGreaterThan(0);
    expect(forces.drag.z).toBeGreaterThan(0);
    expect(forces.angleOfAttack).toBeCloseTo(0);
  });

  it('should produce no lift or drag at zero speed', () => {
    const model = new FlightModel();

    const forces = calculateFlightForces(model.state);

    expect(forces.lift.length()).toBe(0);
    expect(forces.drag.length()).toBe(0);
  });

  it('should reverse lift direction when aircraft is inverted', () => {
    const model = new FlightModel();

    model.state.velocity.set(0, 0, -50);
    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      Math.PI,
    );

    const forces = calculateFlightForces(model.state);

    expect(forces.lift.y).toBeLessThan(0);
  });

  it('should increase lift with positive angle of attack before stall', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);

    const levelForces = calculateFlightForces(model.state);

    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      THREE.MathUtils.degToRad(10),
    );

    const pitchedForces = calculateFlightForces(model.state);

    expect(pitchedForces.angleOfAttack).toBeGreaterThan(0);
    expect(pitchedForces.liftCoefficient).toBeGreaterThan(
      levelForces.liftCoefficient,
    );
  });

  it('should reduce lift coefficient beyond the stall angle', () => {
    const model = new FlightModel();
    model.state.velocity.set(0, 0, -50);

    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      THREE.MathUtils.degToRad(10),
    );

    const normalForces = calculateFlightForces(model.state);

    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      THREE.MathUtils.degToRad(30),
    );

    const stalledForces = calculateFlightForces(model.state);

    expect(stalledForces.liftCoefficient).toBeLessThan(
      normalForces.liftCoefficient,
    );
  });
});
