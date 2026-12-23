import * as THREE from 'three';

export type StealthMode = 'NORMAL' | 'STEALTH';
export type SignatureStatus =
  | 'STANDARD'
  | 'LOW OBSERVABLE'
  | 'MINIMAL'
  | 'AB EXPOSED';

export interface StealthState {
  readonly mode: StealthMode;
  readonly enabled: boolean;
  /** Abstract fictional normalized signature (0 = minimal, 1 = high). */
  readonly signature: number;
  readonly signaturePercent: number;
  readonly status: SignatureStatus;
  /**
   * Retained for backward API compatibility. Ownship radar range is now
   * decoupled from stealth mode and always remains 1.0.
   */
  readonly sensorRangeMultiplier: number;
}

const BASE_NORMAL_SIGNATURE = 0.85;
const BASE_STEALTH_SIGNATURE = 0.22;
const SPOOL_SIGNATURE_PENALTY = 0.1;
const AFTERBURNER_SIGNATURE_PENALTY = 0.34;
const SIGNATURE_TRANSITION_RATE = 2.8;

/**
 * Fictional, game-oriented stealth signature model for the FX-01 Wraith.
 * Affects opposing AI sensor detectability (via SensorModel), NOT the player's
 * ownship radar range or aircraft flight physics.
 */
export class StealthSystem {
  private enabled = false;
  private effectiveSignature = BASE_NORMAL_SIGNATURE;

  get isEnabled(): boolean {
    return this.enabled;
  }

  toggle(): StealthMode {
    this.enabled = !this.enabled;
    return this.enabled ? 'STEALTH' : 'NORMAL';
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  update(
    deltaSeconds: number,
    engineSpool: number,
    afterburnerLevel: number,
  ): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    const clampedSpool = THREE.MathUtils.clamp(engineSpool, 0, 1);
    const clampedAb = THREE.MathUtils.clamp(afterburnerLevel, 0, 1);

    const base = this.enabled ? BASE_STEALTH_SIGNATURE : BASE_NORMAL_SIGNATURE;
    const target = THREE.MathUtils.clamp(
      base +
        clampedSpool * SPOOL_SIGNATURE_PENALTY +
        clampedAb * AFTERBURNER_SIGNATURE_PENALTY,
      0.08,
      1,
    );

    const alpha = Math.min(SIGNATURE_TRANSITION_RATE * deltaSeconds, 1);
    this.effectiveSignature = THREE.MathUtils.lerp(
      this.effectiveSignature,
      target,
      alpha,
    );
  }

  getState(afterburnerLevel = 0): StealthState {
    const mode: StealthMode = this.enabled ? 'STEALTH' : 'NORMAL';
    const clampedAb = THREE.MathUtils.clamp(afterburnerLevel, 0, 1);

    let status: SignatureStatus = 'STANDARD';
    if (this.enabled) {
      if (clampedAb > 0.25) {
        status = 'AB EXPOSED';
      } else if (this.effectiveSignature <= 0.28) {
        status = 'MINIMAL';
      } else {
        status = 'LOW OBSERVABLE';
      }
    } else if (clampedAb > 0.25) {
      status = 'AB EXPOSED';
    }

    return Object.freeze({
      mode,
      enabled: this.enabled,
      signature: this.effectiveSignature,
      signaturePercent: Math.round(this.effectiveSignature * 100),
      status,
      // Low-emission stealth mode reduces active radar scan range (0.68x)
      // while lowering ownship signature against opposing sensors.
      sensorRangeMultiplier: this.enabled ? 0.68 : 1.0,
    });
  }

  reset(): void {
    this.enabled = false;
    this.effectiveSignature = BASE_NORMAL_SIGNATURE;
  }
}
