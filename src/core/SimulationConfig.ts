import * as THREE from 'three';
import {
  DEFAULT_AIRCRAFT_CONFIG,
  type AircraftConfig,
} from '../aircraft/AircraftConfig';
import { CARRIER_DECK_SURFACE_HEIGHT } from '../world/carrierLayout';

export interface SimulationConfig {
  readonly initialPosition: THREE.Vector3;
  readonly aircraftConfig: AircraftConfig;
  readonly gearHeight: number;
}

export function createDefaultSimulationConfig(
  gearHeight: number,
): SimulationConfig {
  return {
    initialPosition: new THREE.Vector3(
      0,
      gearHeight + CARRIER_DECK_SURFACE_HEIGHT,
      340,
    ),
    aircraftConfig: DEFAULT_AIRCRAFT_CONFIG,
    gearHeight,
  };
}
