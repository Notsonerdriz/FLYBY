import type { MissionDebriefData } from './MissionDefinition';

export function computeMissionScore(
  completedWeight: number,
  totalWeight: number,
  landingQuality: MissionDebriefData['landingQuality'],
  succeeded: boolean,
): { score: number; grade: MissionDebriefData['grade'] } {
  if (!succeeded) {
    return { score: 0, grade: 'F' };
  }

  const ratio = totalWeight > 0 ? Math.min(1, Math.max(0, completedWeight / totalWeight)) : 1;
  const landingBonus =
    landingQuality === 'SMOOTH'
      ? 150
      : landingQuality === 'FIRM'
        ? 90
        : landingQuality === 'HARD'
          ? 25
          : 50;

  const score = Math.round(ratio * 850 + landingBonus);
  let grade: MissionDebriefData['grade'] = 'C';
  if (score >= 950) grade = 'S';
  else if (score >= 820) grade = 'A';
  else if (score >= 680) grade = 'B';

  return { score, grade };
}
