export type TimeOfDay = 'DAY' | 'SUNSET' | 'NIGHT';
export type GraphicsQuality = 'LOW' | 'MEDIUM' | 'HIGH';
export type CloudDensity = 'FULL' | 'LOW';

export interface VisualSettings {
  readonly timeOfDay: TimeOfDay;
  readonly graphicsQuality: GraphicsQuality;
  readonly cloudDensity: CloudDensity;
  readonly fogEnabled: boolean;
  readonly audioEnabled: boolean;
}

export const DEFAULT_VISUAL_SETTINGS: VisualSettings = Object.freeze({
  timeOfDay: 'DAY',
  graphicsQuality: 'HIGH',
  cloudDensity: 'FULL',
  fogEnabled: true,
  audioEnabled: true,
});

export const VISUAL_SETTINGS_STORAGE_KEY = 'flyby.visualSettings.v1';

export interface TimeOfDayPreset {
  readonly id: TimeOfDay;
  readonly label: string;
  readonly horizonColor: number;
  readonly zenithColor: number;
  readonly bottomColor: number;
  readonly fogNear: number;
  readonly fogFar: number;
  readonly sunColor: number;
  readonly sunIntensity: number;
  readonly sunPosition: readonly [number, number, number];
  readonly hemiSkyColor: number;
  readonly hemiGroundColor: number;
  readonly hemiIntensity: number;
  readonly cloudTint: number;
  readonly oceanDeepColor: number;
  readonly oceanCrestColor: number;
  readonly oceanFresnelColor: number;
  readonly oceanSpecularColor: number;
  readonly oceanSpecularStrength: number;
  readonly oceanLightDir: readonly [number, number, number];
  readonly edgeLightColor: number;
}

export const TIME_OF_DAY_PRESETS: Readonly<Record<TimeOfDay, TimeOfDayPreset>> = {
  DAY: {
    id: 'DAY',
    label: 'DAY',
    horizonColor: 0x9bc8d9,
    zenithColor: 0x183c60,
    bottomColor: 0x3b677c,
    fogNear: 1800,
    fogFar: 10500,
    sunColor: 0xffffff,
    sunIntensity: 2.0,
    sunPosition: [-300, 500, -200],
    hemiSkyColor: 0xffffff,
    hemiGroundColor: 0x667755,
    hemiIntensity: 2.0,
    cloudTint: 0xffffff,
    oceanDeepColor: 0x02131f,
    oceanCrestColor: 0x093040,
    oceanFresnelColor: 0x7ab8d1,
    oceanSpecularColor: 0xb8e0f5,
    oceanSpecularStrength: 0.82,
    oceanLightDir: [-0.42, 0.82, 0.36],
    edgeLightColor: 0x8fd8e8,
  },
  SUNSET: {
    id: 'SUNSET',
    label: 'SUNSET',
    horizonColor: 0xe89362,
    zenithColor: 0x1c2a50,
    bottomColor: 0x452d3c,
    fogNear: 1450,
    fogFar: 9200,
    sunColor: 0xffa463,
    sunIntensity: 2.25,
    sunPosition: [-620, 120, -480],
    hemiSkyColor: 0xffc69e,
    hemiGroundColor: 0x3c2f3b,
    hemiIntensity: 1.38,
    cloudTint: 0xffcab0,
    oceanDeepColor: 0x030c18,
    oceanCrestColor: 0x0d212e,
    oceanFresnelColor: 0xd98f6b,
    oceanSpecularColor: 0xffae6e,
    oceanSpecularStrength: 1.05,
    oceanLightDir: [-0.76, 0.22, -0.61],
    edgeLightColor: 0xa6f2ff,
  },
  NIGHT: {
    id: 'NIGHT',
    label: 'NIGHT',
    horizonColor: 0x0d1b30,
    zenithColor: 0x030812,
    bottomColor: 0x050b14,
    fogNear: 1600,
    fogFar: 9600,
    sunColor: 0x8ab4ff,
    sunIntensity: 0.88,
    sunPosition: [280, 420, -260],
    hemiSkyColor: 0x3a5478,
    hemiGroundColor: 0x121922,
    hemiIntensity: 0.78,
    cloudTint: 0x4f617c,
    oceanDeepColor: 0x01060d,
    oceanCrestColor: 0x040f1c,
    oceanFresnelColor: 0x3c608f,
    oceanSpecularColor: 0x94bcfa,
    oceanSpecularStrength: 0.58,
    oceanLightDir: [0.49, 0.74, -0.46],
    edgeLightColor: 0xb8fbff,
  },
};

export function cycleTimeOfDay(current: TimeOfDay): TimeOfDay {
  if (current === 'DAY') return 'SUNSET';
  if (current === 'SUNSET') return 'NIGHT';
  return 'DAY';
}

export function resolvePixelRatio(
  quality: GraphicsQuality,
  devicePixelRatio: number,
): number {
  const safeDpr = Number.isFinite(devicePixelRatio) && devicePixelRatio > 0
    ? devicePixelRatio
    : 1;
  if (quality === 'LOW') return 1;
  if (quality === 'MEDIUM') return Math.min(safeDpr, 1.5);
  return Math.min(safeDpr, 2);
}

function isTimeOfDay(v: unknown): v is TimeOfDay {
  return v === 'DAY' || v === 'SUNSET' || v === 'NIGHT';
}

function isGraphicsQuality(v: unknown): v is GraphicsQuality {
  return v === 'LOW' || v === 'MEDIUM' || v === 'HIGH';
}

function isCloudDensity(v: unknown): v is CloudDensity {
  return v === 'FULL' || v === 'LOW';
}

export function loadVisualSettings(
  storage?: Pick<Storage, 'getItem'> | null,
): VisualSettings {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return DEFAULT_VISUAL_SETTINGS;
    const raw = store.getItem(VISUAL_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_VISUAL_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<VisualSettings>;
    return Object.freeze({
      timeOfDay: isTimeOfDay(parsed.timeOfDay)
        ? parsed.timeOfDay
        : DEFAULT_VISUAL_SETTINGS.timeOfDay,
      graphicsQuality: isGraphicsQuality(parsed.graphicsQuality)
        ? parsed.graphicsQuality
        : DEFAULT_VISUAL_SETTINGS.graphicsQuality,
      cloudDensity: isCloudDensity(parsed.cloudDensity)
        ? parsed.cloudDensity
        : DEFAULT_VISUAL_SETTINGS.cloudDensity,
      fogEnabled:
        typeof parsed.fogEnabled === 'boolean'
          ? parsed.fogEnabled
          : DEFAULT_VISUAL_SETTINGS.fogEnabled,
      audioEnabled:
        typeof parsed.audioEnabled === 'boolean'
          ? parsed.audioEnabled
          : DEFAULT_VISUAL_SETTINGS.audioEnabled,
    });
  } catch {
    return DEFAULT_VISUAL_SETTINGS;
  }
}

export function saveVisualSettings(
  settings: VisualSettings,
  storage?: Pick<Storage, 'setItem'> | null,
): void {
  try {
    const store = storage ?? (typeof localStorage !== 'undefined' ? localStorage : null);
    if (!store) return;
    store.setItem(VISUAL_SETTINGS_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Ignore storage quota or private-mode access errors.
  }
}
