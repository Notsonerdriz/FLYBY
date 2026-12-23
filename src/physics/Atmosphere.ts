/**
 * Simplified International Standard Atmosphere (ISA) model.
 * Valid for the lower atmosphere from sea level to 20 km.
 * Altitude is geometric metres above the simulation's sea-level datum.
 */
export interface AtmosphereState {
  altitudeM: number;
  temperatureK: number;
  pressurePa: number;
  densityKgM3: number;
  speedOfSoundMps: number;
}

const SEA_LEVEL_TEMPERATURE_K = 288.15;
const SEA_LEVEL_PRESSURE_PA = 101325;
const LAPSE_RATE_K_PER_M = 0.0065;
const TROPOPAUSE_ALTITUDE_M = 11000;
const MAX_MODEL_ALTITUDE_M = 20000;
const AIR_GAS_CONSTANT = 287.05287;
const AIR_HEAT_CAPACITY_RATIO = 1.4;
const STANDARD_GRAVITY = 9.80665;

export function calculateStandardAtmosphere(
  altitudeM: number,
): AtmosphereState {
  const altitude = Number.isFinite(altitudeM)
    ? Math.min(MAX_MODEL_ALTITUDE_M, Math.max(0, altitudeM))
    : 0;

  let temperatureK: number;
  let pressurePa: number;

  if (altitude <= TROPOPAUSE_ALTITUDE_M) {
    temperatureK =
      SEA_LEVEL_TEMPERATURE_K - LAPSE_RATE_K_PER_M * altitude;

    pressurePa =
      SEA_LEVEL_PRESSURE_PA *
      Math.pow(
        temperatureK / SEA_LEVEL_TEMPERATURE_K,
        STANDARD_GRAVITY /
          (AIR_GAS_CONSTANT * LAPSE_RATE_K_PER_M),
      );
  } else {
    const tropopauseTemperatureK =
      SEA_LEVEL_TEMPERATURE_K -
      LAPSE_RATE_K_PER_M * TROPOPAUSE_ALTITUDE_M;

    const tropopausePressurePa =
      SEA_LEVEL_PRESSURE_PA *
      Math.pow(
        tropopauseTemperatureK / SEA_LEVEL_TEMPERATURE_K,
        STANDARD_GRAVITY /
          (AIR_GAS_CONSTANT * LAPSE_RATE_K_PER_M),
      );

    temperatureK = tropopauseTemperatureK;
    pressurePa =
      tropopausePressurePa *
      Math.exp(
        (-STANDARD_GRAVITY *
          (altitude - TROPOPAUSE_ALTITUDE_M)) /
          (AIR_GAS_CONSTANT * temperatureK),
      );
  }

  const densityKgM3 = pressurePa / (AIR_GAS_CONSTANT * temperatureK);
  const speedOfSoundMps = Math.sqrt(
    AIR_HEAT_CAPACITY_RATIO * AIR_GAS_CONSTANT * temperatureK,
  );

  return {
    altitudeM: altitude,
    temperatureK,
    pressurePa,
    densityKgM3,
    speedOfSoundMps,
  };
}
