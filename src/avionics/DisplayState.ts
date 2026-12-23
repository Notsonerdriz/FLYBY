import type { OpposingSensorAssessment } from '../radar/SensorModel';
import type { TrafficProximityAlert } from '../traffic/TrafficTypes';
import type { RadarFrame } from '../radar/RadarModel';
import type { StealthState } from '../stealth/StealthSystem';
import type { FuelLevelState, MachRegime } from '../ui/hudModel';

export const MFD_PAGES = [
  'FLIGHT',
  'NAVIGATION',
  'ENGINE',
  'RADAR',
  'STATUS',
] as const;

export type MfdPage = (typeof MFD_PAGES)[number];

export interface MfdPageMeta {
  readonly id: MfdPage;
  readonly shortLabel: string;
  readonly keyHint: string;
}

export const MFD_PAGE_META: readonly MfdPageMeta[] = [
  { id: 'FLIGHT', shortLabel: 'FLT', keyHint: '1' },
  { id: 'NAVIGATION', shortLabel: 'NAV', keyHint: '2' },
  { id: 'ENGINE', shortLabel: 'ENG', keyHint: '3' },
  { id: 'RADAR', shortLabel: 'RDR', keyHint: '4' },
  { id: 'STATUS', shortLabel: 'STAT', keyHint: '5' },
];

export type WarningSeverity = 'CAUTION' | 'WARNING';

export interface AvionicsWarning {
  readonly id: string;
  readonly severity: WarningSeverity;
  readonly label: string;
}

export interface NavWaypoint {
  readonly id: string;
  readonly label: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly targetAltitudeFt: number;
}

export interface FlightDirectorCue {
  readonly targetHeadingDeg: number;
  readonly headingErrorDeg: number;
  readonly targetAltitudeFt: number;
  readonly altitudeErrorFt: number;
  readonly bankCueDeg: number;
  readonly pitchCueDeg: number;
}

export interface FlightDisplaySnapshot {
  readonly valid: boolean;
  readonly airspeedKt: number;
  readonly groundSpeedKt: number;
  readonly mach: number;
  readonly machRegime: MachRegime;
  readonly altitudeFt: number;
  readonly aglFt: number;
  readonly verticalSpeedFpm: number;
  readonly headingDeg: number;
  readonly pitchDeg: number;
  readonly rollDeg: number;
  readonly flightDirector: FlightDirectorCue | null;
}

export interface NavigationDisplaySnapshot {
  readonly playerX: number;
  readonly playerZ: number;
  readonly playerHeadingDeg: number;
  readonly route: readonly NavWaypoint[];
  readonly activeWaypointIndex: number;
  readonly activeWaypoint: NavWaypoint | null;
  readonly bearingToWaypointDeg: number | null;
  readonly relativeBearingDeg: number | null;
  readonly distanceToWaypointM: number | null;
  readonly distanceToWaypointNm: number | null;
  readonly etaSeconds: number | null;
  readonly radarFrame: RadarFrame | null;
}

/**
 * Strictly reflects values exposed by Simulation / QaTelemetrySnapshot.
 * Unsupported fields (e.g., thrust in kN, EGT, fuel flow rate) are omitted
 * rather than fabricated.
 */
export interface EngineDisplaySnapshot {
  readonly valid: boolean;
  readonly throttlePercent: number;
  readonly spoolPercent: number;
  readonly engineMode: 'IDLE' | 'MIL' | 'AB';
  readonly afterburnerActive: boolean;
  readonly afterburnerPercent: number;
  readonly afterburnerText: string;
  readonly fuelKg: number;
  readonly fuelPercent: number;
  readonly fuelState: FuelLevelState;
}

export interface AircraftStatusSnapshot {
  readonly flightPhase: 'AIRBORNE' | 'ON GROUND' | 'CRASHED';
  readonly surfaceLabel: string;
  readonly grounded: boolean;
  readonly onCarrierDeck: boolean;
  readonly waterContact: boolean;
  readonly crashed: boolean;
  readonly landingQuality: 'NONE' | 'SMOOTH' | 'FIRM' | 'HARD';
  readonly landingImpactSpeedMps: number;
  readonly stealth: StealthState;
  readonly opposingSensors: OpposingSensorAssessment;
  readonly fuelState: FuelLevelState;
}

export interface AvionicsSnapshot {
  readonly activePage: MfdPage;
  readonly flight: FlightDisplaySnapshot;
  readonly navigation: NavigationDisplaySnapshot;
  readonly engine: EngineDisplaySnapshot;
  readonly status: AircraftStatusSnapshot;
  readonly trafficAlerts: readonly TrafficProximityAlert[];
  readonly warnings: readonly AvionicsWarning[];
  readonly simulationTime: number;
}

export function sanitizeFinite(value: number | undefined | null, fallback = 0): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}
