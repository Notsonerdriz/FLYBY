import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import type { RadarFrame } from '../radar/RadarModel';
import { METERS_PER_NM } from '../radar/RadarModel';
import { METERS_PER_SECOND_TO_KNOTS, METERS_TO_FEET } from '../ui/hudModel';
import { detectAirfieldSurface } from '../world/airfields/AirfieldManager';
import type {
  MissionDebriefData,
  MissionDefinition,
  MissionObjectiveProgress,
  MissionState,
} from './MissionDefinition';
import { computeMissionScore } from './MissionScoring';

export const PLAYABLE_MISSIONS: readonly MissionDefinition[] = [
  {
    id: 'mission-01-first-flight',
    code: 'M-01',
    title: 'First Flight',
    difficulty: 'BEGINNER',
    summary: 'Depart AUREL Main Airbase, climb, reach ALPHA, and land safely.',
    briefing:
      'Start on Runway 36 at AUREL Main Airbase (or take off from CVX-01), climb above 1,500 ft, pass waypoint ALPHA, and execute a safe landing back at AUREL Main.',
    startAirfieldId: 'aurel-main',
    startLocation: 'aurel-main',
    objectives: [
      { id: 'm1-takeoff', type: 'TAKEOFF', description: 'Take off (AGL > 40 ft)', weight: 20 },
      {
        id: 'm1-alt',
        type: 'REACH_ALTITUDE',
        description: 'Climb to 1,500 ft',
        targetAltitudeFt: 1500,
        weight: 25,
      },
      {
        id: 'm1-wp',
        type: 'REACH_WAYPOINT',
        description: 'Reach ALPHA sector',
        targetX: 8000,
        targetZ: -6500,
        captureRadiusM: 650,
        weight: 25,
      },
      {
        id: 'm1-land',
        type: 'LAND_AIRFIELD',
        description: 'Land safely at AUREL Main',
        targetAirfieldId: 'aurel-main',
        weight: 30,
      },
    ],
  },
  {
    id: 'mission-02-cross-country',
    code: 'M-02',
    title: 'Cross Country',
    difficulty: 'INTERMEDIATE',
    summary: 'Navigate from Harbor Coastal Airfield to Kestrel Remote Airstrip.',
    briefing:
      'Depart Harbor Coastal Airfield Runway 36, cross the western maritime corridor using your Navigation Display, and touch down safely on Kestrel Remote Airstrip’s shorter 1,150 m runway.',
    startAirfieldId: 'harbor-field',
    startLocation: 'harbor-field',
    objectives: [
      { id: 'm2-takeoff', type: 'TAKEOFF', description: 'Take off cleanly', weight: 15 },
      {
        id: 'm2-wp1',
        type: 'REACH_WAYPOINT',
        description: 'Pass WEST-1 checkpoint',
        targetX: 0,
        targetZ: -9000,
        captureRadiusM: 800,
        weight: 25,
      },
      {
        id: 'm2-wp2',
        type: 'REACH_WAYPOINT',
        description: 'Approach Kestrel corridor',
        targetX: -7500,
        targetZ: -13500,
        captureRadiusM: 800,
        weight: 25,
      },
      {
        id: 'm2-land',
        type: 'LAND_AIRFIELD',
        description: 'Land at Kestrel Remote Airstrip',
        targetAirfieldId: 'kestrel-strip',
        weight: 35,
      },
    ],
  },
  {
    id: 'mission-03-airspace-awareness',
    code: 'M-03',
    title: 'Airspace Awareness',
    difficulty: 'INTERMEDIATE',
    summary: 'Track live AI traffic on radar, navigate the sector, and recover safely.',
    briefing:
      'Launch from the CVX-01 ATLAS Carrier deck into active regional airspace, acquire a real AI aircraft contact on radar, fly through the north sector waypoint, and recover safely on the carrier or any airfield.',
    startLocation: 'carrier',
    objectives: [
      { id: 'm3-takeoff', type: 'TAKEOFF', description: 'Become airborne', weight: 15 },
      {
        id: 'm3-radar',
        type: 'DETECT_TRAFFIC',
        description: 'Detect an AI contact on radar',
        minDetectedContacts: 1,
        weight: 30,
      },
      {
        id: 'm3-wp',
        type: 'REACH_WAYPOINT',
        description: 'Complete sector waypoint',
        targetX: -1200,
        targetZ: -4500,
        captureRadiusM: 800,
        weight: 25,
      },
      {
        id: 'm3-land',
        type: 'LAND_ANY_SAFE',
        description: 'Land safely on carrier or airfield',
        weight: 30,
      },
    ],
  },
];

