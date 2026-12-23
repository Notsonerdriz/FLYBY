import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Simulation } from '../core/Simulation';
import { createDefaultSimulationConfig } from '../core/SimulationConfig';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import {
  computeGlassCockpitViewModel,
  extractAttitude,
  formatAfterburnerStatus,
  formatMach,
  getFuelLevelState,
  getMachRegime,
} from './hudModel';

function makeTelemetry(
  overrides: Partial<QaTelemetrySnapshot> = {},
): QaTelemetrySnapshot {
  return {
    position: { x: 0, y: 12.02, z: 340 },
    velocity: { x: 0, y: 0, z: 0 },
    orientation: { x: 0, y: 0, z: 0, w: 1 },
    angularVelocity: { x: 0, y: 0, z: 0 },
    airspeed: 0,
    mach: 0,
    speedOfSoundMps: 340.29,
    groundSpeed: 0,
    forwardGroundSpeed: 0,
    altitude: 12.02,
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

describe('Glass Cockpit HUD view model', () => {
  it('computes digital airspeed, ground speed, Mach, altitude, and VSI directly from telemetry', () => {
    const snap = makeTelemetry({
      airspeed: 360,
      mach: 1.15,
      groundSpeed: 350,
      forwardGroundSpeed: 350,
      altitude: 10000,
      altitudeAGL: 9980,
      velocity: { x: 0, y: 12.5, z: -350 },
      grounded: false,
      onRunway: false,
    });

    const vm = computeGlassCockpitViewModel(snap);

    expect(vm.airspeedKt).toBeCloseTo(360 * 1.943844492, 4);
    expect(vm.airspeedText).toBe('700');
    expect(vm.groundSpeedText).toBe('680');
    expect(vm.machText).toBe('M 1.15');
    expect(vm.machRegime).toBe('supersonic');
    expect(vm.altitudeText).toBe('32,808');
    expect(vm.aglText).toBe('32,743');
    expect(vm.verticalSpeedFpm).toBeCloseTo(12.5 * 196.8503937, 3);
    expect(vm.verticalSpeedText).toBe('+2,461');
    expect(vm.vsiRatio).toBeGreaterThan(0);
    expect(vm.flightPhase).toBe('AIRBORNE');
    expect(vm.surfaceLabel).toBe('IN FLIGHT');
  });

  it('classifies subsonic, transonic, and supersonic Mach regimes accurately', () => {
    expect(formatMach(0.62)).toBe('M 0.62');
    expect(getMachRegime(0.79)).toBe('subsonic');
    expect(getMachRegime(0.8)).toBe('transonic');
    expect(getMachRegime(0.99)).toBe('transonic');
    expect(getMachRegime(1.0)).toBe('supersonic');
    expect(getMachRegime(2.0)).toBe('supersonic');
  });

  it('extracts accurate pitch, bank, and heading from orientation quaternions', () => {
    const pitchedUp = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(1, 0, 0),
      THREE.MathUtils.degToRad(15),
    );
    const attitude = extractAttitude({
      x: pitchedUp.x,
      y: pitchedUp.y,
      z: pitchedUp.z,
      w: pitchedUp.w,
    });
    expect(attitude.pitchDeg).toBeCloseTo(15, 4);
    expect(attitude.rollDeg).toBeCloseTo(0, 4);
    expect(attitude.headingDeg).toBeCloseTo(0, 4);

    // 90 deg right yaw (facing East = +X)
    const eastYaw = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      -Math.PI / 2,
    );
    const eastAttitude = extractAttitude({
      x: eastYaw.x,
      y: eastYaw.y,
      z: eastYaw.z,
      w: eastYaw.w,
    });
    expect(eastAttitude.headingDeg).toBeCloseTo(90, 4);

    // 90 deg left yaw (facing West = -X)
    const westYaw = new THREE.Quaternion().setFromAxisAngle(
      new THREE.Vector3(0, 1, 0),
      Math.PI / 2,
    );
    const westAttitude = extractAttitude({
      x: westYaw.x,
      y: westYaw.y,
      z: westYaw.z,
      w: westYaw.w,
    });
    expect(westAttitude.headingDeg).toBeCloseTo(270, 4);
  });

  it('maps engine mode, afterburner stages, fuel alerts, and ground/water surface status', () => {
    expect(formatAfterburnerStatus('IDLE', 0)).toEqual({
      text: 'OFF',
      active: false,
      percent: 0,
    });
    expect(formatAfterburnerStatus('AB', 0.45)).toEqual({
      text: 'STAGE 45%',
      active: true,
      percent: 45,
    });
    expect(formatAfterburnerStatus('AB', 0.98)).toEqual({
      text: 'MAX AB',
      active: true,
      percent: 98,
    });

    expect(getFuelLevelState(80)).toBe('nominal');
    expect(getFuelLevelState(20)).toBe('low');
    expect(getFuelLevelState(8)).toBe('critical');

    const onDeck = computeGlassCockpitViewModel(
      makeTelemetry({ grounded: true, onRunway: true }),
    );
    expect(onDeck.flightPhase).toBe('ON GROUND');
    expect(onDeck.surfaceLabel).toBe('CARRIER DECK');

    const firmLanding = computeGlassCockpitViewModel(
      makeTelemetry({ grounded: true, landingQuality: 'FIRM' }),
    );
    expect(firmLanding.surfaceLabel).toBe('LANDED • FIRM');

    const waterCrash = computeGlassCockpitViewModel(
      makeTelemetry({ crashed: true, waterContact: true, grounded: false }),
    );
    expect(waterCrash.surfaceLabel).toBe('CRASHED / SINKING');
    expect(waterCrash.flightPhase).toBe('CRASHED');

    const onWater = computeGlassCockpitViewModel(
      makeTelemetry({
        grounded: true,
        onRunway: false,
        waterContact: true,
        fuelKg: 75,
        fuelPercent: 7.5,
      }),
    );
    expect(onWater.flightPhase).toBe('ON GROUND');
    expect(onWater.surfaceLabel).toBe('WATER');
    expect(onWater.fuelState).toBe('critical');
    expect(onWater.fuelKgText).toBe('75');
    expect(onWater.fuelPercentText).toBe('8');
  });

  it('tracks live Simulation transitions from IDLE to MIL and AB without hardcoded values', () => {
    const fakeInput = {
      throttle: 1,
      getInput: () => ({
        pitch: 0,
        yaw: 0,
        roll: 0,
        throttle: fakeInput.throttle,
        afterburner: true,
      }),
      dispose: () => {},
    };

    const simulation = new Simulation(
      createDefaultSimulationConfig(1.47),
      fakeInput as never,
    );

    const idleVm = computeGlassCockpitViewModel(simulation.getTelemetry());
    expect(idleVm.engineMode).toBe('IDLE');
    expect(idleVm.afterburnerActive).toBe(false);
    expect(idleVm.airspeedText).toBe('0');
    expect(idleVm.machText).toBe('M 0.00');
    expect(idleVm.flightPhase).toBe('ON GROUND');

    // Advance 1.5s at full throttle input -> enters MIL mode
    for (let i = 0; i < 45; i += 1) {
      simulation.update(1 / 30);
    }
    const milVm = computeGlassCockpitViewModel(simulation.getTelemetry());
    expect(milVm.engineMode).toBe('MIL');
    expect(milVm.throttlePercent).toBeGreaterThan(40);
    expect(milVm.airspeedKt).toBeGreaterThan(0);

    // Advance another 2.5s -> reaches full throttle & engages AB afterburner
    for (let i = 0; i < 75; i += 1) {
      simulation.update(1 / 30);
    }
    const abVm = computeGlassCockpitViewModel(simulation.getTelemetry());
    expect(abVm.engineMode).toBe('AB');
    expect(abVm.afterburnerActive).toBe(true);
    expect(abVm.afterburnerPercent).toBeGreaterThan(80);
    expect(abVm.fuelKg).toBeLessThan(1000);
  });
});
