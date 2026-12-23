import type { QaTelemetrySnapshot } from '../core/qaTelemetry';
import type { RadarFrame } from '../radar/RadarModel';
import type { OpposingSensorAssessment } from '../radar/SensorModel';
import type { StealthState } from '../stealth/StealthSystem';
import type { TrafficProximityAlert } from '../traffic/TrafficTypes';
import { computeGlassCockpitViewModel } from '../ui/hudModel';
import {
  sanitizeFinite,
  type AvionicsSnapshot,
  type AvionicsWarning,
} from './DisplayState';
import { computeFlightDirectorCue } from './FlightDirector';
import { MFDController } from './MFDController';
import { NavigationSystem } from './NavigationSystem';

/**
 * Centralized Avionics v1 keybindings verified to have zero collisions with
 * W/S/A/D/Q/E, Shift/ArrowUp, X/ArrowDown, B, V, G, R, H, Tab, F1, or Esc.
 */
export const AVIONICS_KEYBINDINGS = Object.freeze({
  pageFlight: 'Digit1',
  pageNavigation: 'Digit2',
  pageEngine: 'Digit3',
  pageRadar: 'Digit4',
  pageStatus: 'Digit5',
  cyclePage: 'KeyM',
  cycleWaypoint: 'KeyN',
});

/**
 * Read-only avionics coordinator consuming authoritative Simulation telemetry,
 * RadarFrame, StealthState, and OpposingSensorAssessment.
 * Never mutates flight physics, engine state, or traffic state.
 */
export class AvionicsManager {
  readonly mfd = new MFDController('RADAR');
  readonly navigation = new NavigationSystem();

