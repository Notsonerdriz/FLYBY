import { describe, expect, it } from 'vitest';
import { TrafficManager } from './TrafficManager';
import type { TrafficAircraftConfig } from './TrafficTypes';

const TEST_REGIONAL: TrafficAircraftConfig = {
  id: 'test-regional-1',
  callsign: 'REG-1',
  category: 'civilian',
  behavior: 'regional',
  cruiseSpeedMps: 140,
  maxTurnRateRadPerSec: 0.16,
  maxClimbRateMps: 20,
  signature: 0.85,
  sensorCapability: 0.6,
  accentColor: 0x7be3ff,
  route: {
    id: 'regional-1',
    mode: 'transit',
    waypoints: [
      { x: 0, y: 1000, z: 0 },
      { x: 0, y: 1100, z: -1200 },
    ],
  },
  initialWaypointIndex: 1,
  minAltitudeM: 800,
  maxAltitudeM: 2200,
};

const TEST_CRUISE: TrafficAircraftConfig = {
  id: 'test-cruise-1',
  callsign: 'CRS-1',
  category: 'research',
  behavior: 'cruise',
  cruiseSpeedMps: 190,
  maxTurnRateRadPerSec: 0.11,
  maxClimbRateMps: 24,
  signature: 0.65,
  sensorCapability: 0.9,
  accentColor: 0xffbe5c,
  route: {
    id: 'cruise-1',
    mode: 'transit',
    waypoints: [
      { x: 0, y: 2600, z: 0 },
      { x: 0, y: 2650, z: -1500 },
    ],
  },
  initialWaypointIndex: 1,
  minAltitudeM: 2200,
  maxAltitudeM: 3600,
};

describe('TrafficManager (independent regional airspace)', () => {
  it('advances smoothly along waypoints and maintains cruise speed', () => {
    const manager = new TrafficManager([TEST_REGIONAL]);
    const initial = manager.getSnapshots()[0];
    expect(initial.position.z).toBeCloseTo(0, 4);
    expect(initial.behavior).toBe('regional');

    for (let i = 0; i < 120; i += 1) {
      manager.update(1 / 60);
    }

    const after = manager.getSnapshots()[0];
    expect(after.position.z).toBeLessThan(-260);
    expect(after.position.z).toBeGreaterThan(-300);
    expect(after.speedMps).toBeCloseTo(140, 1);
  });

  it('generates fresh regional continuation routes without looping back to origin', () => {
    const manager = new TrafficManager([TEST_REGIONAL]);

    for (let i = 0; i < 720; i += 1) {
      manager.update(1 / 60);
    }

    const snap = manager.getSnapshots()[0];
    expect(snap.routesCompleted).toBeGreaterThanOrEqual(1);
    expect(snap.routeId).toContain('-seg-');
    expect(Math.hypot(snap.position.x, snap.position.z)).toBeGreaterThan(800);
  });

  it('keeps aircraft on independent routes without teleporting when player flies 80 km away', () => {
    const manager = new TrafficManager([TEST_CRUISE]);
    const before = manager.getSnapshots()[0];

    const farObserver = {
      position: { x: 0, y: 2000, z: -80000 },
      velocity: { x: 0, y: 0, z: -200 },
    };

    // Update 1 second at reduced distant LOD cadence
    for (let i = 0; i < 60; i += 1) {
      manager.update(1 / 60, farObserver);
    }

    const after = manager.getSnapshots()[0];
    const movedDistance = Math.hypot(
      after.position.x - before.position.x,
      after.position.z - before.position.z,
    );

    // Must continue normally (~190 m moved in 1 s), NEVER teleport toward the player.
    expect(movedDistance).toBeGreaterThan(150);
    expect(movedDistance).toBeLessThan(240);
    expect(Math.abs(after.position.z)).toBeLessThan(1000);
  });

  it('supports configurable regional airspace bounds and dynamic population scaling', () => {
    const manager = new TrafficManager(
      [TEST_REGIONAL, TEST_CRUISE],
      2,
      { halfExtentM: 90000, centerX: 5000, centerZ: -5000 },
    );
    expect(manager.airspaceConfig.halfExtentM).toBe(90000);
    expect(manager.getSnapshots().length).toBe(2);

    manager.setMaxPopulation(1);
    expect(manager.getSnapshots().length).toBe(1);

    manager.setMaxPopulation(2);
    expect(manager.getSnapshots().length).toBe(2);
  });
});
