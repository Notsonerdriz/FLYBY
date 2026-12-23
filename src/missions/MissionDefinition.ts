import type { AirfieldId } from '../world/airfields/AirfieldDefinition';

export type MissionState =
  | 'LOCKED'
  | 'AVAILABLE'
  | 'BRIEFING'
  | 'LOADING'
  | 'ACTIVE'
  | 'COMPLETED'
  | 'FAILED';

export type MissionDifficulty = 'BEGINNER' | 'INTERMEDIATE' | 'ADVANCED';

export type MissionObjectiveType =
  | 'TAKEOFF'
  | 'REACH_ALTITUDE'
  | 'REACH_WAYPOINT'
  | 'DETECT_TRAFFIC'
  | 'LAND_AIRFIELD'
  | 'LAND_ANY_SAFE';

export interface MissionObjectiveDef {
  readonly id: string;
  readonly type: MissionObjectiveType;
  readonly description: string;
  readonly targetAltitudeFt?: number;
  readonly targetX?: number;
  readonly targetZ?: number;
  readonly captureRadiusM?: number;
  readonly targetAirfieldId?: AirfieldId;
  readonly minDetectedContacts?: number;
  readonly weight: number;
}

export interface MissionObjectiveProgress {
  readonly def: MissionObjectiveDef;
  completed: boolean;
  progressText: string;
}

export interface MissionDefinition {
  readonly id: string;
  readonly code: string;
  readonly title: string;
  readonly difficulty: MissionDifficulty;
  readonly summary: string;
  readonly briefing: string;
  readonly startAirfieldId?: AirfieldId;
  readonly startLocation?: 'carrier' | AirfieldId;
  readonly objectives: readonly MissionObjectiveDef[];
}

export interface MissionDebriefData {
  readonly missionId: string;
  readonly missionTitle: string;
  readonly result: 'COMPLETED' | 'FAILED';
  readonly flightTimeS: number;
  readonly maxAltitudeFt: number;
  readonly maxSpeedKt: number;
  readonly maxMach: number;
  readonly fuelConsumedKg: number;
  readonly landingQuality: 'NONE' | 'SMOOTH' | 'FIRM' | 'HARD';
  readonly objectivesCompleted: number;
  readonly objectivesTotal: number;
  readonly score: number;
  readonly grade: 'S' | 'A' | 'B' | 'C' | 'F';
}
