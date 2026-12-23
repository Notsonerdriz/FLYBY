import type {
  FlightPlan,
  FlightPlanWaypoint,
  TrafficWaypoint,
} from './TrafficTypes';

const DEFAULT_ACCEPTANCE_RADIUS_M = 340;

export function buildFlightPlanFromRoute(
  planId: string,
  aircraftId: string,
  waypoints: readonly TrafficWaypoint[],
  targetSpeedMps: number,
  initialWaypointIndex = 1,
  acceptanceRadiusM = DEFAULT_ACCEPTANCE_RADIUS_M,
): FlightPlan {
  const planWaypoints: FlightPlanWaypoint[] = waypoints.map((wp) => ({
    position: { x: wp.x, y: wp.y, z: wp.z },
    altitudeM: wp.y,
    acceptanceRadiusM,
  }));

  const clampedIdx =
    planWaypoints.length > 0
      ? Math.max(0, Math.min(planWaypoints.length - 1, initialWaypointIndex))
      : 0;

  return {
    planId,
    aircraftId,
    waypoints: planWaypoints,
    currentWaypointIndex: clampedIdx,
    targetAltitudeM: planWaypoints[clampedIdx]?.altitudeM ?? 1000,
    targetSpeedMps,
    status: planWaypoints.length > 0 ? 'ACTIVE' : 'COMPLETED',
    holdRemainingS: 0,
  };
}

/**
 * Pure manager for individual AI aircraft flight plan progression, arrival checks,
 * holding timers, and completion transitions.
 */
export class FlightPlanManager {
  getCurrentWaypoint(plan: FlightPlan): FlightPlanWaypoint | null {
    if (plan.waypoints.length === 0 || plan.status === 'COMPLETED') return null;
    return plan.waypoints[plan.currentWaypointIndex] ?? null;
  }

  /**
   * Updates plan progression based on horizontal distance to the active waypoint.
   * Returns `true` when the entire flight plan completes.
   */
  update(
    plan: FlightPlan,
    horizDistM: number,
    deltaSeconds: number,
    forceAdvance = false,
  ): boolean {
    if (plan.status === 'COMPLETED' || plan.waypoints.length === 0) return true;

    const current = plan.waypoints[plan.currentWaypointIndex];
    if (!current) {
      plan.status = 'COMPLETED';
      return true;
    }

    if (plan.status === 'HOLDING') {
      plan.holdRemainingS -= Math.max(0, deltaSeconds);
      if (plan.holdRemainingS <= 0) {
        plan.holdRemainingS = 0;
        return this.advance(plan);
      }
      return false;
    }

    const radius = Math.max(current.acceptanceRadiusM, DEFAULT_ACCEPTANCE_RADIUS_M);
    if (horizDistM <= radius || forceAdvance) {
      const holdS = current.holdDurationS ?? 0;
      if (holdS > 0 && !forceAdvance) {
        plan.status = 'HOLDING';
        plan.holdRemainingS = holdS;
        return false;
      }
      return this.advance(plan);
    }

    return false;
  }

  private advance(plan: FlightPlan): boolean {
    plan.currentWaypointIndex += 1;
    if (plan.currentWaypointIndex >= plan.waypoints.length) {
      plan.status = 'COMPLETED';
      return true;
    }
    plan.status = 'ACTIVE';
    plan.targetAltitudeM = plan.waypoints[plan.currentWaypointIndex].altitudeM;
    return false;
  }
}
