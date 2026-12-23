import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import { StealthSystem } from '../stealth/StealthSystem';
import type { TrafficAircraftSnapshot } from '../traffic/TrafficTypes';
import { OpposingSensorModel } from './SensorModel';

function makePlayer(headingDeg = 0, position = { x: 0, y: 1000, z: 0 }): QaTelemetrySnapshot {
  const q = new THREE.Quaternion().setFromAxisAngle(
    new THREE.Vector3(0, 1, 0),
    -THREE.MathUtils.degToRad(headingDeg),
  );
  return {
    position,
    velocity: { x: 0, y: 0, z: -150 },
    orientation: { x: q.x, y: q.y, z: q.z, w: q.w },
    angularVelocity: { x: 0, y: 0, z: 0 },
    airspeed: 150,
    mach: 0.45,
    speedOfSoundMps: 336.4,
    groundSpeed: 150,
    forwardGroundSpeed: 150,
    altitude: position.y,
    altitudeAGL: position.y,
    throttle: 0.5,
    engineSpool: 0.5,
    afterburnerLevel: 0,
    engineMode: 'MIL',
    fuelKg: 900,
    fuelPercent: 90,
    grounded: false,
    onRunway: false,
    waterContact: false,
    waterImpactSpeed: 0,
    crashed: false,
    landingImpactSpeed: 0,
    landingQuality: 'NONE',
    physicsSteps: 0,
    simulationTime: 0,
  };
}

function makeObserver(
  id: string,
  x: number,
  y: number,
  z: number,
  sensorCapability = 1.0,
): TrafficAircraftSnapshot {
  return {
    id,
    callsign: id.toUpperCase(),
    category: 'patrol',
    behavior: 'patrol',
    position: { x, y, z },
    velocity: { x: 0, y: 0, z: -120 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    headingDeg: 0,
    altitudeM: y,
    speedMps: 120,
    bankDeg: 0,
    signature: 0.7,
    sensorCapability,
    accentColor: 0x6de8a4,
    routeId: 'obs',
    routeMode: 'circuit',
    activeWaypointIndex: 0,
    aircraftType: 'Test Craft',
    state: 'NAVIGATING',
    flightPlanId: 'test-plan',
    formationId: null,
    formationRole: 'SOLO',
    routesCompleted: 0,
    active: true,
  };
}

describe('OpposingSensorModel & stealth integration', () => {
  it('produces distinctly lower detection confidence in STEALTH mode than NORMAL mode', () => {
    const player = makePlayer(0);
    // Patrol observer 5 NM dead ahead
    const obs = makeObserver('patrol-1', 0, 1000, -5 * 1852, 1.0);

    const normalStealth = new StealthSystem();
    const activeStealth = new StealthSystem();
    activeStealth.setEnabled(true);
    for (let i = 0; i < 180; i += 1) {
      normalStealth.update(1 / 60, 0.3, 0);
      activeStealth.update(1 / 60, 0.3, 0);
    }

    const normalSensor = new OpposingSensorModel();
    const stealthSensor = new OpposingSensorModel();
    const normalRes = normalSensor.update(0.3, player, normalStealth.getState(0), [obs]);
    const stealthRes = stealthSensor.update(0.3, player, activeStealth.getState(0), [obs]);

    expect(normalRes.maxConfidence).toBeGreaterThan(stealthRes.maxConfidence);
    expect(normalRes.status).toBe('DETECTED');
    expect(stealthRes.status).not.toBe('DETECTED');
  });

  it('does not make a stealth aircraft universally invisible at close range', () => {
    const player = makePlayer(0);
    const closeObs = makeObserver('close-obs', 0, 1000, -1.5 * 1852, 1.0);

    const stealth = new StealthSystem();
    stealth.setEnabled(true);
    for (let i = 0; i < 180; i += 1) {
      stealth.update(1 / 60, 0.2, 0);
    }

    const sensor = new OpposingSensorModel();
    const res = sensor.update(0.3, player, stealth.getState(0), [closeObs]);
    expect(res.status).toBe('DETECTED');
    expect(res.maxConfidence).toBeGreaterThan(0.5);
  });

  it('applies aspect weighting (tail-on exhaust aspect yields higher detection confidence)', () => {
    const stealth = new StealthSystem();
    const player = makePlayer(0); // facing -Z
    const aheadObs = makeObserver('ahead', 0, 1000, -7 * 1852, 1.0);
    const behindObs = makeObserver('behind', 0, 1000, 7 * 1852, 1.0);

    const sensorA = new OpposingSensorModel();
    const sensorB = new OpposingSensorModel();
    const noseOn = sensorA.update(0.3, player, stealth.getState(0), [aheadObs]);
    const tailOn = sensorB.update(0.3, player, stealth.getState(0), [behindObs]);

    expect(tailOn.perObserver[0].aspectFactor).toBeGreaterThan(
      noseOn.perObserver[0].aspectFactor,
    );
    expect(tailOn.maxConfidence).toBeGreaterThan(noseOn.maxConfidence);
  });

  it('increases detectability when afterburner is engaged in STEALTH mode', () => {
    const player = makePlayer(0);
    const obs = makeObserver('patrol-ab', 0, 1000, -6 * 1852, 1.0);

    const coldStealth = new StealthSystem();
    coldStealth.setEnabled(true);
    const abStealth = new StealthSystem();
    abStealth.setEnabled(true);
    for (let i = 0; i < 180; i += 1) {
      coldStealth.update(1 / 60, 0.25, 0);
      abStealth.update(1 / 60, 1.0, 1.0);
    }

    const sensorCold = new OpposingSensorModel();
    const sensorAb = new OpposingSensorModel();
    const coldRes = sensorCold.update(0.3, player, coldStealth.getState(0), [obs]);
    const abRes = sensorAb.update(0.3, player, abStealth.getState(1.0), [obs]);

    expect(abRes.maxConfidence).toBeGreaterThan(coldRes.maxConfidence);
  });
});
