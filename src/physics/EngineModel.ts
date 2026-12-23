export type EngineMode = 'IDLE' | 'MIL' | 'AB';

export interface EngineTelemetryState {
  engineSpool: number;
  afterburnerLevel: number;
  fuelKg: number;
  engineMode: EngineMode;
}

export const ENGINE_FUEL_CAPACITY_KG = 1000;
const AFTERBURNER_THRESHOLD = 0.92;

function approach(current: number, target: number, rate: number, dt: number): number {
  if (target > current) return Math.min(target, current + rate * dt);
  return Math.max(target, current - rate * dt);
}

/** Simplified fictional propulsion model for FLYBY gameplay. */
export class EngineModel {
  update(
    state: EngineTelemetryState & { throttle: number },
    deltaSeconds: number,
    afterburnerRequested = false,
  ): void {
    if (deltaSeconds <= 0) return;
    const hasFuel = state.fuelKg > 0;
    const targetSpool = hasFuel ? state.throttle : 0;
    state.engineSpool = approach(
      state.engineSpool,
      targetSpool,
      targetSpool > state.engineSpool ? 0.82 : 1.25,
      deltaSeconds,
    );

    const targetAfterburner =
      hasFuel && afterburnerRequested && state.throttle >= AFTERBURNER_THRESHOLD
        ? 1
        : 0;
    state.afterburnerLevel = approach(
      state.afterburnerLevel,
      targetAfterburner,
      targetAfterburner > state.afterburnerLevel ? 1.55 : 2.2,
      deltaSeconds,
    );

    // Fuel flow is a simulation resource, intentionally tuned for play time.
    const fuelFlowKgPerSecond = 0.08 + state.engineSpool * 0.42 + state.afterburnerLevel * 0.85;
    if (hasFuel && state.engineSpool > 0.001) {
      state.fuelKg = Math.max(0, state.fuelKg - fuelFlowKgPerSecond * deltaSeconds);
    }

    if (!hasFuel || state.engineSpool < 0.035) {
      state.engineMode = 'IDLE';
    } else if (state.afterburnerLevel > 0.08) {
      state.engineMode = 'AB';
    } else {
      state.engineMode = 'MIL';
    }
  }
}