import { describe, expect, it } from 'vitest';
import { calculateStandardAtmosphere } from './Atmosphere';

describe('Standard atmosphere', () => {
  it('returns standard sea-level conditions', () => {
    const air = calculateStandardAtmosphere(0);

    expect(air.temperatureK).toBeCloseTo(288.15, 2);
    expect(air.pressurePa).toBeCloseTo(101325, 0);
    expect(air.densityKgM3).toBeCloseTo(1.225, 2);
    expect(air.speedOfSoundMps).toBeCloseTo(340.3, 0);
  });

  it('reduces pressure and density as altitude increases', () => {
    const seaLevel = calculateStandardAtmosphere(0);
    const highAltitude = calculateStandardAtmosphere(10000);

    expect(highAltitude.pressurePa).toBeLessThan(seaLevel.pressurePa);
    expect(highAltitude.densityKgM3).toBeLessThan(seaLevel.densityKgM3);
    expect(highAltitude.temperatureK).toBeLessThan(seaLevel.temperatureK);
  });

  it('keeps temperature constant in the lower stratosphere layer', () => {
    const lower = calculateStandardAtmosphere(12000);
    const upper = calculateStandardAtmosphere(18000);

    expect(lower.temperatureK).toBeCloseTo(upper.temperatureK, 5);
    expect(upper.pressurePa).toBeLessThan(lower.pressurePa);
  });

  it('clamps altitude to the supported model range', () => {
    expect(calculateStandardAtmosphere(-500).altitudeM).toBe(0);
    expect(calculateStandardAtmosphere(50000).altitudeM).toBe(20000);
  });
});
