export interface AircraftConfig {
  readonly massKg: number;
  readonly wingAreaM2: number;
  readonly maxThrustN: number;
  readonly gravityMps2: number;
  readonly airDensityKgM3: number;
  readonly parasiticDragCoefficient: number;
  readonly inducedDragFactor: number;
  readonly sideForceCoefficientPerRadian: number;
  readonly zeroAngleLiftCoefficient: number;
  readonly liftSlopePerRadian: number;
  readonly stallAngleDeg: number;
  readonly postStallAngleDeg: number;
  readonly postStallLiftCoefficient: number;
  readonly minLiftCoefficient: number;
  readonly maxLiftCoefficient: number;
}

export const DEFAULT_AIRCRAFT_CONFIG: AircraftConfig = Object.freeze({
  massKg: 1100,
  wingAreaM2: 16.2,
  maxThrustN: 16000,
  gravityMps2: 9.81,
  airDensityKgM3: 1.225,
  parasiticDragCoefficient: 0.045,
  inducedDragFactor: 0.055,
  sideForceCoefficientPerRadian: 1.2,
  zeroAngleLiftCoefficient: 0.25,
  liftSlopePerRadian: 5.0,
  stallAngleDeg: 15,
  postStallAngleDeg: 30,
  postStallLiftCoefficient: 0.25,
  minLiftCoefficient: -0.8,
  maxLiftCoefficient: 1.4,
});
