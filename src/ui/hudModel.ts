import * as THREE from 'three';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';

export const METERS_TO_FEET = 3.280839895;
export const METERS_PER_SECOND_TO_KNOTS = 1.943844492;
export const METERS_PER_SECOND_TO_FEET_PER_MINUTE = 196.8503937;
export const VSI_MAX_FPM = 6000;

export type MachRegime = 'subsonic' | 'transonic' | 'supersonic';
export type FuelLevelState = 'nominal' | 'low' | 'critical';
export type FlightPhase = 'AIRBORNE' | 'ON GROUND' | 'CRASHED';

export interface AttitudeAngles {
  readonly pitchDeg: number;
  readonly rollDeg: number;
  readonly headingDeg: number;
}

export interface GlassCockpitViewModel {
  readonly airspeedKt: number;
  readonly airspeedText: string;
  readonly groundSpeedKt: number;
  readonly groundSpeedText: string;
  readonly forwardSpeedKt: number;
  readonly forwardSpeedText: string;
  readonly mach: number;
  readonly machText: string;
  readonly machRegime: MachRegime;
  readonly altitudeFt: number;
  readonly altitudeText: string;
  readonly aglFt: number;
  readonly aglText: string;
  readonly verticalSpeedFpm: number;
  readonly verticalSpeedText: string;
  readonly vsiRatio: number;
  readonly attitude: AttitudeAngles;
  readonly headingText: string;
  readonly pitchText: string;
  readonly rollText: string;
  readonly throttlePercent: number;
  readonly throttleText: string;
  readonly spoolPercent: number;
  readonly spoolText: string;
  readonly engineMode: 'IDLE' | 'MIL' | 'AB';
  readonly afterburnerPercent: number;
  readonly afterburnerText: string;
  readonly afterburnerActive: boolean;
  readonly fuelKg: number;
  readonly fuelKgText: string;
  readonly fuelPercent: number;
  readonly fuelPercentText: string;
  readonly fuelState: FuelLevelState;
  readonly flightPhase: FlightPhase;
  readonly surfaceLabel: string;
  readonly waterContact: boolean;
}

export function formatInteger(value: number): string {
  return Number.isFinite(value)
    ? Math.round(value).toLocaleString('en-US')
    : '---';
}

export function formatSignedInteger(value: number): string {
  if (!Number.isFinite(value)) return '---';
  const rounded = Math.round(value);
  if (rounded > 0) return `+${rounded.toLocaleString('en-US')}`;
  return rounded.toLocaleString('en-US');
}

export function formatMach(mach: number): string {
  if (!Number.isFinite(mach)) return 'M -.--';
  return `M ${Math.max(0, mach).toFixed(2)}`;
}

export function getMachRegime(mach: number): MachRegime {
  if (mach >= 1.0) return 'supersonic';
  if (mach >= 0.8) return 'transonic';
  return 'subsonic';
}

export function getFuelLevelState(fuelPercent: number): FuelLevelState {
  if (fuelPercent <= 10) return 'critical';
  if (fuelPercent <= 25) return 'low';
  return 'nominal';
}

export function extractAttitude(
  orientation: QaTelemetrySnapshot['orientation'],
): AttitudeAngles {
  const quaternion = new THREE.Quaternion(
    orientation.x,
    orientation.y,
    orientation.z,
    orientation.w,
  ).normalize();
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(quaternion);
  const euler = new THREE.Euler().setFromQuaternion(quaternion, 'YXZ');
  const headingDeg =
    (THREE.MathUtils.radToDeg(Math.atan2(forward.x, -forward.z)) + 360) % 360;

  return {
    pitchDeg: THREE.MathUtils.radToDeg(
      Math.asin(THREE.MathUtils.clamp(forward.y, -1, 1)),
    ),
    rollDeg: THREE.MathUtils.radToDeg(euler.z),
    headingDeg,
  };
}

