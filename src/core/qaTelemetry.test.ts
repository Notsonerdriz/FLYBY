import { describe, it, expect } from 'vitest';
import * as THREE from 'three';
import { FlightModel } from '../physics/FlightModel';
import { PhysicsEngine, FIXED_TIMESTEP } from '../physics/PhysicsEngine';
import { buildQaTelemetrySnapshot } from './qaTelemetry';

describe('buildQaTelemetrySnapshot', () => {
  it('returns plain finite values with accurate airspeed, Mach, groundSpeed, and forwardGroundSpeed', () => {
    const model = new FlightModel(new THREE.Vector3(0, 1.49, 740));
    model.state.velocity.set(3, 0, -4); // total speed = 5 m/s
    model.state.throttle = 0.5;
    model.state.grounded = true;

    const snap = buildQaTelemetrySnapshot(
      model.state,
      { grounded: true, onRunway: true, altitudeAGL: 0 },
      120,
      1.0,
    );

    expect(snap.position).toEqual({ x: 0, y: 1.49, z: 740 });
    expect(snap.velocity).toEqual({ x: 3, y: 0, z: -4 });
    expect(snap.airspeed).toBeCloseTo(5, 6);
    expect(snap.speedOfSoundMps).toBeCloseTo(340.29, 1);
    expect(snap.mach).toBeCloseTo(5 / snap.speedOfSoundMps, 6);
    expect(snap.groundSpeed).toBeCloseTo(5, 6);
    expect(snap.forwardGroundSpeed).toBeCloseTo(4, 6);
    expect(snap.altitude).toBeCloseTo(1.49, 6);
    expect(snap.altitudeAGL).toBe(0);
    expect(snap.throttle).toBe(0.5);
    expect(snap.grounded).toBe(true);
    expect(snap.onRunway).toBe(true);
    expect(snap.physicsSteps).toBe(120);
    expect(snap.simulationTime).toBe(1.0);
  });

  it('freezes snapshots and isolates them from internal state mutations', () => {
    const model = new FlightModel(new THREE.Vector3(0, 1.49, 740));
    const snap = buildQaTelemetrySnapshot(
      model.state,
      { grounded: true, onRunway: true, altitudeAGL: 0 },
      10,
      10 * FIXED_TIMESTEP,
    );

    expect(Object.isFrozen(snap)).toBe(true);
    expect(Object.isFrozen(snap.position)).toBe(true);
    expect(Object.isFrozen(snap.velocity)).toBe(true);
    expect(Object.isFrozen(snap.orientation)).toBe(true);
    expect(Object.isFrozen(snap.angularVelocity)).toBe(true);

    expect(() => {
      (snap.position as { x: number }).x = 999;
    }).toThrow();

    expect(model.state.position.x).toBe(0);
  });

  it('tracks cumulative physics steps and simulation time in PhysicsEngine', () => {
    const engine = new PhysicsEngine();
    expect(engine.getStepCount()).toBe(0);
    expect(engine.getSimulationTime()).toBe(0);

    engine.update(FIXED_TIMESTEP * 4, () => {});
    expect(engine.getStepCount()).toBe(4);
    expect(engine.getSimulationTime()).toBeCloseTo(4 * FIXED_TIMESTEP, 10);

    engine.reset();
    expect(engine.getStepCount()).toBe(0);
    expect(engine.getSimulationTime()).toBe(0);
  });
});