  update(
    telemetry: QaTelemetrySnapshot,
    stealth: StealthState,
    opposingSensors: OpposingSensorAssessment,
    radarFrame: RadarFrame | null,
    trafficAlerts: readonly TrafficProximityAlert[] = [],
  ): AvionicsSnapshot {
    const valid =
      Number.isFinite(telemetry.position.x) &&
      Number.isFinite(telemetry.position.y) &&
      Number.isFinite(telemetry.position.z) &&
      Number.isFinite(telemetry.airspeed);

    const vm = computeGlassCockpitViewModel(telemetry);
    const headingDeg = sanitizeFinite(vm.attitude.headingDeg, 0);
    const altitudeFt = sanitizeFinite(vm.altitudeFt, 0);
    const groundSpeedMps = sanitizeFinite(telemetry.groundSpeed, 0);

    const navSolution = this.navigation.compute(
      telemetry.position.x,
      telemetry.position.z,
      headingDeg,
      groundSpeedMps,
      !telemetry.grounded && !telemetry.crashed,
    );

    const flightDirector = computeFlightDirectorCue(
      headingDeg,
      altitudeFt,
      navSolution?.bearingDeg ?? null,
      navSolution?.waypoint.targetAltitudeFt ?? null,
    );

    const warnings: AvionicsWarning[] = [];
    if (telemetry.crashed) {
      warnings.push({ id: 'crashed', severity: 'WARNING', label: 'AIRFRAME CRASH' });
    } else if (telemetry.waterContact) {
      warnings.push({ id: 'water', severity: 'WARNING', label: 'WATER CONTACT' });
    }
    if (vm.fuelState === 'critical') {
      warnings.push({ id: 'fuel-crit', severity: 'WARNING', label: 'FUEL CRITICAL' });
    } else if (vm.fuelState === 'low') {
      warnings.push({ id: 'fuel-low', severity: 'CAUTION', label: 'FUEL LOW' });
    }
    if (opposingSensors.status === 'DETECTED') {
      warnings.push({
        id: 'sensor-detect',
        severity: 'WARNING',
        label: `SENSOR LOCK ${opposingSensors.confidencePercent}%`,
      });
    } else if (opposingSensors.status === 'CAUTION') {
      warnings.push({
        id: 'sensor-caution',
        severity: 'CAUTION',
        label: `SENSOR TRACK ${opposingSensors.confidencePercent}%`,
      });
    }
    if (trafficAlerts.length > 0) {
      const nearest = trafficAlerts[0];
      if (nearest.severity === 'WARNING') {
        warnings.push({
          id: 'traffic-warn',
          severity: 'WARNING',
          label: `TRAFFIC ${nearest.callsign} ${nearest.rangeNm.toFixed(1)}NM`,
        });
      } else if (nearest.severity === 'CAUTION') {
        warnings.push({
          id: 'traffic-caution',
          severity: 'CAUTION',
          label: `TRAFFIC ${nearest.callsign} ${nearest.rangeNm.toFixed(1)}NM`,
        });
      }
    }
    if (vm.afterburnerActive) {
      warnings.push({ id: 'ab-active', severity: 'CAUTION', label: 'AFTERBURNER ON' });
    }

    return {
      activePage: this.mfd.activePage,
      flight: {
        valid,
        airspeedKt: sanitizeFinite(vm.airspeedKt, 0),
        groundSpeedKt: sanitizeFinite(vm.groundSpeedKt, 0),
        mach: sanitizeFinite(vm.mach, 0),
        machRegime: vm.machRegime,
        altitudeFt,
        aglFt: sanitizeFinite(vm.aglFt, 0),
        verticalSpeedFpm: sanitizeFinite(vm.verticalSpeedFpm, 0),
        headingDeg,
        pitchDeg: sanitizeFinite(vm.attitude.pitchDeg, 0),
        rollDeg: sanitizeFinite(vm.attitude.rollDeg, 0),
        flightDirector,
      },
      navigation: {
        playerX: sanitizeFinite(telemetry.position.x, 0),
        playerZ: sanitizeFinite(telemetry.position.z, 0),
        playerHeadingDeg: headingDeg,
        route: this.navigation.getRoute(),
        activeWaypointIndex: this.navigation.getActiveIndex(),
        activeWaypoint: navSolution?.waypoint ?? this.navigation.getActiveWaypoint(),
        bearingToWaypointDeg: navSolution?.bearingDeg ?? null,
        relativeBearingDeg: navSolution?.relativeBearingDeg ?? null,
        distanceToWaypointM: navSolution?.distanceM ?? null,
        distanceToWaypointNm: navSolution?.distanceNm ?? null,
        etaSeconds: navSolution?.etaSeconds ?? null,
        radarFrame,
      },
      engine: {
        valid: Number.isFinite(telemetry.throttle) && Number.isFinite(telemetry.engineSpool),
        throttlePercent: sanitizeFinite(vm.throttlePercent, 0),
        spoolPercent: sanitizeFinite(vm.spoolPercent, 0),
        engineMode: vm.engineMode,
        afterburnerActive: vm.afterburnerActive,
        afterburnerPercent: sanitizeFinite(vm.afterburnerPercent, 0),
        afterburnerText: vm.afterburnerText,
        fuelKg: sanitizeFinite(vm.fuelKg, 0),
        fuelPercent: sanitizeFinite(vm.fuelPercent, 0),
        fuelState: vm.fuelState,
      },
      status: {
        flightPhase: vm.flightPhase,
        surfaceLabel: vm.surfaceLabel,
        grounded: Boolean(telemetry.grounded),
        onCarrierDeck: Boolean(telemetry.onRunway),
        waterContact: Boolean(telemetry.waterContact),
        crashed: Boolean(telemetry.crashed),
        landingQuality: telemetry.landingQuality,
        landingImpactSpeedMps: sanitizeFinite(telemetry.landingImpactSpeed, 0),
        stealth,
        opposingSensors,
        fuelState: vm.fuelState,
      },
      trafficAlerts,
      warnings,
      simulationTime: sanitizeFinite(telemetry.simulationTime, 0),
    };
  }
}
