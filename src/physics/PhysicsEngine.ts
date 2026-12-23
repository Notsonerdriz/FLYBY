export const FIXED_TIMESTEP = 1 / 120;
const MAX_FRAME_TIME = 0.05;

export class PhysicsEngine {
  private accumulator = 0;
  private stepCount = 0;

  update(
    frameDelta: number,
    physicsStep: (deltaTime: number) => void,
  ): void {
    const clampedDelta = Math.min(
      Math.max(frameDelta, 0),
      MAX_FRAME_TIME,
    );

    this.accumulator += clampedDelta;

    while (this.accumulator >= FIXED_TIMESTEP) {
      physicsStep(FIXED_TIMESTEP);
      this.accumulator -= FIXED_TIMESTEP;
      this.stepCount += 1;
    }
  }

  getStepCount(): number {
    return this.stepCount;
  }

  getSimulationTime(): number {
    return this.stepCount * FIXED_TIMESTEP;
  }

  reset(): void {
    this.accumulator = 0;
    this.stepCount = 0;
  }
}