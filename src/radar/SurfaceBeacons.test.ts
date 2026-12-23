import { describe, expect, it } from 'vitest';
import { METERS_PER_NM } from './RadarModel';
import {
  getSurfaceBeaconDefs,
  projectSurfaceBeacons,
} from './SurfaceBeacons';

describe('SurfaceBeacons', () => {
  it('includes CVX-01 carrier and all 3 land-based airfields', () => {
    const defs = getSurfaceBeaconDefs();
    expect(defs.length).toBe(4);
    expect(defs.map((d) => d.shortCode)).toEqual([
      'CVX-01',
      'AUREL',
      'KSTRL',
      'HRBR',
    ]);
  });

  it('projects carrier accurately in HDG_UP and clamps distant airfields to scope rim', () => {
    // Player 1 NM South of carrier facing North -> carrier dead ahead at (0, -0.2)
    const beacons = projectSurfaceBeacons(
      0,
      METERS_PER_NM,
      0,
      5,
      'HDG_UP',
      'aurel-main',
    );
    const carrier = beacons.find((b) => b.id === 'carrier-cvx01')!;
    expect(carrier.inScope).toBe(true);
    expect(carrier.rangeNm).toBeCloseTo(1, 4);
    expect(carrier.screenX).toBeCloseTo(0, 4);
    expect(carrier.screenY).toBeCloseTo(-0.2, 4);
    expect(carrier.centerlineOffsetM).toBeCloseTo(0, 3);

    const aurel = beacons.find((b) => b.id === 'aurel-main')!;
    expect(aurel.isTarget).toBe(true);
    expect(aurel.inScope).toBe(false);
    expect(Math.hypot(aurel.clampedX, aurel.clampedY)).toBeCloseTo(0.96, 3);
  });
});
