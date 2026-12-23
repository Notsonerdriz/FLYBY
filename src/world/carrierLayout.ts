/** Simplified fictional carrier and ocean dimensions for the FLYBY simulator. */
export const CARRIER_DECK_LENGTH = 900;
export const CARRIER_DECK_WIDTH = 150;
export const CARRIER_DECK_SURFACE_HEIGHT = 14.5;
export const OCEAN_SURFACE_HEIGHT = 0;
export const CARRIER_HALF_LENGTH = CARRIER_DECK_LENGTH / 2;
export const CARRIER_HALF_WIDTH = CARRIER_DECK_WIDTH / 2;

/** Matches the tapered bow outline used by the procedural flight-deck mesh. */
export function isOnCarrierDeck(x: number, z: number): boolean {
  const absZ = Math.abs(z);
  if (absZ > CARRIER_HALF_LENGTH) return false;

  const taperStart = 385;
  const taperLength = CARRIER_HALF_LENGTH - taperStart;
  const taper = Math.max(0, Math.min(1, (absZ - taperStart) / taperLength));
  const halfWidth = CARRIER_HALF_WIDTH - 15 * taper;
  return Math.abs(x) <= halfWidth;
}
