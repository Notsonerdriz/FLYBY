import * as THREE from 'three';
import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import type { StealthState } from '../stealth/StealthSystem';
import type { TrafficAircraftSnapshot } from '../traffic/TrafficTypes';

export type OpposingDetectionStatus = 'CLEAR' | 'CAUTION' | 'DETECTED';

export interface OpposingContactDetection {
  readonly observerId: string;
  readonly callsign: string;
  readonly rangeNm: number;
  readonly confidence: number;
  readonly status: OpposingDetectionStatus;
  readonly aspectFactor: number;
}

export interface OpposingSensorAssessment {
  readonly status: OpposingDetectionStatus;
  readonly maxConfidence: number;
  readonly confidencePercent: number;
  readonly detectingCount: number;
  readonly trackingCount: number;
  readonly nearestCallsign: string | null;
  readonly nearestRangeNm: number | null;
  readonly perObserver: readonly OpposingContactDetection[];
}

const METERS_PER_NM = 1852;
const BASE_OPPOSING_RANGE_NM = 13.5;
const SENSOR_UPDATE_INTERVAL_S = 0.25;
const DETECT_ENTER_THRESHOLD = 0.52;
const DETECT_EXIT_THRESHOLD = 0.42;
const CAUTION_ENTER_THRESHOLD = 0.24;
const CAUTION_EXIT_THRESHOLD = 0.16;

function computeAspectFactor(
  playerOrientation: QaTelemetrySnapshot['orientation'],
  toObserverX: number,
  toObserverY: number,
  toObserverZ: number,
): number {
  const len = Math.hypot(toObserverX, toObserverY, toObserverZ);
  if (len < 1e-4) return 1.0;

  const q = new THREE.Quaternion(
    playerOrientation.x,
    playerOrientation.y,
    playerOrientation.z,
    playerOrientation.w,
  ).normalize();
  const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
  const dot =
    (forward.x * toObserverX + forward.y * toObserverY + forward.z * toObserverZ) /
    len;

  // Abstract fictional aspect weighting:
  // nose-on (dot = +1) slightly reduces signature; tail-on (dot = -1) exposes exhaust.
  return THREE.MathUtils.lerp(1.22, 0.78, (dot + 1) * 0.5);
}

/**
 * Deterministic fictional opposing-sensor evaluator.
 * Models each AI aircraft independently evaluating whether it can detect the
 * player aircraft based on player signature, observer sensor capability, range,
 * and relative aspect — with hysteresis to prevent flickering transitions.
 */
export class OpposingSensorModel {
  private readonly smoothedConfidence = new Map<string, number>();
  private readonly statusMemory = new Map<string, OpposingDetectionStatus>();
  private updateTimer = SENSOR_UPDATE_INTERVAL_S; // Evaluate immediately on first update
  private lastAssessment: OpposingSensorAssessment = Object.freeze({
    status: 'CLEAR',
    maxConfidence: 0,
    confidencePercent: 0,
    detectingCount: 0,
    trackingCount: 0,
    nearestCallsign: null,
    nearestRangeNm: null,
    perObserver: [],
  });

  get assessment(): OpposingSensorAssessment {
    return this.lastAssessment;
  }

  update(
    deltaSeconds: number,
    player: QaTelemetrySnapshot,
    stealth: StealthState,
    observers: readonly TrafficAircraftSnapshot[],
  ): OpposingSensorAssessment {
    if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
      this.updateTimer += deltaSeconds;
    }

    if (this.updateTimer < SENSOR_UPDATE_INTERVAL_S) {
      return this.lastAssessment;
    }

    const elapsed = this.updateTimer;
    this.updateTimer = 0;

    const perObserver: OpposingContactDetection[] = [];
    const seen = new Set<string>();
    let maxConfidence = 0;
    let detectingCount = 0;
    let trackingCount = 0;
    let nearestCallsign: string | null = null;
    let nearestRangeNm: number | null = null;

