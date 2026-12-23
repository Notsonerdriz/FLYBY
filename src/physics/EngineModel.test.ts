import { describe, expect, it } from 'vitest';
import { EngineModel, ENGINE_FUEL_CAPACITY_KG, type EngineTelemetryState } from './EngineModel';

describe('EngineModel', () => {
  function createState(): EngineTelemetryState & { throttle: number } {
    return { throttle: 0, engineSpool: 0, afterburnerLevel: 0, fuelKg: ENGINE_FUEL_CAPACITY_KG, engineMode: 'IDLE' };
  }

  it('spools up gradually instead of following throttle instantly', () => {
    const engine = new EngineModel();
    const state = createState();
    state.throttle = 1;
    engine.update(state, 0.1);
    expect(state.engineSpool).toBeGreaterThan(0);
    expect(state.engineSpool).toBeLessThan(1);
  });

  it('enters afterburner only when requested at high throttle', () => {
    const engine = new EngineModel();
    const state = createState();
    state.throttle = 1;
    for (let i = 0; i < 120; i += 1) engine.update(state, 1 / 120, true);
    expect(state.engineMode).toBe('AB');
    expect(state.afterburnerLevel).toBeGreaterThan(0.8);
  });

  it('stays in military power when afterburner is not requested', () => {
    const engine = new EngineModel();
    const state = createState();
    state.throttle = 1;
    for (let i = 0; i < 120; i += 1) engine.update(state, 1 / 120);
    expect(state.engineMode).toBe('MIL');
    expect(state.afterburnerLevel).toBe(0);
  });

  it('consumes more fuel with afterburner than at military power', () => {
    const engine = new EngineModel();
    const military = createState();
    const afterburner = createState();
    military.throttle = 0.8;
    afterburner.throttle = 1;
    for (let i = 0; i < 600; i += 1) {
      engine.update(military, 1 / 120);
      engine.update(afterburner, 1 / 120, true);
    }
    expect(afterburner.fuelKg).toBeLessThan(military.fuelKg);
  });

  it('shuts down the simulated engine when fuel is exhausted', () => {
    const engine = new EngineModel();
    const state = createState();
    state.fuelKg = 0;
    state.throttle = 1;
    engine.update(state, 1);
    expect(state.engineSpool).toBe(0);
    expect(state.engineMode).toBe('IDLE');
  });
});