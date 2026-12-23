import { FlightModel } from '../physics/FlightModel';
import { PhysicsEngine } from '../physics/PhysicsEngine';
import { FlightControls } from '../physics/FlightControls';
import {
  GroundHandling,
  type GroundContactResult,
} from '../physics/GroundHandling';
import type { InputController } from '../input/InputController';
import { TrafficManager } from '../traffic/TrafficManager';
import type { TrafficAircraftSnapshot, TrafficProximityAlert } from '../traffic/TrafficTypes';
import { StealthSystem, type StealthState } from '../stealth/StealthSystem';
import {
  OpposingSensorModel,
  type OpposingSensorAssessment,
} from '../radar/SensorModel';
import type { SimulationConfig } from './SimulationConfig';
import { buildQaTelemetrySnapshot } from './qaTelemetry';
import type { QaTelemetrySnapshot } from './qaTelemetry';

export class Simulation {
  private readonly flightModel: FlightModel;
  private readonly physicsEngine: PhysicsEngine;
  private readonly flightControls: FlightControls;
  private readonly groundHandling: GroundHandling;
  private readonly trafficManager: TrafficManager;
  private readonly stealthSystem: StealthSystem;
  private readonly opposingSensors: OpposingSensorModel;

  private lastGroundContact: GroundContactResult;
  private disposed = false;

  constructor(
    config: SimulationConfig,
    inputController: InputController,
  ) {
    this.flightModel = new FlightModel(
      config.initialPosition,
      config.aircraftConfig,
    );

    this.physicsEngine = new PhysicsEngine();
    this.flightControls = new FlightControls(
      this.flightModel,
      inputController,
    );
    this.groundHandling = new GroundHandling(config.gearHeight);
    this.trafficManager = new TrafficManager();
    this.stealthSystem = new StealthSystem();
    this.opposingSensors = new OpposingSensorModel();

    this.lastGroundContact = this.groundHandling.update(
      this.flightModel.state,
      0,
    );

    this.opposingSensors.update(
      0,
      this.getTelemetry(),
      this.getStealthState(),
      this.trafficManager.getSnapshots(),
    );
  }

  get state() {
    return this.flightModel.state;
  }

  update(deltaSeconds: number): void {
    if (this.disposed || deltaSeconds <= 0) return;

    this.physicsEngine.update(deltaSeconds, (fixedDeltaTime) => {
      this.flightControls.update(fixedDeltaTime);

      this.lastGroundContact = this.groundHandling.update(
        this.flightModel.state,
        fixedDeltaTime,
      );

      // Observer passed solely for distant-LOD update throttling and close-range avoidance.
      this.trafficManager.update(fixedDeltaTime, {
        position: this.flightModel.state.position,
        velocity: this.flightModel.state.velocity,
      });

      this.stealthSystem.update(
        fixedDeltaTime,
        this.flightModel.state.engineSpool,
        this.flightModel.state.afterburnerLevel,
      );

      this.opposingSensors.update(
        fixedDeltaTime,
        this.getTelemetry(),
        this.getStealthState(),
        this.trafficManager.getSnapshots(),
      );
    });
  }

  getTrafficSnapshots(): TrafficAircraftSnapshot[] {
    return this.trafficManager.getSnapshots();
  }

  getTrafficAlerts(): readonly TrafficProximityAlert[] {
    return this.trafficManager.getProximityAlerts();
  }

  getStealthState(): StealthState {
    return this.stealthSystem.getState(this.flightModel.state.afterburnerLevel);
  }

  getOpposingSensorAssessment(): OpposingSensorAssessment {
    return this.opposingSensors.assessment;
  }

  toggleStealth(): StealthState['mode'] {
    return this.stealthSystem.toggle();
  }

  setStealthEnabled(enabled: boolean): void {
    this.stealthSystem.setEnabled(enabled);
  }

  getTelemetry(): QaTelemetrySnapshot {
    return buildQaTelemetrySnapshot(
      this.flightModel.state,
      this.lastGroundContact,
      this.physicsEngine.getStepCount(),
      this.physicsEngine.getSimulationTime(),
    );
  }

  dispose(): void {
    if (this.disposed) return;

    this.disposed = true;
    this.flightControls.dispose();
  }
}
