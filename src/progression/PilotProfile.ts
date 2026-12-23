export type PilotRank = 'CADET' | 'WINGMAN' | 'LIEUTENANT' | 'CAPTAIN' | 'ACE';

export interface PilotProfileData {
  readonly version: number;
  readonly xp: number;
  readonly completedMissions: readonly string[];
  readonly completedLessons: readonly string[];
  readonly totalFlightTimeS: number;
  readonly successfulLandings: number;
  readonly carrierLandings: number;
  readonly achievements: readonly string[];
}

export const PROFILE_SCHEMA_VERSION = 1;

export function createDefaultPilotProfile(): PilotProfileData {
  return {
    version: PROFILE_SCHEMA_VERSION,
    xp: 0,
    completedMissions: [],
    completedLessons: [],
    totalFlightTimeS: 0,
    successfulLandings: 0,
    carrierLandings: 0,
    achievements: [],
  };
}

export function computePilotRank(xp: number): PilotRank {
  if (xp >= 2000) return 'ACE';
  if (xp >= 1200) return 'CAPTAIN';
  if (xp >= 650) return 'LIEUTENANT';
  if (xp >= 250) return 'WINGMAN';
  return 'CADET';
}

export function validatePilotProfile(raw: unknown): PilotProfileData {
  if (!raw || typeof raw !== 'object') return createDefaultPilotProfile();
  const obj = raw as Record<string, unknown>;
  if (obj.version !== PROFILE_SCHEMA_VERSION) return createDefaultPilotProfile();

  const asStringArray = (val: unknown): string[] =>
    Array.isArray(val) ? val.filter((v): v is string => typeof v === 'string') : [];
  const asNonNegNum = (val: unknown): number =>
    typeof val === 'number' && Number.isFinite(val) && val >= 0 ? val : 0;

  return {
    version: PROFILE_SCHEMA_VERSION,
    xp: asNonNegNum(obj.xp),
    completedMissions: asStringArray(obj.completedMissions),
    completedLessons: asStringArray(obj.completedLessons),
    totalFlightTimeS: asNonNegNum(obj.totalFlightTimeS),
    successfulLandings: Math.floor(asNonNegNum(obj.successfulLandings)),
    carrierLandings: Math.floor(asNonNegNum(obj.carrierLandings)),
    achievements: asStringArray(obj.achievements),
  };
}
