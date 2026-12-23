import { describe, expect, it } from 'vitest';
import {
  GLIDESLOPE_ANGLE_DEG,
  computeApproachGuidance,
} from './ApproachGuidance';
import { CARRIER_DECK_SURFACE_HEIGHT } from '../world/carrierLayout';
import { METERS_PER_NM } from '../radar/RadarModel';

const TAN_3_DEG = Math.tan((GLIDESLOPE_ANGLE_DEG * Math.PI) / 180);

function makeTelemetry(
  x: number,
  y: number,
  z: number,
  grounded = false,
  crashed = false,
) {
  return {
    position: { x, y, z },
    grounded,
    crashed,
  };
}

describe('ApproachGuidance', () => {
  it('returns null when grounded, crashed, or beyond 6 NM of any runway', () => {
    expect(
      computeApproachGuidance(
        makeTelemetry(0, CARRIER_DECK_SURFACE_HEIGHT + 5, 1000, true, false),
      ),
    ).toBeNull();

    expect(
      computeApproachGuidance(
        makeTelemetry(0, 200, 1000, false, true),
      ),
    ).toBeNull();

    // 7 NM south of carrier (far from CVX-01 and all airfields)
    expect(
      computeApproachGuidance(
        makeTelemetry(0, 800, 7 * METERS_PER_NM + 450, false, false),
      ),
    ).toBeNull();
  });

  it('computes zero localizer and zero 3-deg glideslope error on exact CVX-01 approach centerline', () => {
    // CVX-01 threshold for northbound RWY 36 is z = +450m.
    // Position 1.0 NM (1852 m) short of threshold => z = 450 + 1852 = 2302 m.
    const distFromThresholdM = METERS_PER_NM;
    const idealY = CARRIER_DECK_SURFACE_HEIGHT + distFromThresholdM * TAN_3_DEG;

    const guidance = computeApproachGuidance(
      makeTelemetry(0, idealY, 450 + distFromThresholdM),
      'carrier-cvx01',
    );

    expect(guidance).not.toBeNull();
    expect(guidance!.targetId).toBe('carrier-cvx01');
    expect(guidance!.runwayDesignator).toBe('36');
    expect(guidance!.distanceNm).toBeCloseTo(1.0, 4);
    expect(guidance!.alongToThresholdM).toBeCloseTo(METERS_PER_NM, 2);
    expect(guidance!.lateralOffsetM).toBeCloseTo(0, 5);
    expect(guidance!.localizerDeviation).toBeCloseTo(0, 5);
    expect(guidance!.glideslopeErrorM).toBeCloseTo(0, 5);
    expect(guidance!.glideslopeDeviation).toBeCloseTo(0, 5);
  });

  it('reports symmetric left/right localizer deviation signs relative to approach direction', () => {
    const zNorthbound = 2450; // 2000 m south of RWY 36 threshold
    const idealY = CARRIER_DECK_SURFACE_HEIGHT + 2000 * TAN_3_DEG;

    const rightOfCenter = computeApproachGuidance(
      makeTelemetry(45, idealY, zNorthbound),
      'carrier-cvx01',
    )!;
    const leftOfCenter = computeApproachGuidance(
      makeTelemetry(-45, idealY, zNorthbound),
      'carrier-cvx01',
    )!;

    expect(rightOfCenter.runwayDesignator).toBe('36');
    expect(rightOfCenter.lateralOffsetM).toBeCloseTo(45, 3);
    expect(rightOfCenter.localizerDeviation).toBeGreaterThan(0);
    expect(rightOfCenter.localizerDeviation).toBeLessThan(1);

    expect(leftOfCenter.lateralOffsetM).toBeCloseTo(-45, 3);
    expect(leftOfCenter.localizerDeviation).toBeCloseTo(
      -rightOfCenter.localizerDeviation,
      5,
    );

    // Reciprocal RWY 18 approach (aircraft north of carrier flying south toward z=-450):
    // +X is pilot's LEFT when flying south!
    const zSouthbound = -2450;
    const southEast = computeApproachGuidance(
      makeTelemetry(45, idealY, zSouthbound),
      'carrier-cvx01',
    )!;
    expect(southEast.runwayDesignator).toBe('18');
    expect(southEast.lateralOffsetM).toBeCloseTo(-45, 3);
    expect(southEast.localizerDeviation).toBeLessThan(0);
  });

  it('reports positive deviation above 3-deg glideslope and negative below it', () => {
    const dAlong = 3000;
    const idealY = CARRIER_DECK_SURFACE_HEIGHT + dAlong * TAN_3_DEG;

    const high = computeApproachGuidance(
      makeTelemetry(0, idealY + 30, 450 + dAlong),
      'carrier-cvx01',
    )!;
    const low = computeApproachGuidance(
      makeTelemetry(0, idealY - 30, 450 + dAlong),
      'carrier-cvx01',
    )!;

    expect(high.glideslopeErrorM).toBeCloseTo(30, 3);
    expect(high.glideslopeDeviation).toBeGreaterThan(0);
    expect(high.glideslopeDeviation).toBeLessThanOrEqual(1);

    expect(low.glideslopeErrorM).toBeCloseTo(-30, 3);
    expect(low.glideslopeDeviation).toBeCloseTo(-high.glideslopeDeviation, 5);
  });

  it('selects nearest airfield automatically within 6 NM when no target is pinned', () => {
    // Near AUREL Main Airbase (center 8000, y=4, z=-4000, length=2200 => south threshold z=-2900)
    const guidance = computeApproachGuidance(
      makeTelemetry(8000, 120, -2900 + 1852),
    );
    expect(guidance).not.toBeNull();
    expect(guidance!.targetId).toBe('aurel-main');
    expect(guidance!.shortCode).toBe('AUREL');
    expect(guidance!.distanceNm).toBeCloseTo(1.0, 3);
  });
});
