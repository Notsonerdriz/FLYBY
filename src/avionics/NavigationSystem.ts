import { METERS_PER_NM } from '../radar/RadarModel';
import { METERS_TO_FEET } from '../ui/hudModel';
import type { NavWaypoint } from './DisplayState';

const WAYPOINT_CAPTURE_RADIUS_M = 420;

export const DEFAULT_SORTIE_ROUTE: readonly NavWaypoint[] = [
  { id: 'wp-alpha', label: 'ALPHA', x: -1200, y: 900, z: -2600, targetAltitudeFt: Math.round(900 * METERS_TO_FEET) },
  { id: 'wp-bravo', label: 'BRAVO', x: -3800, y: 1500, z: -7200, targetAltitudeFt: Math.round(1500 * METERS_TO_FEET) },
  { id: 'wp-charlie', label: 'CHARLIE', x: 2400, y: 1800, z: -9600, targetAltitudeFt: Math.round(1800 * METERS_TO_FEET) },
  { id: 'wp-delta', label: 'DELTA', x: 4600, y: 1100, z: -3200, targetAltitudeFt: Math.round(1100 * METERS_TO_FEET) },
  { id: 'wp-carrier', label: 'CVX-01', x: 0, y: 120, z: 0, targetAltitudeFt: Math.round(120 * METERS_TO_FEET) },
];

export interface WaypointSolution {
  readonly waypoint: NavWaypoint;
  readonly bearingDeg: number;
  readonly relativeBearingDeg: number;
  readonly distanceM: number;
  readonly distanceNm: number;
  readonly etaSeconds: number | null;
}

function normalizeDeg(deg: number): number {
  return ((deg % 360) + 360) % 360;
}

export function wrapRelativeBearingDeg(deg: number): number {
  const wrapped = ((deg % 360) + 540) % 360 - 180;
  return wrapped === -180 ? 180 : wrapped;
}

/**
 * Pure headless navigation math for FLYBY's coordinate frame:
 * +Y = Up, -Z = North (0 deg), +X = East (90 deg).
 */
export class NavigationSystem {
  private route: NavWaypoint[];
  private activeIndex = 0;

  constructor(route: readonly NavWaypoint[] = DEFAULT_SORTIE_ROUTE) {
    this.route = route.map((wp) => ({ ...wp }));
  }

  getRoute(): readonly NavWaypoint[] {
    return this.route;
  }

  getActiveIndex(): number {
    return this.activeIndex;
  }

  getActiveWaypoint(): NavWaypoint | null {
    if (this.route.length === 0) return null;
    return this.route[this.activeIndex] ?? null;
  }

  setRoute(route: readonly NavWaypoint[]): void {
    this.route = route.map((wp) => ({ ...wp }));
    this.activeIndex = 0;
  }

  selectWaypoint(index: number): NavWaypoint | null {
    if (this.route.length === 0) return null;
    const clamped = Math.max(0, Math.min(this.route.length - 1, Math.floor(index)));
    this.activeIndex = clamped;
    return this.route[this.activeIndex];
  }

  cycleWaypoint(): NavWaypoint | null {
    if (this.route.length === 0) return null;
    this.activeIndex = (this.activeIndex + 1) % this.route.length;
    return this.route[this.activeIndex];
  }

  compute(
    playerX: number,
    playerZ: number,
    playerHeadingDeg: number,
    groundSpeedMps: number,
    autoAdvance = true,
  ): WaypointSolution | null {
    if (this.route.length === 0) return null;
    if (
      !Number.isFinite(playerX) ||
      !Number.isFinite(playerZ) ||
      !Number.isFinite(playerHeadingDeg)
    ) {
      return null;
    }

    let wp = this.route[this.activeIndex];
    let dx = wp.x - playerX;
    let dz = wp.z - playerZ;
    let distanceM = Math.hypot(dx, dz);

    if (autoAdvance && distanceM <= WAYPOINT_CAPTURE_RADIUS_M && this.route.length > 1) {
      this.activeIndex = (this.activeIndex + 1) % this.route.length;
      wp = this.route[this.activeIndex];
      dx = wp.x - playerX;
      dz = wp.z - playerZ;
      distanceM = Math.hypot(dx, dz);
    }

    const bearingDeg = normalizeDeg((Math.atan2(dx, -dz) * 180) / Math.PI);
    const relativeBearingDeg = wrapRelativeBearingDeg(bearingDeg - playerHeadingDeg);
    const distanceNm = distanceM / METERS_PER_NM;
    const etaSeconds =
      Number.isFinite(groundSpeedMps) && groundSpeedMps >= 1.0
        ? distanceM / groundSpeedMps
        : null;

    return {
      waypoint: wp,
      bearingDeg,
      relativeBearingDeg,
      distanceM,
      distanceNm,
      etaSeconds,
    };
  }
}
