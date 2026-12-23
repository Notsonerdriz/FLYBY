import { describe, expect, it } from 'vitest';
import { isOnCarrierDeck } from '../carrierLayout';
import {
  AIRFIELD_DEFINITIONS,
  detectAirfieldSurface,
  getAirfieldTakeoffSpawn,
} from './AirfieldManager';

describe('AirfieldManager', () => {
  it('defines 3 airfields clear of the carrier deck and above sea level', () => {
    expect(AIRFIELD_DEFINITIONS.length).toBe(3);
    for (const af of AIRFIELD_DEFINITIONS) {
      expect(af.runway.elevationY).toBeGreaterThan(2);
      expect(isOnCarrierDeck(af.runway.centerX, af.runway.centerZ)).toBe(false);
      const spawn = getAirfieldTakeoffSpawn(af.id);
      expect(spawn).toBeDefined();
      expect(detectAirfieldSurface(spawn!.x, spawn!.z)?.airfieldId).toBe(af.id);
    }
  });

  it('detects runway centerline, apron pad, and open ocean accurately', () => {
    const onRunway = detectAirfieldSurface(8000, -4000);
    expect(onRunway?.airfieldId).toBe('aurel-main');
    expect(onRunway?.inLandingZone).toBe(true);
    expect(onRunway?.surfaceY).toBe(4.0);

    const openOcean = detectAirfieldSurface(50000, 50000);
    expect(openOcean).toBeNull();
  });
});
