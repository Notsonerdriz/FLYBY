
/**
 * Pure runway marking layout. No Three.js here, so it can be unit-tested.
 *
 * Coordinate convention:
 * - Runway lies along the Z axis, centred on the origin.
 * - North is -Z.
 * - X is across the runway.
 * - All distances are in metres.
 */

export const RUNWAY_LENGTH_METERS = 1500;
export const RUNWAY_WIDTH_METERS = 45;
export const RUNWAY_SURFACE_HEIGHT = 0.02;

export interface MarkingRect {
  x: number;
  z: number;
  width: number;
  length: number;
}

const EDGE_LINE_WIDTH = 0.45;
const EDGE_LINE_INSET = 1.0;
const EDGE_LINE_END_MARGIN = 5;

const THRESHOLD_OFFSET = 12;
const THRESHOLD_BAR_LENGTH = 30;
const THRESHOLD_BAR_WIDTH = 1.8;
const THRESHOLD_BAR_SPACING = 3.6;

const CENTERLINE_START = 60;
const DASH_LENGTH = 30;
const DASH_GAP = 20;
const DASH_WIDTH = 0.9;

export function computeRunwayMarkings(
  length: number,
  width: number,
): MarkingRect[] {
  const halfLength = length / 2;
  const halfWidth = width / 2;
  const markings: MarkingRect[] = [];

  // Edge lines
  const edgeX = halfWidth - EDGE_LINE_INSET;
  const edgeLength = length - EDGE_LINE_END_MARGIN * 2;

  for (const side of [-1, 1]) {
    markings.push({
      x: side * edgeX,
      z: 0,
      width: EDGE_LINE_WIDTH,
      length: edgeLength,
    });
  }

  // Threshold bars
  const barLimitX =
    halfWidth - EDGE_LINE_INSET - EDGE_LINE_WIDTH / 2 - 1;
  const barCenterZ =
    halfLength - THRESHOLD_OFFSET - THRESHOLD_BAR_LENGTH / 2;

  for (const end of [-1, 1]) {
    for (let i = 0; ; i++) {
      const x = THRESHOLD_BAR_SPACING * (i + 1);

      if (x + THRESHOLD_BAR_WIDTH / 2 > barLimitX) {
        break;
      }

      for (const side of [-1, 1]) {
        markings.push({
          x: side * x,
          z: end * barCenterZ,
          width: THRESHOLD_BAR_WIDTH,
          length: THRESHOLD_BAR_LENGTH,
        });
      }
    }
  }

  // Dashed centreline
  const usableLength = length - CENTERLINE_START * 2;
  const period = DASH_LENGTH + DASH_GAP;
  const dashCount = Math.max(
    0,
    Math.floor((usableLength + DASH_GAP) / period),
  );
  const span = dashCount * period - DASH_GAP;

  for (let i = 0; i < dashCount; i++) {
    markings.push({
      x: 0,
      z: -span / 2 + DASH_LENGTH / 2 + i * period,
      width: DASH_WIDTH,
      length: DASH_LENGTH,
    });
  }

  return markings;
}
