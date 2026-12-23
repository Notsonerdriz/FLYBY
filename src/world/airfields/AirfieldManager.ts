import type {
  AirfieldDefinition,
  AirfieldId,
  AirfieldSurfaceHit,
  SpawnPointSpec,
} from './AirfieldDefinition';

/**
 * Land-based airfields placed safely clear of the CVX-01 carrier (origin 0,0)
 * and elevated above dynamic ocean wave crests (+/- 0.73 m).
 */
export const AIRFIELD_DEFINITIONS: readonly AirfieldDefinition[] = [
  {
    id: 'aurel-main',
    name: 'AUREL Main Airbase',
    category: 'MAIN_AIRBASE',
    description: 'Primary land-based facility with 2,200 m runway, apron, hangars, and control tower.',
    islandWidthM: 680,
    islandLengthM: 2800,
    runway: {
      id: 'rw-aurel-36-18',
      designationNorth: '18',
      designationSouth: '36',
      centerX: 8000,
      centerZ: -4000,
      elevationY: 4.0,
      lengthM: 2200,
      widthM: 52,
      headingDeg: 0,
    },
    spawnPoints: [
      {
        id: 'aurel-takeoff-36',
        label: 'Runway 36 Takeoff',
        kind: 'TAKEOFF',
        x: 8000,
        y: 4.0,
        z: -4000 + 960,
        headingDeg: 0,
      },
      {
        id: 'aurel-parking-apron',
        label: 'North Apron Stand 1',
        kind: 'PARKING',
        x: 8115,
        y: 4.0,
        z: -4000 + 180,
        headingDeg: 270,
      },
    ],
    hasTower: true,
    hangarCount: 4,
    hasApron: true,
  },
  {
    id: 'kestrel-strip',
    name: 'Kestrel Remote Airstrip',
    category: 'REMOTE_AIRSTRIP',
    description: 'Short 1,150 m remote island strip with minimal ground infrastructure.',
    islandWidthM: 380,
    islandLengthM: 1550,
    runway: {
      id: 'rw-kestrel-36-18',
      designationNorth: '18',
      designationSouth: '36',
      centerX: -9500,
      centerZ: -14500,
      elevationY: 6.0,
      lengthM: 1150,
      widthM: 36,
      headingDeg: 0,
    },
    spawnPoints: [
      {
        id: 'kestrel-takeoff-36',
        label: 'Strip 36 Takeoff',
        kind: 'TAKEOFF',
        x: -9500,
        y: 6.0,
        z: -14500 + 480,
        headingDeg: 0,
      },
    ],
    hasTower: false,
    hangarCount: 1,
    hasApron: false,
  },
  {
    id: 'harbor-field',
    name: 'Harbor Coastal Airfield',
    category: 'COASTAL_AIRFIELD',
    description: 'Oceanfront coastal airfield with 1,700 m runway and twin service hangars.',
    islandWidthM: 520,
    islandLengthM: 2200,
    runway: {
      id: 'rw-harbor-36-18',
      designationNorth: '18',
      designationSouth: '36',
      centerX: 15500,
      centerZ: -18500,
      elevationY: 3.5,
      lengthM: 1700,
      widthM: 44,
      headingDeg: 0,
    },
    spawnPoints: [
      {
        id: 'harbor-takeoff-36',
        label: 'Runway 36 Takeoff',
        kind: 'TAKEOFF',
        x: 15500,
        y: 3.5,
        z: -18500 + 740,
        headingDeg: 0,
      },
    ],
    hasTower: true,
    hangarCount: 2,
    hasApron: true,
  },
];

export function getAirfieldById(id: AirfieldId): AirfieldDefinition | undefined {
  return AIRFIELD_DEFINITIONS.find((af) => af.id === id);
}

export function getAirfieldTakeoffSpawn(id: AirfieldId): SpawnPointSpec | undefined {
  const af = getAirfieldById(id);
  return af?.spawnPoints.find((sp) => sp.kind === 'TAKEOFF');
}

/**
 * Pure ground-surface lookup for all land-based airfields.
 * Returns null if (x, z) is outside every airfield runway/island pad.
 */
export function detectAirfieldSurface(x: number, z: number): AirfieldSurfaceHit | null {
  for (const af of AIRFIELD_DEFINITIONS) {
    const rw = af.runway;
    const dx = x - rw.centerX;
    const dz = z - rw.centerZ;
    const halfW = rw.widthM * 0.5;
    const halfL = rw.lengthM * 0.5;

    if (Math.abs(dx) <= halfW && Math.abs(dz) <= halfL) {
      const distFromEnd = Math.min(halfL - Math.abs(dz), halfL);
      return {
        airfieldId: af.id,
        airfieldName: af.name,
        surfaceY: rw.elevationY,
        distanceFromCenterlineM: Math.abs(dx),
        distanceFromThresholdM: Math.max(0, halfL - Math.abs(dz)),
        inLandingZone: distFromEnd >= 60 && distFromEnd <= halfL,
      };
    }

    // Allow rolling/taxiing onto the flat island apron pad around the runway.
    if (
      Math.abs(dx) <= af.islandWidthM * 0.5 &&
      Math.abs(dz) <= af.islandLengthM * 0.5
    ) {
      return {
        airfieldId: af.id,
        airfieldName: af.name,
        surfaceY: rw.elevationY,
        distanceFromCenterlineM: Math.abs(dx),
        distanceFromThresholdM: Math.max(0, halfL - Math.abs(dz)),
        inLandingZone: false,
      };
    }
  }

  return null;
}
