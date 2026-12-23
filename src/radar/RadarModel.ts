import * as THREE from 'three';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import type { StealthState } from '../stealth/StealthSystem';
import type { TrafficAircraftSnapshot } from '../traffic/TrafficTypes';
import {
  extractAttitude,
  METERS_PER_SECOND_TO_KNOTS,
  METERS_TO_FEET,
} from '../ui/hudModel';

export const METERS_PER_NM = 1852;
export const RADAR_RANGE_OPTIONS_NM = [2, 5, 10, 20] as const;
export type RadarRangeNm = (typeof RADAR_RANGE_OPTIONS_NM)[number];
export type RadarOrientationMode = 'HDG_UP' | 'NORTH_UP';
export type RadarSignalState = 'DETECTED' | 'WEAK' | 'UNDETECTED';

export interface RadarContact {
  readonly id: string;
  readonly callsign: string;
  readonly category: TrafficAircraftSnapshot['category'];
  readonly rangeM: number;
  readonly rangeNm: number;
  /** True world bearing from player to contact in degrees [0, 360). 0 = North (-Z), 90 = East (+X). */
  readonly bearingDeg: number;
  /** Bearing relative to player nose in degrees [0, 360). 0 = dead ahead. */
  readonly relativeBearingDeg: number;
  /** Normalized 2D radar disc coordinates in [-1, 1] (+x right, +y down on SVG screen). */
  readonly screenX: number;
  readonly screenY: number;
  readonly inScope: boolean;
  readonly altitudeFt: number;
  readonly altitudeDeltaFt: number;
  readonly speedKt: number;
  readonly headingDeg: number;
  readonly signature: number;
  readonly detected: boolean;
  readonly detectionStrength: number;
  readonly signalState: RadarSignalState;
}

export interface RadarFrame {
  readonly rangeNm: RadarRangeNm;
  readonly rangeM: number;
  readonly orientationMode: RadarOrientationMode;
  readonly playerHeadingDeg: number;
  readonly playerAltitudeFt: number;
  readonly playerStealthMode: StealthState['mode'];
  readonly contacts: readonly RadarContact[];
  readonly detectedCount: number;
  readonly totalCount: number;
}

export interface RadarComputeOptions {
  /** Optional previous contact states used for hysteresis to prevent flickering. */
  readonly previousStates?: ReadonlyMap<string, RadarSignalState>;
  /** Override ownship radar base detection range in nautical miles. */
  readonly ownshipBaseRangeNm?: number;
}

const DEFAULT_OWNSHIP_DETECT_RANGE_NM = 11.5;
const ALTITUDE_SEPARATION_FULL_FT = 6000;
const ALTITUDE_SEPARATION_MAX_FT = 22000;

const DETECT_ENTER = 0.36;
const DETECT_EXIT = 0.28;
const WEAK_ENTER = 0.14;
const WEAK_EXIT = 0.08;

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

function classifySignalState(
  strength: number,
  prev?: RadarSignalState,
): RadarSignalState {
  if (prev === 'DETECTED') {
    if (strength < WEAK_EXIT) return 'UNDETECTED';
    if (strength < DETECT_EXIT) return 'WEAK';
    return 'DETECTED';
  }
  if (prev === 'WEAK') {
    if (strength >= DETECT_ENTER) return 'DETECTED';
    if (strength < WEAK_EXIT) return 'UNDETECTED';
    return 'WEAK';
  }
  if (strength >= DETECT_ENTER) return 'DETECTED';
  if (strength >= WEAK_ENTER) return 'WEAK';
  return 'UNDETECTED';
}

/**
 * Pure simulation-driven ownship radar projection and fictional detection model.
 * Ownship radar performance is independent of player stealth mode; stealth affects
 * opposing AI sensors (evaluated separately in SensorModel.ts).
 * Uses FLYBY world convention: +X = East (right), +Y = Up, -Z = North (forward).
 */
