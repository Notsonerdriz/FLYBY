import type { TrafficBehaviorState } from './TrafficTypes';

const VALID_TRANSITIONS: Readonly<Record<TrafficBehaviorState, ReadonlySet<TrafficBehaviorState>>> = {
  SPAWNING: new Set(['CLIMBING', 'CRUISE', 'NAVIGATING', 'FORMATION', 'DESPAWNING']),
  CLIMBING: new Set(['CRUISE', 'NAVIGATING', 'FORMATION', 'HOLDING', 'AVOIDING', 'DESPAWNING']),
  CRUISE: new Set(['CLIMBING', 'NAVIGATING', 'FORMATION', 'HOLDING', 'AVOIDING', 'DESPAWNING']),
  NAVIGATING: new Set(['CLIMBING', 'CRUISE', 'FORMATION', 'HOLDING', 'AVOIDING', 'DESPAWNING']),
  FORMATION: new Set(['AVOIDING', 'NAVIGATING', 'CRUISE', 'CLIMBING', 'HOLDING', 'DESPAWNING']),
  HOLDING: new Set(['NAVIGATING', 'CLIMBING', 'CRUISE', 'AVOIDING', 'DESPAWNING']),
  AVOIDING: new Set(['RETURNING_TO_ROUTE', 'FORMATION', 'DESPAWNING']),
  RETURNING_TO_ROUTE: new Set(['NAVIGATING', 'CRUISE', 'CLIMBING', 'FORMATION', 'HOLDING', 'AVOIDING', 'DESPAWNING']),
  DESPAWNING: new Set([]),
};

const DEFAULT_MIN_DWELL_S = 0.6;

/**
 * Deterministic finite state machine preventing contradictory or oscillating
 * AI aircraft behaviour transitions.
 */
export class TrafficStateMachine {
  private currentState: TrafficBehaviorState;
  private timeInState = 0;

  constructor(
    initialState: TrafficBehaviorState = 'SPAWNING',
    private readonly minDwellSeconds = DEFAULT_MIN_DWELL_S,
  ) {
    this.currentState = initialState;
  }

  get state(): TrafficBehaviorState {
    return this.currentState;
  }

  get elapsedInState(): number {
    return this.timeInState;
  }

  tick(deltaSeconds: number): void {
    if (Number.isFinite(deltaSeconds) && deltaSeconds > 0) {
      this.timeInState += deltaSeconds;
    }
  }

  canTransition(next: TrafficBehaviorState): boolean {
    if (next === this.currentState) return false;
    return VALID_TRANSITIONS[this.currentState].has(next);
  }

  transition(next: TrafficBehaviorState, force = false): boolean {
    if (!this.canTransition(next)) return false;

    const isEmergency = next === 'AVOIDING' || next === 'DESPAWNING';
    const leavingSpawn = this.currentState === 'SPAWNING';
    if (!force && !isEmergency && !leavingSpawn && this.timeInState < this.minDwellSeconds) {
      return false;
    }

    this.currentState = next;
    this.timeInState = 0;
    return true;
  }

  reset(initialState: TrafficBehaviorState = 'SPAWNING'): void {
    this.currentState = initialState;
    this.timeInState = 0;
  }
}
