import { describe, expect, it } from 'vitest';
import { ProgressionManager, type StorageLike } from './ProgressionManager';

function makeMemoryStorage(): StorageLike {
  const map = new Map<string, string>();
  return {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => {
      map.set(k, v);
    },
  };
}

describe('ProgressionManager', () => {
  it('tracks completed missions, lessons, XP, rank, and persists safely', () => {
    const storage = makeMemoryStorage();
    const pm = new ProgressionManager(storage);
    expect(pm.rank).toBe('CADET');

    pm.recordMissionCompleted('mission-01-first-flight', 1000);
    pm.recordLessonCompleted('lesson-01-intro');
    expect(pm.data.completedMissions).toContain('mission-01-first-flight');
    expect(pm.data.completedLessons).toContain('lesson-01-intro');
    expect(pm.rank).toBe('WINGMAN');

    const reloaded = new ProgressionManager(storage);
    expect(reloaded.data.xp).toBe(pm.data.xp);
  });

  it('recovers gracefully from corrupt or outdated saved data', () => {
    const storage = makeMemoryStorage();
    storage.setItem('flyby_pilot_profile_v1', '{not-valid-json');
    const pm = new ProgressionManager(storage);
    expect(pm.data.xp).toBe(0);
    expect(pm.rank).toBe('CADET');

    storage.setItem('flyby_pilot_profile_v1', JSON.stringify({ version: 99, xp: 9999 }));
    const pm2 = new ProgressionManager(storage);
    expect(pm2.data.xp).toBe(0);
  });
});
