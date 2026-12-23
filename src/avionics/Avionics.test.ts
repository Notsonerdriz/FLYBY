import { describe, expect, it, vi } from 'vitest';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import { METERS_PER_NM } from '../radar/RadarModel';
import type { OpposingSensorAssessment } from '../radar/SensorModel';
import type { StealthState } from '../stealth/StealthSystem';
import { AvionicsManager } from './AvionicsManager';
import { sanitizeFinite } from './DisplayState';
import { computeFlightDirectorCue } from './FlightDirector';
import { MFDController } from './MFDController';
import { NavigationSystem, wrapRelativeBearingDeg } from './NavigationSystem';

function makeTelemetry(overrides: Partial<QaTelemetrySnapshot> = {}): QaTelemetrySnapshot {
  return {
    position: { x: 0, y: 1000, z: 0 },
    velocity: { x: 0, y: 0, z: -150 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    airspeed: 150,
    mach: 0.45,
    speedOfSoundMps: 336.4,
    groundSpeed: 150,
    forwardGroundSpeed: 150,
    altitude: 1000,
    altitudeAGL: 1000,
    throttle: 0.65,
    engineSpool: 0.65,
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
    physicsSteps: 60,
    simulationTime: 10,
    ...overrides,
  };
}

const STEALTH_NORMAL: StealthState = {
  mode: 'NORMAL',
  enabled: false,
  signature: 0.85,
  signaturePercent: 85,
  status: 'STANDARD',
  sensorRangeMultiplier: 1.0,
};

const SENSORS_CLEAR: OpposingSensorAssessment = {
  status: 'CLEAR',
  maxConfidence: 0,
  confidencePercent: 0,
  detectingCount: 0,
  trackingCount: 0,
  nearestCallsign: null,
  nearestRangeNm: null,
  perObserver: [],
};

const SENSORS_DETECTED: OpposingSensorAssessment = {
  status: 'DETECTED',
  maxConfidence: 0.78,
  confidencePercent: 78,
  detectingCount: 1,
  trackingCount: 0,
  nearestCallsign: 'VEX-12',
  nearestRangeNm: 3.1,
  perObserver: [],
};

describe('Avionics v1', () => {
  it('computes accurate bearing, distance (NM), ETA, and waypoint sequencing', () => {
    const nav = new NavigationSystem([
      { id: 'wp1', label: 'ONE', x: METERS_PER_NM, y: 1000, z: 0, targetAltitudeFt: 3281 },
      { id: 'wp2', label: 'TWO', x: METERS_PER_NM, y: 1000, z: -2000, targetAltitudeFt: 3281 },
    ]);

    const sol = nav.compute(0, 0, 0, 100, false);
    expect(sol).not.toBeNull();
    expect(sol!.bearingDeg).toBeCloseTo(90, 4);
    expect(sol!.relativeBearingDeg).toBeCloseTo(90, 4);
    expect(sol!.distanceNm).toBeCloseTo(1, 5);
    expect(sol!.etaSeconds).toBeCloseTo(METERS_PER_NM / 100, 3);

    // Auto-advance when within capture radius
    const advanced = nav.compute(METERS_PER_NM, 0, 0, 100, true);
    expect(advanced!.waypoint.id).toBe('wp2');
  });

  it('wraps relative bearing and clamps FlightDirector cues safely', () => {
    expect(wrapRelativeBearingDeg(350 - 10)).toBeCloseTo(-20, 5);
    expect(wrapRelativeBearingDeg(10 - 350)).toBeCloseTo(20, 5);

    const cue = computeFlightDirectorCue(0, 1000, 120, 8000);
    expect(cue).not.toBeNull();
    expect(cue!.bankCueDeg).toBe(25);
    expect(cue!.pitchCueDeg).toBe(12);

    expect(computeFlightDirectorCue(NaN, 1000, 90, 2000)).toBeNull();
  });

  it('manages MFD page transitions and notifies subscribers', () => {
    const mfd = new MFDController('RADAR');
    const listener = vi.fn();
    const unsub = mfd.subscribe(listener);

    expect(mfd.setPageByNumber(2)).toBe(true);
    expect(mfd.activePage).toBe('NAVIGATION');
    expect(mfd.nextPage()).toBe('ENGINE');
    expect(mfd.previousPage()).toBe('NAVIGATION');
    expect(mfd.setPageByNumber(9)).toBe(false);
    expect(listener).toHaveBeenCalledTimes(3);

    unsub();
    mfd.setPage('STATUS');
    expect(listener).toHaveBeenCalledTimes(3);
  });

  it('maps live telemetry warnings and safely sanitizes invalid values', () => {
    const avionics = new AvionicsManager();
    const snap = avionics.update(
      makeTelemetry({ fuelPercent: 8, fuelKg: 80, engineMode: 'AB', afterburnerLevel: 0.9 }),
      STEALTH_NORMAL,
      SENSORS_DETECTED,
      null,
    );

    const ids = snap.warnings.map((w) => w.id);
    expect(ids).toContain('fuel-crit');
    expect(ids).toContain('sensor-detect');
    expect(ids).toContain('ab-active');

    expect(sanitizeFinite(NaN, 0)).toBe(0);
    expect(sanitizeFinite(Infinity, 5)).toBe(5);
    expect(sanitizeFinite(42.5, 0)).toBe(42.5);

    const clean = avionics.update(
      makeTelemetry({ airspeed: NaN, groundSpeed: Infinity }),
      STEALTH_NORMAL,
      SENSORS_CLEAR,
      null,
    );
    expect(clean.flight.valid).toBe(false);
    expect(Number.isFinite(clean.flight.airspeedKt)).toBe(true);
    expect(clean.navigation.etaSeconds).toBeNull();
  });
});
