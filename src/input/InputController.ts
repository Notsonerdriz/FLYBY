
export interface FlightInput {
  pitch: number;
  yaw: number;
  roll: number;
  throttle: number;
  afterburner: boolean;
}

const CONTROL_KEYS = new Set([
  'KeyW',
  'KeyS',
  'KeyA',
  'KeyD',
  'KeyQ',
  'KeyE',
  'ShiftLeft',
  'ShiftRight',
  'ArrowUp',
  'KeyX',
  'ArrowDown',
  'KeyB',
]);

export class InputController {
  private readonly pressedKeys = new Set<string>();
  private enabled = true;

  constructor(private readonly target: Window = window) {
    this.target.addEventListener('keydown', this.handleKeyDown);
    this.target.addEventListener('keyup', this.handleKeyUp);
    this.target.addEventListener('blur', this.handleBlur);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.pressedKeys.clear();
    }
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled || !CONTROL_KEYS.has(event.code)) return;

    event.preventDefault();
    this.pressedKeys.add(event.code);
  };

  private handleKeyUp = (event: KeyboardEvent): void => {
    this.pressedKeys.delete(event.code);
  };

  private handleBlur = (): void => {
    this.pressedKeys.clear();
  };

  getInput(): FlightInput {
    if (!this.enabled) {
      return {
        pitch: 0,
        yaw: 0,
        roll: 0,
        throttle: 0,
        afterburner: false,
      };
    }

    const pressed = (key: string): boolean =>
      this.pressedKeys.has(key);

    return {
      pitch:
        Number(pressed('KeyW')) -
        Number(pressed('KeyS')),

      yaw:
        Number(pressed('KeyE')) -
        Number(pressed('KeyQ')),

      roll:
        Number(pressed('KeyD')) -
        Number(pressed('KeyA')),

      throttle:
        Number(
          pressed('ShiftLeft') ||
            pressed('ShiftRight') ||
            pressed('ArrowUp'),
        ) -
        Number(pressed('KeyX') || pressed('ArrowDown')),
      afterburner: pressed('KeyB'),
    };
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.handleKeyDown);
    this.target.removeEventListener('keyup', this.handleKeyUp);
    this.target.removeEventListener('blur', this.handleBlur);

    this.pressedKeys.clear();
  }
}
