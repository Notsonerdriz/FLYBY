import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import { METERS_PER_NM } from '../radar/RadarModel';
import {
  getSurfaceBeaconDefs,
  type SurfaceBeaconDef,
} from '../radar/SurfaceBeacons';

export const APPROACH_MAX_RANGE_NM = 6;
export const GLIDESLOPE_ANGLE_DEG = 3;
export const LOCALIZER_FULL_SCALE_DEG = 2.5;
export const GLIDESLOPE_FULL_SCALE_DEG = 0.7;

const DEG_TO_RAD = Math.PI / 180;
const RAD_TO_DEG = 180 / Math.PI;
const GLIDESLOPE_TAN = Math.tan(GLIDESLOPE_ANGLE_DEG * DEG_TO_RAD);

export interface ApproachGuidance {
  readonly targetId: string;
  readonly shortCode: string;
  readonly targetName: string;
  readonly kind: 'CARRIER' | 'AIRFIELD';
  readonly runwayDesignator: string;
  readonly inboundHeadingDeg: number;
  readonly distanceNm: number;
  /** Distance along inbound axis short of threshold (metres; negative past threshold). */
  readonly alongToThresholdM: number;
  /** Signed lateral centerline offset (metres; > 0 right of centerline, < 0 left). */
  readonly lateralOffsetM: number;
  /** Normalized angular localizer deviation (-1..+1; + = right of centerline). */
  readonly localizerDeviation: number;
  /** Aircraft altitude error relative to ideal 3-deg glideslope (metres; > 0 above). */
  readonly glideslopeErrorM: number;
  /** Normalized 3-deg glideslope deviation (-1..+1; + = above glideslope). */
  readonly glideslopeDeviation: number;
  readonly idealAltitudeM: number;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function formatRunwayDesignator(headingDeg: number): string {
  const num = Math.round(normalizeDeg(headingDeg) / 10) || 36;
  return String(num === 0 ? 36 : num).padStart(2, '0');
}

function evaluateBeaconApproach(
  beacon: SurfaceBeaconDef,
  px: number,
  py: number,
  pz: number,
): ApproachGuidance {
  const headingRad = beacon.headingDeg * DEG_TO_RAD;
  // Runway axis heading 0 deg points North (-Z); perpendicular right is +X.
  const baseFx = Math.sin(headingRad);
  const baseFz = -Math.cos(headingRad);

  const dxCenter = px - beacon.x;
  const dzCenter = pz - beacon.z;
  const alongFromCenter = dxCenter * baseFx + dzCenter * baseFz;

  // Choose whichever runway threshold the aircraft is approaching from.
  const reversed = alongFromCenter > 0;
  const inboundHeadingDeg = normalizeDeg(
    reversed ? beacon.headingDeg + 180 : beacon.headingDeg,
  );
  const fx = reversed ? -baseFx : baseFx;
  const fz = reversed ? -baseFz : baseFz;
  const rx = -fz;
  const rz = fx;

  const halfLength = beacon.runwayLengthM * 0.5;
  const thresholdX = beacon.x - fx * halfLength;
  const thresholdZ = beacon.z - fz * halfLength;

  const dxThreshold = px - thresholdX;
  const dzThreshold = pz - thresholdZ;

  // Along inbound axis: positive when approaching threshold, negative past it.
  const alongToThresholdM = -(dxThreshold * fx + dzThreshold * fz);
  const lateralOffsetM = dxThreshold * rx + dzThreshold * rz;
  const distanceNm = Math.hypot(dxThreshold, dzThreshold) / METERS_PER_NM;

  const locAngleDeg =
    Math.atan2(lateralOffsetM, Math.max(150, alongToThresholdM + 150)) *
    RAD_TO_DEG;
  const localizerDeviation = clamp(
    locAngleDeg / LOCALIZER_FULL_SCALE_DEG,
    -1,
    1,
  );

  const idealHeightAboveSurfaceM =
    Math.max(0, alongToThresholdM) * GLIDESLOPE_TAN;
  const idealAltitudeM = beacon.y + idealHeightAboveSurfaceM;
  const glideslopeErrorM = py - idealAltitudeM;
  const gsAngleDeg =
    Math.atan2(glideslopeErrorM, Math.max(150, alongToThresholdM + 150)) *
    RAD_TO_DEG;
  const glideslopeDeviation = clamp(
    gsAngleDeg / GLIDESLOPE_FULL_SCALE_DEG,
    -1,
    1,
  );

  return {
    targetId: beacon.id,
    shortCode: beacon.shortCode,
    targetName: beacon.name,
    kind: beacon.kind,
    runwayDesignator: formatRunwayDesignator(inboundHeadingDeg),
    inboundHeadingDeg,
    distanceNm,
    alongToThresholdM,
    lateralOffsetM,
    localizerDeviation,
    glideslopeErrorM,
    glideslopeDeviation,
    idealAltitudeM,
  };
}

/**
 * Pure ILS localizer + 3-degree glideslope guidance relative to CVX-01 or
 * land airfields. Returns null when grounded, crashed, or beyond 6 NM.
 */
export function computeApproachGuidance(
  telemetry: Pick<QaTelemetrySnapshot, 'position' | 'grounded' | 'crashed'>,
  targetFieldId?: string | null,
): ApproachGuidance | null {
  if (telemetry.grounded || telemetry.crashed) return null;

  const { x, y, z } = telemetry.position;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(z)) {
    return null;
  }

  const beacons = getSurfaceBeaconDefs();

  if (targetFieldId) {
    const preferred = beacons.find((b) => b.id === targetFieldId);
    if (preferred) {
      const centerDistNm =
        Math.hypot(x - preferred.x, z - preferred.z) / METERS_PER_NM;
      const guidance = evaluateBeaconApproach(preferred, x, y, z);
      if (
        Math.min(centerDistNm, guidance.distanceNm) <= APPROACH_MAX_RANGE_NM
      ) {
        return guidance;
      }
    }
  }

  let nearestBeacon: SurfaceBeaconDef | null = null;
  let nearestDistM = APPROACH_MAX_RANGE_NM * METERS_PER_NM;

  for (const beacon of beacons) {
    const centerDistM = Math.hypot(x - beacon.x, z - beacon.z);
    const thresholdOffset = beacon.runwayLengthM * 0.5;
    const minDistM = Math.max(0, centerDistM - thresholdOffset);
    if (minDistM <= nearestDistM) {
      const candidate = evaluateBeaconApproach(beacon, x, y, z);
      const effectiveDistM = Math.min(
        centerDistM,
        candidate.distanceNm * METERS_PER_NM,
      );
      if (
        effectiveDistM <= APPROACH_MAX_RANGE_NM * METERS_PER_NM &&
        candidate.distanceNm <=
          (nearestBeacon
            ? evaluateBeaconApproach(nearestBeacon, x, y, z).distanceNm
            : Infinity)
      ) {
        nearestBeacon = beacon;
        nearestDistM = effectiveDistM;
      }
    }
  }

  return nearestBeacon ? evaluateBeaconApproach(nearestBeacon, x, y, z) : null;
}