export function formatAfterburnerStatus(
  engineMode: QaTelemetrySnapshot['engineMode'],
  afterburnerLevel: number,
): { text: string; active: boolean; percent: number } {
  const percent = Math.round(THREE.MathUtils.clamp(afterburnerLevel, 0, 1) * 100);
  if (engineMode !== 'AB' && percent <= 0) {
    return { text: 'OFF', active: false, percent: 0 };
  }
  if (percent >= 95) {
    return { text: 'MAX AB', active: true, percent };
  }
  return { text: `STAGE ${percent}%`, active: true, percent };
}

export function formatSurfaceLabel(data: QaTelemetrySnapshot): string {
  if (data.crashed) return 'CRASHED / SINKING';
  if (data.grounded && data.landingQuality !== 'NONE') {
    return `LANDED • ${data.landingQuality}`;
  }
  if (!data.grounded) {
    return data.waterContact ? 'WATER SKIM' : 'IN FLIGHT';
  }
  if (data.waterContact) return 'WATER';
  return data.onRunway ? 'CARRIER DECK' : 'OFF DECK';
}

export function computeGlassCockpitViewModel(
  data: QaTelemetrySnapshot,
): GlassCockpitViewModel {
  const attitude = extractAttitude(data.orientation);
  const airspeedKt = data.airspeed * METERS_PER_SECOND_TO_KNOTS;
  const groundSpeedKt = data.groundSpeed * METERS_PER_SECOND_TO_KNOTS;
  const forwardSpeedKt = data.forwardGroundSpeed * METERS_PER_SECOND_TO_KNOTS;
  const altitudeFt = data.altitude * METERS_TO_FEET;
  const aglFt = Math.max(0, data.altitudeAGL * METERS_TO_FEET);
  const verticalSpeedFpm =
    data.velocity.y * METERS_PER_SECOND_TO_FEET_PER_MINUTE;
  const vsiRatio = THREE.MathUtils.clamp(
    verticalSpeedFpm / VSI_MAX_FPM,
    -1,
    1,
  );
  const throttlePercent = THREE.MathUtils.clamp(data.throttle * 100, 0, 100);
  const spoolPercent = THREE.MathUtils.clamp(data.engineSpool * 100, 0, 100);
  const fuelPercent = THREE.MathUtils.clamp(data.fuelPercent, 0, 100);
  const ab = formatAfterburnerStatus(data.engineMode, data.afterburnerLevel);
  const headingRounded = Math.round(attitude.headingDeg) % 360;

  return {
    airspeedKt,
    airspeedText: formatInteger(airspeedKt),
    groundSpeedKt,
    groundSpeedText: formatInteger(groundSpeedKt),
    forwardSpeedKt,
    forwardSpeedText: formatInteger(forwardSpeedKt),
    mach: data.mach,
    machText: formatMach(data.mach),
    machRegime: getMachRegime(data.mach),
    altitudeFt,
    altitudeText: formatInteger(altitudeFt),
    aglFt,
    aglText: formatInteger(aglFt),
    verticalSpeedFpm,
    verticalSpeedText: formatSignedInteger(verticalSpeedFpm),
    vsiRatio,
    attitude,
    headingText: String(headingRounded).padStart(3, '0'),
    pitchText: `${attitude.pitchDeg >= 0 ? '+' : ''}${attitude.pitchDeg.toFixed(1)}`,
    rollText: `${attitude.rollDeg >= 0 ? '+' : ''}${attitude.rollDeg.toFixed(1)}`,
    throttlePercent,
    throttleText: formatInteger(throttlePercent),
    spoolPercent,
    spoolText: formatInteger(spoolPercent),
    engineMode: data.engineMode,
    afterburnerPercent: ab.percent,
    afterburnerText: ab.text,
    afterburnerActive: ab.active,
    fuelKg: data.fuelKg,
    fuelKgText: formatInteger(data.fuelKg),
    fuelPercent,
    fuelPercentText: formatInteger(fuelPercent),
    fuelState: getFuelLevelState(fuelPercent),
    flightPhase: data.crashed
      ? 'CRASHED'
      : data.grounded ? 'ON GROUND' : 'AIRBORNE',
    surfaceLabel: formatSurfaceLabel(data),
    waterContact: data.waterContact,
  };
}
