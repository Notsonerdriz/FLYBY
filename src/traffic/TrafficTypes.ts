export type TrafficRouteMode = 'circuit' | 'transit';
export type TrafficBehavior = 'cruise' | 'regional' | 'patrol';

export type TrafficBehaviorState =
  | 'SPAWNING'
  | 'CLIMBING'
  | 'CRUISE'
  | 'NAVIGATING'
  | 'FORMATION'
  | 'HOLDING'
  | 'AVOIDING'
  | 'RETURNING_TO_ROUTE'
  | 'DESPAWNING';

export type FormationType =
  | 'PAIR'
  | 'VIC3'
  | 'FINGER4'
  | 'ECHELON_RIGHT'
  | 'TRAIL';

export type FormationRole = 'LEADER' | 'WINGMAN' | 'SOLO';

export type TrafficAlertSeverity = 'NONE' | 'ADVISORY' | 'CAUTION' | 'WARNING';

export interface TrafficWaypoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface FlightPlanWaypoint {
  readonly position: TrafficWaypoint;
  readonly altitudeM: number;
  readonly acceptanceRadiusM: number;
  readonly holdDurationS?: number;
}

export interface FlightPlan {
  readonly planId: string;
  readonly aircraftId: string;
  waypoints: FlightPlanWaypoint[];
  currentWaypointIndex: number;
  targetAltitudeM: number;
  targetSpeedMps: number;
  status: 'ACTIVE' | 'HOLDING' | 'COMPLETED';
  holdRemainingS: number;
}

export interface TrafficRoute {
  readonly id: string;
  readonly mode: TrafficRouteMode;
  readonly waypoints: readonly TrafficWaypoint[];
}

export interface RegionalAirspaceConfig {
  /** World-space X/Z half-extent of the independent regional airspace (metres). */
  readonly halfExtentM: number;
  readonly centerX?: number;
  readonly centerZ?: number;
  readonly distantLodThresholdM?: number;
  readonly distantUpdateIntervalS?: number;
}

export interface TrafficReferenceFrame {
  readonly position: TrafficVector3;
  readonly velocity?: TrafficVector3;
  readonly headingRad?: number;
}

export interface TrafficAircraftConfig {
  readonly id: string;
  readonly callsign: string;
  readonly aircraftType?: string;
  readonly category: 'civilian' | 'research' | 'patrol';
  readonly behavior?: TrafficBehavior;
  readonly cruiseSpeedMps: number;
  readonly maxTurnRateRadPerSec: number;
  readonly maxClimbRateMps: number;
  /** Fictional abstract detection signature (0..1). */
  readonly signature: number;
  /** Fictional abstract opposing-sensor capability (0..1.2). */
  readonly sensorCapability?: number;
  readonly accentColor: number;
  readonly route: TrafficRoute;
  readonly initialWaypointIndex?: number;
  readonly minAltitudeM?: number;
  readonly maxAltitudeM?: number;
  readonly formationId?: string;
  readonly formationType?: FormationType;
  readonly formationRole?: FormationRole;
  readonly formationLeaderId?: string;
  readonly formationSlotIndex?: number;
}

export interface TrafficVector3 {
  readonly x: number;
  readonly y: number;
  readonly z: number;
}

export interface TrafficQuaternion {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly w: number;
}

export interface TrafficProximityAlert {
  readonly targetId: string;
  readonly callsign: string;
  readonly severity: Exclude<TrafficAlertSeverity, 'NONE'>;
  readonly rangeM: number;
  readonly rangeNm: number;
  readonly relativeBearingDeg: number;
  readonly relativeAltitudeFt: number;
  readonly closingRateMps: number;
}

export interface TrafficAircraftSnapshot {
  readonly id: string;
  readonly callsign: string;
  readonly aircraftType: string;
  readonly category: TrafficAircraftConfig['category'];
  readonly behavior: TrafficBehavior;
  readonly state: TrafficBehaviorState;
  readonly position: TrafficVector3;
  readonly velocity: TrafficVector3;
  readonly orientation: TrafficQuaternion;
  readonly headingDeg: number;
  readonly altitudeM: number;
  readonly speedMps: number;
  readonly bankDeg: number;
  readonly signature: number;
  readonly sensorCapability: number;
  readonly accentColor: number;
  readonly routeId: string;
  readonly flightPlanId: string;
  readonly routeMode: TrafficRouteMode;
  readonly activeWaypointIndex: number;
  readonly routesCompleted: number;
  readonly formationId: string | null;
  readonly formationRole: FormationRole;
  readonly active: boolean;
}
