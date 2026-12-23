import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import {
  buildFlightPlanFromRoute,
  FlightPlanManager,
} from './FlightPlanManager';
import { FormationController } from './FormationController';
import { TrafficAwareness } from './TrafficAwareness';
import { TrafficManager } from './TrafficManager';
import { TrafficStateMachine } from './TrafficStateMachine';
import type { TrafficAircraftConfig } from './TrafficTypes';

describe('AI Traffic v2 submodules', () => {
  it('progresses flight plan waypoints, supports holding timers, and completes cleanly', () => {
    const manager = new FlightPlanManager();
    const plan = buildFlightPlanFromRoute(
      'p1',
      'a1',
      [
        { x: 0, y: 1000, z: 0 },
        { x: 0, y: 1200, z: -1000 },
      ],
      140,
      0,
      350,
    );
    plan.waypoints[0] = { ...plan.waypoints[0], holdDurationS: 2.0 };

    // Arrive at waypoint 0 -> enters HOLDING
    expect(manager.update(plan, 200, 0.5)).toBe(false);
    expect(plan.status).toBe('HOLDING');
    expect(plan.holdRemainingS).toBeCloseTo(2.0, 5);

    // Tick holding timer down
    expect(manager.update(plan, 200, 1.0)).toBe(false);
    expect(plan.status).toBe('HOLDING');
    expect(manager.update(plan, 200, 1.2)).toBe(false);
    expect(plan.status).toBe('ACTIVE');
    expect(plan.currentWaypointIndex).toBe(1);

    // Complete final waypoint
    expect(manager.update(plan, 100, 0.5)).toBe(true);
    expect(plan.status).toBe('COMPLETED');
  });

  it('computes local-frame formation offsets accurately across leader heading changes', () => {
    const formations = new FormationController();
    const leaderPos = new THREE.Vector3(0, 1000, 0);
    const out = new THREE.Vector3();

    // PAIR wingman at North heading (0 rad): right (+95 X), aft (+110 Z)
    formations.getWorldSlotPosition(leaderPos, 0, 'PAIR', 1, out);
    expect(out.x).toBeCloseTo(95, 4);
    expect(out.z).toBeCloseTo(110, 4);

    // PAIR wingman at East heading (+PI/2 rad): right = South (+95 Z), aft = West (-110 X)
    formations.getWorldSlotPosition(leaderPos, Math.PI / 2, 'PAIR', 1, out);
    expect(out.x).toBeCloseTo(-110, 4);
    expect(out.z).toBeCloseTo(95, 4);

    // FINGER4 and ECHELON_RIGHT and TRAIL return distinct slots
    expect(formations.getLocalOffset('FINGER4', 3).x).toBeGreaterThan(0);
    expect(formations.getLocalOffset('ECHELON_RIGHT', 2).x).toBe(220);
    expect(formations.getLocalOffset('TRAIL', 2).z).toBe(360);
  });

  it('enforces valid state machine transitions and prevents rapid oscillation', () => {
    const sm = new TrafficStateMachine('SPAWNING', 0.5);
    expect(sm.transition('NAVIGATING')).toBe(true);
    expect(sm.state).toBe('NAVIGATING');

    // Blocked by dwell time
    expect(sm.transition('CRUISE')).toBe(false);
    // Allowed after dwell time
    sm.tick(0.6);
    expect(sm.transition('CRUISE')).toBe(true);
    expect(sm.state).toBe('CRUISE');

    // Emergency transition bypasses dwell
    expect(sm.transition('AVOIDING')).toBe(true);
    expect(sm.state).toBe('AVOIDING');
    // Invalid jump straight back to CRUISE must go through RETURNING_TO_ROUTE
    expect(sm.transition('CRUISE', true)).toBe(false);
    sm.tick(0.6);
    expect(sm.transition('RETURNING_TO_ROUTE')).toBe(true);
    sm.tick(0.6);
    expect(sm.transition('CRUISE')).toBe(true);
  });

  it('generates and clears player proximity alerts independently of radar detection', () => {
    const awareness = new TrafficAwareness();
    const player = {
      position: { x: 0, y: 1000, z: 0 },
      velocity: { x: 0, y: 0, z: -150 },
    };
    const baseCfg = {
      id: 'prox-1',
      callsign: 'PRX-1',
      aircraftType: 'F-24A Sentinel',
      category: 'patrol' as const,
      behavior: 'patrol' as const,
      state: 'NAVIGATING' as const,
      velocity: { x: 0, y: 0, z: -120 },
      orientation: { x: 0, y: 0, z: 0, w: 1 },
      headingDeg: 0,
      altitudeM: 1000,
      speedMps: 120,
      bankDeg: 0,
      signature: 0.7,
      sensorCapability: 1.0,
      accentColor: 0x6de8a4,
      routeId: 'r1',
      flightPlanId: 'fp1',
      routeMode: 'circuit' as const,
      activeWaypointIndex: 0,
      routesCompleted: 0,
      formationId: null,
      formationRole: 'SOLO' as const,
      active: true,
    };

    const near = awareness.evaluatePlayerProximity(player, [
      { ...baseCfg, position: { x: 0, y: 1050, z: -600 } },
    ]);
    expect(near.length).toBe(1);
    expect(near[0].severity).toBe('WARNING');
    expect(near[0].relativeBearingDeg).toBeCloseTo(0, 3);

    const far = awareness.evaluatePlayerProximity(player, [
      { ...baseCfg, position: { x: 0, y: 1050, z: -9000 } },
    ]);
    expect(far.length).toBe(0);
  });

  it('enforces unique aircraft identities and keeps default formations aligned', () => {
    const manager = new TrafficManager();
    const snapshots = manager.getSnapshots();
    const ids = new Set(snapshots.map((s) => s.id));
    const callsigns = new Set(snapshots.map((s) => s.callsign));

    expect(snapshots.length).toBe(10);
    expect(ids.size).toBe(10);
    expect(callsigns.size).toBe(10);

    // Reject duplicate ID / callsign cleanly
    const dupCfg: TrafficAircraftConfig = {
      id: snapshots[0].id,
      callsign: 'DUP-99',
      category: 'civilian',
      cruiseSpeedMps: 120,
      maxTurnRateRadPerSec: 0.15,
      maxClimbRateMps: 15,
      signature: 0.8,
      accentColor: 0x7be3ff,
      route: {
        id: 'dup',
        mode: 'transit',
        waypoints: [
          { x: 0, y: 1000, z: 0 },
          { x: 0, y: 1000, z: -2000 },
        ],
      },
    };
    expect(manager.addAircraft(dupCfg)).toBe(false);

    // Wingmen stay in FORMATION state and close to leader during flight
    for (let i = 0; i < 180; i += 1) {
      manager.update(1 / 60);
    }
    const after = manager.getSnapshots();
    const lead = after.find((s) => s.callsign === 'ATLAS-1')!;
    const wing = after.find((s) => s.callsign === 'ATLAS-2')!;
    expect(wing.state).toBe('FORMATION');
    const spacing = Math.hypot(
      wing.position.x - lead.position.x,
      wing.position.z - lead.position.z,
    );
    expect(spacing).toBeGreaterThan(80);
    expect(spacing).toBeLessThan(350);
  });
});
