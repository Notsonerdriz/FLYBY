export type AirfieldId = 'aurel-main' | 'kestrel-strip' | 'harbor-field';

export interface RunwaySpec {
  readonly id: string;
  readonly designationNorth: string;
  readonly designationSouth: string;
  /** Runway center world position (elevationY is the exact ground surface datum). */
  readonly centerX: number;
  readonly centerZ: number;
  readonly elevationY: number;
  readonly lengthM: number;
  readonly widthM: number;
  readonly headingDeg: number; // 0 = aligned North-South (-Z / +Z)
}

export interface SpawnPointSpec {
  readonly id: string;
  readonly label: string;
  readonly kind: 'TAKEOFF' | 'PARKING' | 'LANDING_APPROACH';
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly headingDeg: number;
}

export interface AirfieldDefinition {
  readonly id: AirfieldId;
  readonly name: string;
  readonly category: 'MAIN_AIRBASE' | 'REMOTE_AIRSTRIP' | 'COASTAL_AIRFIELD';
  readonly description: string;
  readonly islandWidthM: number;
  readonly islandLengthM: number;
  readonly runway: RunwaySpec;
  readonly spawnPoints: readonly SpawnPointSpec[];
  readonly hasTower: boolean;
  readonly hangarCount: number;
  readonly hasApron: boolean;
}

export interface AirfieldSurfaceHit {
  readonly airfieldId: AirfieldId;
  readonly airfieldName: string;
  readonly surfaceY: number;
  readonly distanceFromCenterlineM: number;
  readonly distanceFromThresholdM: number;
  readonly inLandingZone: boolean;
}
