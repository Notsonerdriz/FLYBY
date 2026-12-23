import { describe, it, expect, vi } from 'vitest';
import {
  PhysicsEngine,
  FIXED_TIMESTEP,
} from './PhysicsEngine';

describe('PhysicsEngine', () => {
  it('should execute physics steps at a fixed timestep', () => {
    const engine = new PhysicsEngine();
    const physicsStep = vi.fn();

    engine.update(FIXED_TIMESTEP, physicsStep);

    expect(physicsStep).toHaveBeenCalledTimes(1);
    expect(physicsStep).toHaveBeenCalledWith(FIXED_TIMESTEP);
  });

  it('should execute multiple steps when enough time accumulates', () => {
    const engine = new PhysicsEngine();
    const physicsStep = vi.fn();

    engine.update(FIXED_TIMESTEP * 3, physicsStep);

    expect(physicsStep).toHaveBeenCalledTimes(3);
  });

  it('should not execute a step before enough time accumulates', () => {
    const engine = new PhysicsEngine();
    const physicsStep = vi.fn();

    engine.update(FIXED_TIMESTEP / 2, physicsStep);

    expect(physicsStep).not.toHaveBeenCalled();
  });

  it('should clamp large frame deltas', () => {
    const engine = new PhysicsEngine();
    const physicsStep = vi.fn();

    engine.update(1, physicsStep);

    expect(physicsStep).toHaveBeenCalledTimes(6);
  });

  it('should reset the accumulated time', () => {
    const engine = new PhysicsEngine();
    const physicsStep = vi.fn();

    engine.update(FIXED_TIMESTEP / 2, physicsStep);
    engine.reset();
    engine.update(FIXED_TIMESTEP / 2, physicsStep);

    expect(physicsStep).not.toHaveBeenCalled();
  });
});