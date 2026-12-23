import { describe, expect, it } from 'vitest';
import { StealthSystem } from './StealthSystem';

describe('StealthSystem', () => {
  it('defaults to NORMAL mode with standard signature and full sensor multiplier', () => {
    const stealth = new StealthSystem();
    const state = stealth.getState(0);
    expect(state.mode).toBe('NORMAL');
    expect(state.enabled).toBe(false);
    expect(state.status).toBe('STANDARD');
    expect(state.sensorRangeMultiplier).toBe(1);
    expect(state.signature).toBeGreaterThan(0.75);
  });

  it('smoothly lowers signature when toggling into STEALTH mode', () => {
    const stealth = new StealthSystem();
    const initialSig = stealth.getState(0).signature;

    expect(stealth.toggle()).toBe('STEALTH');
    for (let i = 0; i < 180; i += 1) {
      stealth.update(1 / 60, 0.2, 0);
    }

    const stealthState = stealth.getState(0);
    expect(stealthState.mode).toBe('STEALTH');
    expect(stealthState.enabled).toBe(true);
    expect(stealthState.signature).toBeLessThan(initialSig * 0.45);
    expect(stealthState.status).toBe('MINIMAL');
    expect(stealthState.sensorRangeMultiplier).toBeLessThan(1);
  });

  it('raises signature and flags AB EXPOSED when afterburner is active', () => {
    const stealth = new StealthSystem();
    stealth.setEnabled(true);
    for (let i = 0; i < 180; i += 1) {
      stealth.update(1 / 60, 1.0, 1.0);
    }
    const exposed = stealth.getState(1.0);
    expect(exposed.status).toBe('AB EXPOSED');
    expect(exposed.signature).toBeGreaterThan(0.5);
  });
});
