import {
  computePilotRank,
  createDefaultPilotProfile,
  validatePilotProfile,
  type PilotProfileData,
  type PilotRank,
} from './PilotProfile';

const STORAGE_KEY = 'flyby_pilot_profile_v1';

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function getDefaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

/**
 * Versioned, fault-tolerant pilot progression manager.
 * Safely recovers from missing, invalid, or corrupted storage data.
 */
export class ProgressionManager {
  private profile: PilotProfileData;
  private readonly storage: StorageLike | null;

  constructor(storage: StorageLike | null = getDefaultStorage()) {
    this.storage = storage;
    this.profile = this.load();
  }

  get data(): PilotProfileData {
    return this.profile;
  }

  get rank(): PilotRank {
    return computePilotRank(this.profile.xp);
  }

  recordMissionCompleted(missionId: string, score: number): void {
    const completed = new Set(this.profile.completedMissions);
    const firstTime = !completed.has(missionId);
    completed.add(missionId);

    const achievements = new Set(this.profile.achievements);
    if (completed.size >= 1) achievements.add('FIRST_SORTIE');
    if (completed.size >= 3) achievements.add('REGIONAL_AVIATOR');

    const xpGain = firstTime ? Math.max(100, Math.round(score * 0.4)) : 40;
    this.profile = {
      ...this.profile,
      xp: this.profile.xp + xpGain,
      completedMissions: [...completed],
      achievements: [...achievements],
    };
    this.save();
  }

  recordLessonCompleted(lessonId: string): void {
    const completed = new Set(this.profile.completedLessons);
    const firstTime = !completed.has(lessonId);
    completed.add(lessonId);

    const achievements = new Set(this.profile.achievements);
    if (completed.size >= 5) achievements.add('FLIGHT_STUDENT');
    if (completed.size >= 14) achievements.add('CERTIFIED_PILOT');

    this.profile = {
      ...this.profile,
      xp: this.profile.xp + (firstTime ? 60 : 0),
      completedLessons: [...completed],
      achievements: [...achievements],
    };
    this.save();
  }

  recordLanding(onCarrier: boolean): void {
    this.profile = {
      ...this.profile,
      successfulLandings: this.profile.successfulLandings + 1,
      carrierLandings: this.profile.carrierLandings + (onCarrier ? 1 : 0),
      achievements:
        onCarrier && !this.profile.achievements.includes('CARRIER_QUAL')
          ? [...this.profile.achievements, 'CARRIER_QUAL']
          : this.profile.achievements,
    };
    this.save();
  }

  addFlightTime(deltaSeconds: number): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds <= 0) return;
    this.profile = {
      ...this.profile,
      totalFlightTimeS: this.profile.totalFlightTimeS + deltaSeconds,
    };
  }

  save(): void {
    if (!this.storage) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.profile));
    } catch {
      // Ignore quota/privacy storage errors cleanly.
    }
  }

  private load(): PilotProfileData {
    if (!this.storage) return createDefaultPilotProfile();
    try {
      const raw = this.storage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultPilotProfile();
      return validatePilotProfile(JSON.parse(raw));
    } catch {
      return createDefaultPilotProfile();
    }
  }
}
