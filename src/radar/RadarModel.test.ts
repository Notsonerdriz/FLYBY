import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import type { StealthState } from '../stealth/StealthSystem';
import type { TrafficAircraftSnapshot } from '../traffic/TrafficTypes';
import { METERS_PER_NM, computeRadarFrame } from './RadarModel';
import { METERS_TO_FEET, computeGlassCockpitViewModel } from '../ui/hudModel';

function makePlayer(
  headingDeg = 0,
  position = { x: 0, y: 1000, z: 0 },
): QaTelemetrySnapshot {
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
    throttle: 0.7,
    engineSpool: 0.7,
    afterburnerLevel: 0,
    engineMode: 'MIL',
    fuelKg: 800,
    fuelPercent: 80,
    grounded: false,
    onRunway: false,
    waterContact: false,
    waterImpactSpeed: 0,
    crashed: false,
    landingImpactSpeed: 0,
    landingQuality: 'NONE',
    physicsSteps: 100,
    simulationTime: 10,
  };
}

function makeContact(
  id: string,
  x: number,
  y: number,
  z: number,
  signature = 0.85,
): TrafficAircraftSnapshot {
  return {
    id,
    callsign: id.toUpperCase(),
    category: 'civilian',
    behavior: 'regional',
    position: { x, y, z },
    velocity: { x: 0, y: 0, z: -100 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    headingDeg: 0,
    altitudeM: y,
    speedMps: 100,
    bankDeg: 0,
    signature,
    sensorCapability: 0.5,
    accentColor: 0x7be3ff,
    routeId: 'test',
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

const NORMAL_STEALTH: StealthState = {
  mode: 'NORMAL',
  enabled: false,
  signature: 0.85,
  signaturePercent: 85,
  status: 'STANDARD',
  sensorRangeMultiplier: 1.0,
};

const ACTIVE_STEALTH: StealthState = {
  mode: 'STEALTH',
  enabled: true,
  signature: 0.22,
  signaturePercent: 22,
  status: 'MINIMAL',
  sensorRangeMultiplier: 0.68,
};

describe('RadarModel coordinate transforms & ownship detection', () => {
  it('maps contacts accurately in NORTH_UP and HDG_UP reference frames', () => {
    const eastContact = makeContact('east', METERS_PER_NM, 1300, 0);

    const northFrame = computeRadarFrame(
      makePlayer(0),
      [eastContact],
      NORMAL_STEALTH,
      5,
      'NORTH_UP',
    );
    expect(northFrame.contacts[0].rangeNm).toBeCloseTo(1, 5);
    expect(northFrame.contacts[0].bearingDeg).toBeCloseTo(90, 4);
    expect(northFrame.contacts[0].relativeBearingDeg).toBeCloseTo(90, 4);
    expect(northFrame.contacts[0].screenX).toBeCloseTo(0.2, 4);
    expect(northFrame.contacts[0].screenY).toBeCloseTo(0, 4);

    const hdgFrame = computeRadarFrame(
      makePlayer(90),
      [eastContact],
      NORMAL_STEALTH,
      5,
      'HDG_UP',
    );
    expect(hdgFrame.contacts[0].bearingDeg).toBeCloseTo(90, 4);
    expect(hdgFrame.contacts[0].relativeBearingDeg).toBeCloseTo(0, 4);
    expect(hdgFrame.contacts[0].screenX).toBeCloseTo(0, 4);
    expect(hdgFrame.contacts[0].screenY).toBeCloseTo(-0.2, 4);
  });

  it('reduces active radar detection strength in low-emission STEALTH mode', () => {
    const contact = makeContact('med', 0, 1000, -7.2 * METERS_PER_NM, 0.75);
    const normalFrame = computeRadarFrame(
      makePlayer(0),
      [contact],
      NORMAL_STEALTH,
      20,
      'HDG_UP',
    );
    const stealthFrame = computeRadarFrame(
      makePlayer(0),
      [contact],
      ACTIVE_STEALTH,
      20,
      'HDG_UP',
    );

    expect(stealthFrame.contacts[0].detectionStrength).toBeLessThan(
      normalFrame.contacts[0].detectionStrength,
    );
  });

  it('attenuates detection with large altitude separation', () => {
    const coAlt = makeContact('co-alt', 0, 1000, -6 * METERS_PER_NM, 0.7);
    const highAlt = makeContact('high-alt', 0, 1000 + 6000, -6 * METERS_PER_NM, 0.7);

    const frame = computeRadarFrame(
      makePlayer(0),
      [coAlt, highAlt],
      NORMAL_STEALTH,
      20,
      'HDG_UP',
    );
    expect(frame.contacts[0].detectionStrength).toBeGreaterThan(
      frame.contacts[1].detectionStrength,
    );
  });

  it('keeps radar altitude telemetry consistent with Glass Cockpit HUD conversions', () => {
    const player = makePlayer(0, { x: 0, y: 1200, z: 0 });
    const contact = makeContact('alt-check', 0, 1500, -2 * METERS_PER_NM);

    const hudVm = computeGlassCockpitViewModel(player);
    const radar = computeRadarFrame(
      player,
      [contact],
      NORMAL_STEALTH,
      5,
      'HDG_UP',
    );

    expect(radar.playerAltitudeFt).toBeCloseTo(hudVm.altitudeFt, 4);
    expect(radar.contacts[0].altitudeDeltaFt).toBeCloseTo(300 * METERS_TO_FEET, 3);
  });
});
