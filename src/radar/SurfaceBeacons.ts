import { CARRIER_DECK_SURFACE_HEIGHT } from '../world/carrierLayout';
import { AIRFIELD_DEFINITIONS } from '../world/airfields/AirfieldManager';
import {
  METERS_PER_NM,
  type RadarOrientationMode,
  type RadarRangeNm,
} from './RadarModel';

export interface SurfaceBeaconDef {
  readonly id: string;
  readonly shortCode: string;
  readonly name: string;
  readonly kind: 'CARRIER' | 'AIRFIELD';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly headingDeg: number;
  readonly runwayLengthM: number;
}

export interface ProjectedSurfaceBeacon {
  readonly id: string;
  readonly shortCode: string;
  readonly name: string;
  readonly kind: 'CARRIER' | 'AIRFIELD';
  readonly rangeM: number;
  readonly rangeNm: number;
  readonly bearingDeg: number;
  readonly relativeBearingDeg: number;
  readonly screenX: number;
  readonly screenY: number;
  /** Rim-clamped normalized coordinates when out of scope. */
  readonly clampedX: number;
  readonly clampedY: number;
  readonly inScope: boolean;
  readonly runwayHeadingDeg: number;
  readonly centerlineOffsetM: number;
  readonly isTarget: boolean;
}

const SHORT_CODES: Readonly<Record<string, string>> = {
  'aurel-main': 'AUREL',
  'kestrel-strip': 'KSTRL',
  'harbor-field': 'HRBR',
};

export function getSurfaceBeaconDefs(): readonly SurfaceBeaconDef[] {
  const carrier: SurfaceBeaconDef = {
    id: 'carrier-cvx01',
    shortCode: 'CVX-01',
    name: 'CVX-01 ATLAS Carrier',
    kind: 'CARRIER',
    x: 0,
    y: CARRIER_DECK_SURFACE_HEIGHT,
    z: 0,
    headingDeg: 0,
    runwayLengthM: 900,
  };

  const airfields: SurfaceBeaconDef[] = AIRFIELD_DEFINITIONS.map((af) => ({
    id: af.id,
    shortCode: SHORT_CODES[af.id] ?? af.id.toUpperCase().slice(0, 5),
    name: af.name,
    kind: 'AIRFIELD',
    x: af.runway.centerX,
    y: af.runway.elevationY,
    z: af.runway.centerZ,
    headingDeg: af.runway.headingDeg,
    runwayLengthM: af.runway.lengthM,
  }));

  return [carrier, ...airfields];
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Pure projection of fixed friendly surface beacons (carrier + land airfields)
 * into FLYBY's radar/map coordinate convention (+X East, -Z North).
 */
export function projectSurfaceBeacons(
  playerX: number,
  playerZ: number,
  playerHeadingDeg: number,
  rangeNm: RadarRangeNm,
  orientationMode: RadarOrientationMode,
  targetBeaconId?: string | null,
): ProjectedSurfaceBeacon[] {
  const rangeM = rangeNm * METERS_PER_NM;
  const defs = getSurfaceBeaconDefs();
  const projected: ProjectedSurfaceBeacon[] = [];

  for (const beacon of defs) {
    const dx = beacon.x - playerX;
    const dz = beacon.z - playerZ;
    const rangeMToBeacon = Math.hypot(dx, dz);
    const contactRangeNm = rangeMToBeacon / METERS_PER_NM;
    const bearingDeg = normalizeDeg((Math.atan2(dx, -dz) * 180) / Math.PI);
    const relativeBearingDeg = normalizeDeg(bearingDeg - playerHeadingDeg);

    const displayAngleDeg =
      orientationMode === 'HDG_UP' ? relativeBearingDeg : bearingDeg;
    const displayAngleRad = (displayAngleDeg * Math.PI) / 180;
    const normalizedRadius = rangeM > 0 ? contactRangeNm / rangeNm : 0;

    const screenX = Math.sin(displayAngleRad) * normalizedRadius;
    const screenY = -Math.cos(displayAngleRad) * normalizedRadius;
    const inScope = normalizedRadius <= 1.0;

    const clampR = inScope ? normalizedRadius : 0.96;
    const clampedX = Math.sin(displayAngleRad) * clampR;
    const clampedY = -Math.cos(displayAngleRad) * clampR;

    // Perpendicular lateral offset from runway/deck centerline (metres).
    const rwRad = (beacon.headingDeg * Math.PI) / 180;
    const centerlineOffsetM = Math.abs(
      (playerX - beacon.x) * Math.cos(rwRad) +
        (playerZ - beacon.z) * Math.sin(rwRad),
    );

    projected.push({
      id: beacon.id,
      shortCode: beacon.shortCode,
      name: beacon.name,
      kind: beacon.kind,
      rangeM: rangeMToBeacon,
      rangeNm: contactRangeNm,
      bearingDeg,
      relativeBearingDeg,
      screenX,
      screenY,
      clampedX,
      clampedY,
      inScope,
      runwayHeadingDeg: beacon.headingDeg,
      centerlineOffsetM,
      isTarget: beacon.id === targetBeaconId,
    });
  }

  return projected;
}
