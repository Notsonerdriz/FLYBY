import { METERS_PER_NM } from '../radar/RadarModel';
import { METERS_TO_FEET } from '../ui/hudModel';
import type {
  TrafficAircraftSnapshot,
  TrafficProximityAlert,
  TrafficReferenceFrame,
} from './TrafficTypes';

export interface TrafficAwarenessThresholds {
  readonly advisoryRangeM: number;
  readonly cautionRangeM: number;
  readonly warningRangeM: number;
  readonly verticalAlertBandM: number;
}

/**
 * Fictional simulator proximity-alert thresholds (separate from radar detection).
 */
export const DEFAULT_AWARENESS_THRESHOLDS: TrafficAwarenessThresholds = {
  advisoryRangeM: 4500,
  cautionRangeM: 2200,
  warningRangeM: 950,
  verticalAlertBandM: 650,
};

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

/**
 * Pure traffic-awareness evaluator generating cockpit proximity alerts from
 * live simulation positions — completely independent of radar detection logic.
 */
export class TrafficAwareness {
  constructor(
    private readonly thresholds: TrafficAwarenessThresholds = DEFAULT_AWARENESS_THRESHOLDS,
  ) {}

  evaluatePlayerProximity(
    player: TrafficReferenceFrame,
    traffic: readonly TrafficAircraftSnapshot[],
  ): TrafficProximityAlert[] {
    const alerts: TrafficProximityAlert[] = [];
    const playerHeadingDeg =
      typeof player.headingRad === 'number' && Number.isFinite(player.headingRad)
        ? normalizeDeg((player.headingRad * 180) / Math.PI)
        : player.velocity && Math.hypot(player.velocity.x, player.velocity.z) > 1
          ? normalizeDeg((Math.atan2(player.velocity.x, -player.velocity.z) * 180) / Math.PI)
          : 0;

    const pvx = player.velocity?.x ?? 0;
    const pvy = player.velocity?.y ?? 0;
    const pvz = player.velocity?.z ?? 0;

    for (const entity of traffic) {
      if (!entity.active) continue;

      const dx = entity.position.x - player.position.x;
      const dy = entity.position.y - player.position.y;
      const dz = entity.position.z - player.position.z;
      const horizDist = Math.hypot(dx, dz);

      if (Math.abs(dy) > this.thresholds.verticalAlertBandM) continue;
      if (horizDist > this.thresholds.advisoryRangeM) continue;

      let severity: TrafficProximityAlert['severity'] = 'ADVISORY';
      if (horizDist <= this.thresholds.warningRangeM) severity = 'WARNING';
      else if (horizDist <= this.thresholds.cautionRangeM) severity = 'CAUTION';

      const rangeM = Math.hypot(dx, dy, dz);
      const rvx = entity.velocity.x - pvx;
      const rvy = entity.velocity.y - pvy;
      const rvz = entity.velocity.z - pvz;
      const closingRateMps =
        rangeM > 1e-3 ? -(dx * rvx + dy * rvy + dz * rvz) / rangeM : 0;

      const bearingDeg = normalizeDeg((Math.atan2(dx, -dz) * 180) / Math.PI);
      const relativeBearingDeg = normalizeDeg(bearingDeg - playerHeadingDeg);

      alerts.push({
        targetId: entity.id,
        callsign: entity.callsign,
        severity,
        rangeM,
        rangeNm: rangeM / METERS_PER_NM,
        relativeBearingDeg,
        relativeAltitudeFt: dy * METERS_TO_FEET,
        closingRateMps,
      });
    }

    alerts.sort((a, b) => a.rangeM - b.rangeM);
    return alerts;
  }
}