/**
 * Pure simulation-observing MissionManager.
 * Observes live telemetry and RadarFrame — never mutates flight physics.
 */
export class MissionManager {
  private readonly missions: readonly MissionDefinition[];
  private activeMission: MissionDefinition | null = null;
  private state: MissionState = 'AVAILABLE';
  private objectives: MissionObjectiveProgress[] = [];
  private debrief: MissionDebriefData | null = null;

  private flightTimeS = 0;
  private maxAltitudeFt = 0;
  private maxSpeedKt = 0;
  private maxMach = 0;
  private startFuelKg: number | null = null;
  private lastFuelKg = 0;
  private lastLandingQuality: MissionDebriefData['landingQuality'] = 'NONE';
  private hasTakenOff = false;

  constructor(missions: readonly MissionDefinition[] = PLAYABLE_MISSIONS) {
    this.missions = missions;
  }

  getMissions(): readonly MissionDefinition[] {
    return this.missions;
  }

  getState(): MissionState {
    return this.state;
  }

  getActiveMission(): MissionDefinition | null {
    return this.activeMission;
  }

  getObjectives(): readonly MissionObjectiveProgress[] {
    return this.objectives;
  }

  getDebrief(): MissionDebriefData | null {
    return this.debrief;
  }

  selectMission(missionId: string): boolean {
    const mission = this.missions.find((m) => m.id === missionId);
    if (!mission) return false;
    this.activeMission = mission;
    this.state = 'BRIEFING';
    this.debrief = null;
    this.objectives = mission.objectives.map((def) => ({
      def,
      completed: false,
      progressText: 'PENDING',
    }));
    return true;
  }

  startMission(initialFuelKg?: number): boolean {
    if (!this.activeMission) return false;
    this.state = 'ACTIVE';
    this.debrief = null;
    this.flightTimeS = 0;
    this.maxAltitudeFt = 0;
    this.maxSpeedKt = 0;
    this.maxMach = 0;
    this.startFuelKg = typeof initialFuelKg === 'number' && Number.isFinite(initialFuelKg)
      ? initialFuelKg
      : null;
    this.lastFuelKg = this.startFuelKg ?? 0;
    this.lastLandingQuality = 'NONE';
    this.hasTakenOff = false;
    this.objectives = this.activeMission.objectives.map((def) => ({
      def,
      completed: false,
      progressText: 'PENDING',
    }));
    return true;
  }

  restartMission(initialFuelKg?: number): boolean {
    return this.startMission(initialFuelKg);
  }

  abortMission(): void {
    this.activeMission = null;
    this.state = 'AVAILABLE';
    this.objectives = [];
    this.debrief = null;
  }