    for (const observer of observers) {
      if (!observer.active) continue;
      seen.add(observer.id);

      const toObsX = observer.position.x - player.position.x;
      const toObsY = observer.position.y - player.position.y;
      const toObsZ = observer.position.z - player.position.z;
      const rangeM = Math.hypot(toObsX, toObsY, toObsZ);
      const rangeNm = rangeM / METERS_PER_NM;

      const aspectFactor = computeAspectFactor(
        player.orientation,
        toObsX,
        toObsY,
        toObsZ,
      );

      // Fictional effective detection envelope combines player signature,
      // observer capability, and relative aspect.
      const effectiveSignature = THREE.MathUtils.clamp(
        stealth.signature * aspectFactor,
        0.08,
        1.25,
      );
      const effectiveMaxRangeNm =
        BASE_OPPOSING_RANGE_NM *
        observer.sensorCapability *
        (0.28 + effectiveSignature * 0.95);

      const rawConfidence =
        effectiveMaxRangeNm > 0
          ? THREE.MathUtils.clamp(1 - rangeNm / effectiveMaxRangeNm, 0, 1)
          : 0;

      const prevConf = this.smoothedConfidence.get(observer.id) ?? rawConfidence;
      const alpha = Math.min(elapsed * 2.2, 1);
      const confidence = THREE.MathUtils.lerp(prevConf, rawConfidence, alpha);
      this.smoothedConfidence.set(observer.id, confidence);

      const prevStatus = this.statusMemory.get(observer.id) ?? 'CLEAR';
      let status: OpposingDetectionStatus = prevStatus;

      if (prevStatus === 'DETECTED') {
        if (confidence < CAUTION_EXIT_THRESHOLD) status = 'CLEAR';
        else if (confidence < DETECT_EXIT_THRESHOLD) status = 'CAUTION';
      } else if (prevStatus === 'CAUTION') {
        if (confidence >= DETECT_ENTER_THRESHOLD) status = 'DETECTED';
        else if (confidence < CAUTION_EXIT_THRESHOLD) status = 'CLEAR';
      } else {
        if (confidence >= DETECT_ENTER_THRESHOLD) status = 'DETECTED';
        else if (confidence >= CAUTION_ENTER_THRESHOLD) status = 'CAUTION';
      }
      this.statusMemory.set(observer.id, status);

      if (status === 'DETECTED') {
        detectingCount += 1;
        if (nearestRangeNm === null || rangeNm < nearestRangeNm) {
          nearestRangeNm = rangeNm;
          nearestCallsign = observer.callsign;
        }
      } else if (status === 'CAUTION') {
        trackingCount += 1;
        if (
          detectingCount === 0 &&
          (nearestRangeNm === null || rangeNm < nearestRangeNm)
        ) {
          nearestRangeNm = rangeNm;
          nearestCallsign = observer.callsign;
        }
      }

      if (confidence > maxConfidence) maxConfidence = confidence;

      perObserver.push({
        observerId: observer.id,
        callsign: observer.callsign,
        rangeNm,
        confidence,
        status,
        aspectFactor,
      });
    }

    for (const id of this.smoothedConfidence.keys()) {
      if (!seen.has(id)) {
        this.smoothedConfidence.delete(id);
        this.statusMemory.delete(id);
      }
    }

    const overallStatus: OpposingDetectionStatus =
      detectingCount > 0 ? 'DETECTED' : trackingCount > 0 ? 'CAUTION' : 'CLEAR';

    this.lastAssessment = Object.freeze({
      status: overallStatus,
      maxConfidence,
      confidencePercent: Math.round(maxConfidence * 100),
      detectingCount,
      trackingCount,
      nearestCallsign,
      nearestRangeNm,
      perObserver,
    });

    return this.lastAssessment;
  }

  reset(): void {
    this.smoothedConfidence.clear();
    this.statusMemory.clear();
    this.updateTimer = SENSOR_UPDATE_INTERVAL_S;
    this.lastAssessment = Object.freeze({
      status: 'CLEAR',
      maxConfidence: 0,
      confidencePercent: 0,
      detectingCount: 0,
      trackingCount: 0,
      nearestCallsign: null,
      nearestRangeNm: null,
      perObserver: [],
    });
  }
}