export function computeRadarFrame(
  player: QaTelemetrySnapshot,
  traffic: readonly TrafficAircraftSnapshot[],
  stealth: StealthState,
  rangeNm: RadarRangeNm,
  orientationMode: RadarOrientationMode,
  options: RadarComputeOptions = {},
): RadarFrame {
  const playerHeadingDeg = extractAttitude(player.orientation).headingDeg;
  const playerAltitudeFt = player.altitude * METERS_TO_FEET;
  const rangeM = rangeNm * METERS_PER_NM;
  const ownshipBaseRangeNm =
    (options.ownshipBaseRangeNm ?? DEFAULT_OWNSHIP_DETECT_RANGE_NM) *
    stealth.sensorRangeMultiplier;
  const prevStates = options.previousStates;

  const contacts: RadarContact[] = [];
  let detectedCount = 0;

  for (const entity of traffic) {
    if (!entity.active) continue;

    const dx = entity.position.x - player.position.x;
    const dy = entity.position.y - player.position.y;
    const dz = entity.position.z - player.position.z;

    const rangeMContact = Math.hypot(dx, dz);
    const contactRangeNm = rangeMContact / METERS_PER_NM;
    const bearingDeg = normalizeDeg(
      THREE.MathUtils.radToDeg(Math.atan2(dx, -dz)),
    );
    const relativeBearingDeg = normalizeDeg(bearingDeg - playerHeadingDeg);

    const displayAngleDeg =
      orientationMode === 'HDG_UP' ? relativeBearingDeg : bearingDeg;
    const displayAngleRad = THREE.MathUtils.degToRad(displayAngleDeg);
    const normalizedRadius = rangeM > 0 ? contactRangeNm / rangeNm : 0;

    // SVG coords: 0 deg = straight up (0, -1), 90 deg = right (+1, 0).
    const screenX = Math.sin(displayAngleRad) * normalizedRadius;
    const screenY = -Math.cos(displayAngleRad) * normalizedRadius;
    const inScope = normalizedRadius <= 1.0;

    const altitudeDeltaFt = dy * METERS_TO_FEET;
    const absAltDeltaFt = Math.abs(altitudeDeltaFt);
    const altPenaltyT = THREE.MathUtils.clamp(
      (absAltDeltaFt - ALTITUDE_SEPARATION_FULL_FT) /
        (ALTITUDE_SEPARATION_MAX_FT - ALTITUDE_SEPARATION_FULL_FT),
      0,
      1,
    );
    const altitudeFactor = THREE.MathUtils.lerp(1.0, 0.55, altPenaltyT);

    // Fictional abstract detection strength derived from target signature,
    // ownship radar baseline, altitude separation, and range falloff.
    const sig = THREE.MathUtils.clamp(entity.signature, 0.05, 1);
    const maxDetectForTargetNm =
      ownshipBaseRangeNm * (0.35 + sig * 0.9) * altitudeFactor;
    const rawStrength =
      maxDetectForTargetNm > 0
        ? 1 - contactRangeNm / maxDetectForTargetNm
        : 0;
    const detectionStrength = THREE.MathUtils.clamp(rawStrength, 0, 1);

    const signalState = classifySignalState(
      detectionStrength,
      prevStates?.get(entity.id),
    );
    const detected = signalState !== 'UNDETECTED';
    if (detected) detectedCount += 1;

    contacts.push({
      id: entity.id,
      callsign: entity.callsign,
      category: entity.category,
      rangeM: rangeMContact,
      rangeNm: contactRangeNm,
      bearingDeg,
      relativeBearingDeg,
      screenX,
      screenY,
      inScope,
      altitudeFt: entity.altitudeM * METERS_TO_FEET,
      altitudeDeltaFt,
      speedKt: entity.speedMps * METERS_PER_SECOND_TO_KNOTS,
      headingDeg: entity.headingDeg,
      signature: sig,
      detected,
      detectionStrength,
      signalState,
    });
  }

  return Object.freeze({
    rangeNm,
    rangeM,
    orientationMode,
    playerHeadingDeg,
    playerAltitudeFt,
    playerStealthMode: stealth.mode,
    contacts,
    detectedCount,
    totalCount: contacts.length,
  });
}
