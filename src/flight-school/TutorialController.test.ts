import { describe, expect, it } from 'vitest';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import type { StealthState } from '../stealth/StealthSystem';
import { TutorialController } from './TutorialController';

const SNAP: QaTelemetrySnapshot = {
  position: { x: 0, y: 15, z: 340 },
  velocity: { x: 0, y: 0, z: 0 },
  orientation: { x: 0, y: 0, z: 0, w: 1 },
  angularVelocity: { x: 0, y: 0, z: 0 },
  airspeed: 0,
  mach: 0,
  speedOfSoundMps: 340,
  groundSpeed: 0,
  forwardGroundSpeed: 0,
  altitude: 15,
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
};

const STEALTH_OFF: StealthState = {
  mode: 'NORMAL',
  enabled: false,
  signature: 0.85,
  signaturePercent: 85,
  status: 'STANDARD',
  sensorRangeMultiplier: 1,
};

describe('TutorialController (Flight School 2.0)', () => {
  it('provides all 16 curriculum lessons across 8 modules', () => {
    const tc = new TutorialController();
    expect(tc.getLessons().length).toBe(16);
  });

  it('advances only on actual player action and supports pause/retry', () => {
    const tc = new TutorialController();
    expect(tc.startLesson('lesson-03-throttle', 'NORMAL')).toBe(true);

    // Below threshold -> does not auto-advance
    expect(
      tc.evaluate({
        telemetry: { ...SNAP, throttle: 0.1 },
        radarFrame: null,
        stealth: STEALTH_OFF,
        activeMfdPage: 'RADAR',
        pitchPressed: false,
      }),
    ).toBe(false);

    // Paused -> does not advance even when satisfied
    tc.togglePause();
    expect(
      tc.evaluate({
        telemetry: { ...SNAP, throttle: 0.6 },
        radarFrame: null,
        stealth: STEALTH_OFF,
        activeMfdPage: 'RADAR',
        pitchPressed: false,
      }),
    ).toBe(false);

    tc.togglePause();
    expect(
      tc.evaluate({
        telemetry: { ...SNAP, throttle: 0.6 },
        radarFrame: null,
        stealth: STEALTH_OFF,
        activeMfdPage: 'RADAR',
        pitchPressed: false,
      }),
    ).toBe(true);
    expect(tc.isCompleted()).toBe(true);

    tc.retryLesson('NORMAL');
    expect(tc.isCompleted()).toBe(false);
    expect(tc.getStepIndex()).toBe(0);
  });
});