  update(
    deltaSeconds: number,
    telemetry: QaTelemetrySnapshot,
    radarFrame: RadarFrame | null,
  ): MissionState {
    if (this.state !== 'ACTIVE' || !this.activeMission) return this.state;

    const dt = Number.isFinite(deltaSeconds) && deltaSeconds > 0 ? deltaSeconds : 0;
    this.flightTimeS += dt;

    const altFt = telemetry.altitude * METERS_TO_FEET;
    const aglFt = telemetry.altitudeAGL * METERS_TO_FEET;
    const speedKt = telemetry.airspeed * METERS_PER_SECOND_TO_KNOTS;

    if (this.startFuelKg === null && Number.isFinite(telemetry.fuelKg)) {
      this.startFuelKg = telemetry.fuelKg;
    }
    this.lastFuelKg = telemetry.fuelKg;
    if (altFt > this.maxAltitudeFt) this.maxAltitudeFt = altFt;
    if (speedKt > this.maxSpeedKt) this.maxSpeedKt = speedKt;
    if (telemetry.mach > this.maxMach) this.maxMach = telemetry.mach;
    if (telemetry.landingQuality !== 'NONE') {
      this.lastLandingQuality = telemetry.landingQuality;
    }
    if (!telemetry.grounded && aglFt > 40) {
      this.hasTakenOff = true;
    }

    if (telemetry.crashed) {
      this.finish('FAILED');
      return this.state;
    }

    // Sequential objective evaluation: only the first incomplete objective advances.
    const next = this.objectives.find((o) => !o.completed);
    if (next) {
      const def = next.def;
      if (def.type === 'TAKEOFF') {
        if (this.hasTakenOff) {
          next.completed = true;
          next.progressText = 'DONE';
        } else {
          next.progressText = `${Math.round(aglFt)} / 40 FT`;
        }
      } else if (def.type === 'REACH_ALTITUDE') {
        const target = def.targetAltitudeFt ?? 1500;
        if (altFt >= target) {
          next.completed = true;
          next.progressText = 'DONE';
        } else {
          next.progressText = `${Math.round(altFt)} / ${target} FT`;
        }
      } else if (def.type === 'REACH_WAYPOINT') {
        const distM = Math.hypot(
          (def.targetX ?? 0) - telemetry.position.x,
          (def.targetZ ?? 0) - telemetry.position.z,
        );
        if (distM <= (def.captureRadiusM ?? 700)) {
          next.completed = true;
          next.progressText = 'DONE';
        } else {
          next.progressText = `${(distM / METERS_PER_NM).toFixed(1)} NM`;
        }
      } else if (def.type === 'DETECT_TRAFFIC') {
        const detected = radarFrame?.detectedCount ?? 0;
        const needed = def.minDetectedContacts ?? 1;
        if (detected >= needed) {
          next.completed = true;
          next.progressText = 'DONE';
        } else {
          next.progressText = `${detected} / ${needed} DET`;
        }
      } else if (def.type === 'LAND_AIRFIELD') {
        const hit = detectAirfieldSurface(telemetry.position.x, telemetry.position.z);
        if (telemetry.grounded && !telemetry.waterContact && hit?.airfieldId === def.targetAirfieldId) {
          next.completed = true;
          next.progressText = 'DONE';
        } else {
          next.progressText = 'LAND AT TARGET';
        }
      } else if (def.type === 'LAND_ANY_SAFE') {
        if (telemetry.grounded && !telemetry.waterContact && this.hasTakenOff) {
          next.completed = true;
          next.progressText = 'DONE';
        } else {
          next.progressText = 'RECOVER SAFELY';
        }
      }
    }

    if (this.objectives.every((o) => o.completed)) {
      this.finish('COMPLETED');
    }

    return this.state;
  }

  private finish(result: 'COMPLETED' | 'FAILED'): void {
    this.state = result;
    const mission = this.activeMission!;
    const completedWeight = this.objectives
      .filter((o) => o.completed)
      .reduce((acc, o) => acc + o.def.weight, 0);
    const totalWeight = this.objectives.reduce((acc, o) => acc + o.def.weight, 0);
    const { score, grade } = computeMissionScore(
      completedWeight,
      totalWeight,
      this.lastLandingQuality,
      result === 'COMPLETED',
    );
    const fuelConsumedKg =
      this.startFuelKg !== null ? Math.max(0, this.startFuelKg - this.lastFuelKg) : 0;

    this.debrief = {
      missionId: mission.id,
      missionTitle: mission.title,
      result,
      flightTimeS: this.flightTimeS,
      maxAltitudeFt: this.maxAltitudeFt,
      maxSpeedKt: this.maxSpeedKt,
      maxMach: this.maxMach,
      fuelConsumedKg,
      landingQuality: this.lastLandingQuality,
      objectivesCompleted: this.objectives.filter((o) => o.completed).length,
      objectivesTotal: this.objectives.length,
      score,
      grade,
    };
  }
}
