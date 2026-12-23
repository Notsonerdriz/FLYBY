
import { FlightModel } from './FlightModel';

type FlightInput = Parameters<FlightModel['update']>[1];

interface InputControllerLike {
  getInput(): FlightInput;
  dispose(): void;
}

export class FlightControls {
  constructor(
    private readonly flightModel: FlightModel,
    private readonly inputController: InputControllerLike,
  ) {}

  update(deltaTime: number): void {
    const input = this.inputController.getInput();

    this.flightModel.update(deltaTime, input);
  }

  dispose(): void {
    this.inputController.dispose();
  }
}
