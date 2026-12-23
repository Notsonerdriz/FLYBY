import { describe, expect, it } from 'vitest';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import { MissionManager } from './MissionManager';

function makeSnap(overrides: Partial<QaTelemetrySnapshot> = {}): QaTelemetrySnapshot {
  return {
    position: { x: 8000, y: 5.5, z: -3040 },
    velocity: { x: 0, y: 0, z: 0 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    airspeed: 0,
    mach: 0,
    speedOfSoundMps: 340,
    groundSpeed: 0,
    forwardGroundSpeed: 0,
    altitude: 5.5,
    altitudeAGL: 0,
    throttle: 0,
    engineSpool: 0,
    afterburnerLevel: 0,
    engineMode: 'IDLE',
    fuelKg: 1000,
    fuelPercent: 100,
    grounded: true,
    onRunway: true,
    waterContact: false,
    waterImpactSpeed: 0,
    crashed: false,
    landingImpactSpeed: 0,
    landingQuality: 'NONE',
    physicsSteps: 0,
    simulationTime: 0,
    ...overrides,
  };
}

describe('MissionManager', () => {
  it('completes Mission 01 sequentially from real telemetry and produces debrief score', () => {
    const mm = new MissionManager();
    expect(mm.selectMission('mission-01-first-flight')).toBe(true);
    expect(mm.getState()).toBe('BRIEFING');
    expect(mm.startMission(1000)).toBe(true);
    expect(mm.getState()).toBe('ACTIVE');

    // Takeoff
    mm.update(1, makeSnap({ grounded: false, altitude: 60, altitudeAGL: 50, airspeed: 90, fuelKg: 990 }), null);
    // Climb >= 1500 ft (~458 m)
    mm.update(10, makeSnap({ grounded: false, altitude: 500, altitudeAGL: 495, airspeed: 140, mach: 0.42, fuelKg: 960 }), null);
    // Reach ALPHA waypoint (8000, -6500)
    mm.update(15, makeSnap({ grounded: false, position: { x: 8000, y: 500, z: -6500 }, altitude: 500, altitudeAGL: 495, fuelKg: 930 }), null);
    // Land smoothly at AUREL Main (8000, -4000)
    const state = mm.update(
      20,
      makeSnap({
        grounded: true,
        position: { x: 8000, y: 5.5, z: -4000 },
        landingQuality: 'SMOOTH',
        fuelKg: 900,
      }),
      null,
    );

    expect(state).toBe('COMPLETED');
    const debrief = mm.getDebrief()!;
    expect(debrief.result).toBe('COMPLETED');
    expect(debrief.grade).toBe('S');
    expect(debrief.score).toBe(1000);
    expect(debrief.fuelConsumedKg).toBe(100);
  });

  it('fails cleanly when aircraft crashes into ocean', () => {
    const mm = new MissionManager();
    mm.selectMission('mission-02-cross-country');
    mm.startMission(1000);
    const state = mm.update(5, makeSnap({ crashed: true, waterContact: true, grounded: false }), null);
    expect(state).toBe('FAILED');
    expect(mm.getDebrief()?.grade).toBe('F');
  });
});
