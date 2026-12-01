
import { describe, expect, it } from 'vitest';
import {
  RUNWAY_LENGTH_METERS,
  RUNWAY_WIDTH_METERS,
  computeRunwayMarkings,
} from './runwayLayout';

describe('computeRunwayMarkings', () => {
  const markings = computeRunwayMarkings(
    RUNWAY_LENGTH_METERS,
    RUNWAY_WIDTH_METERS,
  );

  it('produces 2 edge lines, 20 threshold bars and 28 centreline dashes', () => {
    expect(markings).toHaveLength(50);
  });

  it('keeps every marking inside the runway surface', () => {
    for (const m of markings) {
      expect(Math.abs(m.x) + m.width / 2).toBeLessThanOrEqual(
        RUNWAY_WIDTH_METERS / 2 + 1e-9,
      );
      expect(Math.abs(m.z) + m.length / 2).toBeLessThanOrEqual(
        RUNWAY_LENGTH_METERS / 2 + 1e-9,
      );
    }
  });

  it('is symmetric about the runway centre', () => {
    for (const m of markings) {
      const hasMirror = markings.some(
        (other) =>
          Math.abs(other.x + m.x) < 1e-9 &&
          Math.abs(other.z + m.z) < 1e-9 &&
          other.width === m.width &&
          other.length === m.length,
      );

      expect(hasMirror).toBe(true);
    }
  });
});
