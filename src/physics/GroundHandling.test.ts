
import { describe, it, expect } from 'vitest';
import * as THREE from 'three';

import { AIRCRAFT_GROUND_CONTACT_POINTS } from '../aircraft/AircraftModel';
import {
  CARRIER_DECK_SURFACE_HEIGHT,
  OCEAN_SURFACE_HEIGHT,
  isOnCarrierDeck,
} from '../world/carrierLayout';
import { FlightModel } from './FlightModel';
import { GroundHandling } from './GroundHandling';

describe('GroundHandling', () => {
  const gearHeight = 1.47;
  const carrierDeckSupportHeight = gearHeight + CARRIER_DECK_SURFACE_HEIGHT;

  function createGroundedModel(x = 0, z = 0) {
    const surface = isOnCarrierDeck(x, z)
      ? CARRIER_DECK_SURFACE_HEIGHT
      : OCEAN_SURFACE_HEIGHT;
    return new FlightModel(
      new THREE.Vector3(x, gearHeight + surface, z),
    );
  }

  function getLowestWorldY(state: FlightModel['state']): number {
    let minY = Infinity;
    for (const pt of AIRCRAFT_GROUND_CONTACT_POINTS) {
      const worldPt = new THREE.Vector3(pt.x, pt.y, pt.z)
        .applyQuaternion(state.orientation)
        .add(state.position);
      if (worldPt.y < minY) {
        minY = worldPt.y;
      }
    }
    return minY;
  }

  it('should detect aircraft on the carrier deck and account for deck height', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);

    const result = ground.update(model.state, 1 / 120);

    expect(result.grounded).toBe(true);
    expect(result.onRunway).toBe(true);
    expect(model.state.position.y).toBeCloseTo(carrierDeckSupportHeight, 5);
  });

  it('should treat the ocean as water rather than a second runway', () => {
    const model = createGroundedModel(90, 0);
    const ground = new GroundHandling(gearHeight);
    model.state.position.y = 0.5;

    const result = ground.update(model.state, 1 / 120);

    expect(result.grounded).toBe(false);
    expect(result.onRunway).toBe(false);
    expect(result.waterContact).toBe(true);
    expect(model.state.position.y).toBeGreaterThan(0);
  });

  it('should prevent the aircraft from sinking below the carrier deck', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);

    model.state.position.y = 1.0;
    model.state.velocity.y = -5;

    ground.update(model.state, 1 / 120);

    expect(model.state.position.y).toBeCloseTo(carrierDeckSupportHeight, 5);
    expect(model.state.velocity.y).toBe(0);
  });

  it('should allow the aircraft to leave the ground while climbing', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);

    model.state.position.y = carrierDeckSupportHeight + 0.1;
    model.state.velocity.y = 2;

    const result = ground.update(model.state, 1 / 120);

    expect(result.grounded).toBe(false);
    expect(model.state.velocity.y).toBe(2);
  });

  it('should not snap position downward inside tolerance margin (no chatter)', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);

    model.state.position.y = carrierDeckSupportHeight + 0.01;
    model.state.velocity.y = -0.05;

    const result = ground.update(model.state, 1 / 120);

    expect(result.grounded).toBe(true);
    expect(model.state.position.y).toBeCloseTo(carrierDeckSupportHeight + 0.01, 5);
  });

  it('should detect aircraft inside and outside carrier deck boundaries', () => {
    const inside = createGroundedModel(0, 0);
    const outsideX = createGroundedModel(80, 0);
    const outsideZ = createGroundedModel(0, 800);
    const ground = new GroundHandling(gearHeight);

    expect(ground.update(inside.state, 1 / 120).onRunway).toBe(true);
    expect(ground.update(outsideX.state, 1 / 120).onRunway).toBe(false);
    expect(ground.update(outsideZ.state, 1 / 120).onRunway).toBe(false);
  });

  it('should respect the tapered bow and stern deck outline', () => {
    expect(isOnCarrierDeck(70, 0)).toBe(true);
    expect(isOnCarrierDeck(70, 440)).toBe(false);
    expect(isOnCarrierDeck(55, 440)).toBe(true);
  });

  it('should reduce lateral velocity and apply rolling resistance without leaking vertical velocity', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);

    model.state.orientation.setFromEuler(
      new THREE.Euler(THREE.MathUtils.degToRad(8), 0.4, 0, 'YXZ'),
    );
    // Settle onto the carrier deck at 8 deg pitch so main gear is in contact
    model.state.position.y = 1.35;
    model.state.velocity.set(8, 0, -15);

    const result = ground.update(model.state, 0.1);

    expect(result.grounded).toBe(true);
    expect(model.state.velocity.y).toBe(0);
    expect(Math.hypot(model.state.velocity.x, model.state.velocity.z)).toBeLessThan(
      Math.hypot(8, -15),
    );
  });

  it('should resolve a water impact without classifying it as a runway landing', () => {
    const model = new FlightModel(new THREE.Vector3(90, 0.5, 0));
    const ground = new GroundHandling(gearHeight);
    model.state.velocity.set(18, -30, -24);
    model.state.angularVelocity.set(0.8, 0.4, 0.6);

    const beforeHorizontalSpeed = Math.hypot(
      model.state.velocity.x,
      model.state.velocity.z,
    );
    const result = ground.update(model.state, 1 / 120);

    expect(result.grounded).toBe(false);
    expect(result.onRunway).toBe(false);
    expect(result.waterContact).toBe(true);
    expect(result.waterImpactSpeed).toBeCloseTo(Math.hypot(18, -30, -24), 5);
    expect(model.state.velocity.y).toBe(0);
    expect(model.state.crashed).toBe(true);
    expect(model.state.engineMode).toBe('IDLE');
    expect(Math.hypot(model.state.velocity.x, model.state.velocity.z))
      .toBeLessThan(beforeHorizontalSpeed);
    expect(model.state.grounded).toBe(false);
  });

  it('should clamp nose-down pitch at nose-gear contact without sinking', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);
    const dt = 1 / 120;

    ground.update(model.state, 0);

    for (let i = 0; i < 120; i++) {
      model.update(dt, { pitch: -1, yaw: 0, roll: 0, throttle: 0 });
      ground.update(model.state, dt);

      expect(getLowestWorldY(model.state)).toBeGreaterThanOrEqual(
        OCEAN_SURFACE_HEIGHT - 1e-4,
      );
    }

    const euler = new THREE.Euler().setFromQuaternion(
      model.state.orientation,
      'YXZ',
    );
    expect(euler.x).toBeGreaterThanOrEqual(THREE.MathUtils.degToRad(-1.7) - 1e-4);
  });

  it('should prevent the aircraft from falling through the ground after excessive roll', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);
    const dt = 1 / 120;

    // Force > 60 deg roll (upright = false)
    model.state.orientation.setFromAxisAngle(
      new THREE.Vector3(0, 0, 1),
      THREE.MathUtils.degToRad(85),
    );
    model.state.position.y = 0.5;
    model.state.velocity.set(10, -5, -10);

    for (let i = 0; i < 120; i++) {
      model.update(dt);
      const result = ground.update(model.state, dt);
      expect(result.grounded).toBe(false);
      expect(getLowestWorldY(model.state)).toBeGreaterThanOrEqual(
        OCEAN_SURFACE_HEIGHT - 1e-4,
      );
    }

    expect(model.state.velocity.y).toBe(0);
  });
  it('locks out flight controls and shuts down the engine after a water crash', () => {
    const model = new FlightModel(new THREE.Vector3(90, 0.5, 0));
    const ground = new GroundHandling(gearHeight);
    model.state.throttle = 1;
    model.state.engineSpool = 0.9;
    model.state.afterburnerLevel = 1;
    model.state.engineMode = 'AB';
    model.state.velocity.set(18, -30, -24);

    const impact = ground.update(model.state, 1 / 120);
    expect(impact.waterContact).toBe(true);
    expect(model.state.crashed).toBe(true);
    expect(model.state.throttle).toBe(0);
    expect(model.state.engineSpool).toBe(0);
    expect(model.state.afterburnerLevel).toBe(0);
    expect(model.state.engineMode).toBe('IDLE');

    const impactY = model.state.position.y;
    model.update(1 / 60, { pitch: 1, yaw: 1, roll: 1, throttle: 1 });
    ground.update(model.state, 1 / 60);
    expect(model.state.velocity.length()).toBe(0);
    expect(model.state.throttle).toBe(0);
    expect(model.state.position.y).toBe(impactY);

    for (let i = 0; i < 90; i += 1) ground.update(model.state, 1 / 60);
    expect(model.state.position.y).toBeLessThan(impactY - 1);
  });

  it('classifies a firm carrier touchdown and absorbs the vertical impact', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);
    model.state.position.y = 1.0;
    model.state.velocity.set(0, -2.5, -45);

    const result = ground.update(model.state, 1 / 120);

    expect(result.grounded).toBe(true);
    expect(result.landingQuality).toBe('FIRM');
    expect(result.landingImpactSpeed).toBeCloseTo(2.5, 5);
    expect(model.state.velocity.y).toBe(0);
  });

  it('provides carrier rollout braking after touchdown', () => {
    const model = createGroundedModel();
    const ground = new GroundHandling(gearHeight);
    model.state.velocity.set(0, 0, -50);

    const before = model.state.velocity.length();
    ground.update(model.state, 0.5);

    expect(model.state.velocity.length()).toBeLessThan(before - 1);
  });

});
