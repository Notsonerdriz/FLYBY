import { describe, expect, it } from 'vitest';
import {
  DEFAULT_VISUAL_SETTINGS,
  TIME_OF_DAY_PRESETS,
  VISUAL_SETTINGS_STORAGE_KEY,
  cycleTimeOfDay,
  loadVisualSettings,
  resolvePixelRatio,
  saveVisualSettings,
} from './timeOfDay';

describe('timeOfDay & VisualSettings helpers', () => {
  it('cycles TimeOfDay presets cleanly in order', () => {
    expect(cycleTimeOfDay('DAY')).toBe('SUNSET');
    expect(cycleTimeOfDay('SUNSET')).toBe('NIGHT');
    expect(cycleTimeOfDay('NIGHT')).toBe('DAY');
  });

  it('resolves pixel ratio presets properly', () => {
    expect(resolvePixelRatio('LOW', 2)).toBe(1);
    expect(resolvePixelRatio('MEDIUM', 2)).toBe(1.5);
    expect(resolvePixelRatio('MEDIUM', 1.25)).toBe(1.25);
    expect(resolvePixelRatio('HIGH', 3)).toBe(2);
    expect(resolvePixelRatio('HIGH', Number.NaN)).toBe(1);
  });

  it('provides distinct DAY, SUNSET, and NIGHT atmospheric lighting presets', () => {
    expect(TIME_OF_DAY_PRESETS.DAY.horizonColor).not.toBe(
      TIME_OF_DAY_PRESETS.SUNSET.horizonColor,
    );
    expect(TIME_OF_DAY_PRESETS.SUNSET.horizonColor).not.toBe(
      TIME_OF_DAY_PRESETS.NIGHT.horizonColor,
    );
    expect(TIME_OF_DAY_PRESETS.NIGHT.sunIntensity).toBeLessThan(
      TIME_OF_DAY_PRESETS.DAY.sunIntensity,
    );
  });

  it('saves and restores VisualSettings safely with fallback defaults', () => {
    const store = new Map<string, string>();
    const mockStorage: Storage = {
      get length() {
        return store.size;
      },
      clear: () => store.clear(),
      getItem: (key) => store.get(key) ?? null,
      key: (i) => Array.from(store.keys())[i] ?? null,
      removeItem: (key) => {
        store.delete(key);
      },
      setItem: (key, val) => {
        store.set(key, val);
      },
    };

    expect(loadVisualSettings(mockStorage)).toEqual(DEFAULT_VISUAL_SETTINGS);

    const custom = {
      timeOfDay: 'NIGHT' as const,
      graphicsQuality: 'MEDIUM' as const,
      cloudDensity: 'LOW' as const,
      fogEnabled: false,
      audioEnabled: false,
    };
    saveVisualSettings(custom, mockStorage);
    expect(loadVisualSettings(mockStorage)).toEqual(custom);

    mockStorage.setItem(VISUAL_SETTINGS_STORAGE_KEY, '{corrupt json');
    expect(loadVisualSettings(mockStorage)).toEqual(DEFAULT_VISUAL_SETTINGS);
  });
});
