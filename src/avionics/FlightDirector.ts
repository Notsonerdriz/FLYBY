import type { FlightDirectorCue } from './DisplayState';
import { wrapRelativeBearingDeg } from './NavigationSystem';

const MAX_BANK_CUE_DEG = 25;
const MAX_PITCH_CUE_DEG = 12;
const HEADING_TO_BANK_GAIN = 0.65;
const ALTITUDE_FT_TO_PITCH_GAIN = 0.008;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

/**
 * Pure advisory Flight Director cue calculator.
 * Never overrides player controls or mutates FlightModel state.
 */
export function computeFlightDirectorCue(
  currentHeadingDeg: number,
  currentAltitudeFt: number,
  targetBearingDeg: number | null,
  targetAltitudeFt: number | null,
): FlightDirectorCue | null {
  if (
    targetBearingDeg === null ||
    targetAltitudeFt === null ||
    !Number.isFinite(currentHeadingDeg) ||
    !Number.isFinite(currentAltitudeFt) ||
    !Number.isFinite(targetBearingDeg) ||
    !Number.isFinite(targetAltitudeFt)
  ) {
    return null;
  }

  const headingErrorDeg = wrapRelativeBearingDeg(targetBearingDeg - currentHeadingDeg);
  const altitudeErrorFt = targetAltitudeFt - currentAltitudeFt;

  return {
    targetHeadingDeg: ((targetBearingDeg % 360) + 360) % 360,
    headingErrorDeg,
    targetAltitudeFt,
    altitudeErrorFt,
    bankCueDeg: clamp(headingErrorDeg * HEADING_TO_BANK_GAIN, -MAX_BANK_CUE_DEG, MAX_BANK_CUE_DEG),
    pitchCueDeg: clamp(altitudeErrorFt * ALTITUDE_FT_TO_PITCH_GAIN, -MAX_PITCH_CUE_DEG, MAX_PITCH_CUE_DEG),
  };
}
