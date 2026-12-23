
import { describe, it, expect, afterEach } from 'vitest';
import { InputController } from './InputController';

describe('InputController', () => {
  let controller: InputController;
  let target: EventTarget;

  function setup() {
    target = new EventTarget();
    controller = new InputController(target as Window);
  }

  function press(key: string) {
    const event = new Event('keydown');
    Object.defineProperty(event, 'code', { value: key });
    target.dispatchEvent(event);
  }

  function release(key: string) {
    const event = new Event('keyup');
    Object.defineProperty(event, 'code', { value: key });
    target.dispatchEvent(event);
  }

  afterEach(() => {
    controller?.dispose();
  });

  it('should return zero input initially', () => {
    setup();

    expect(controller.getInput()).toEqual({
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: 0,
      afterburner: false,
    });
  });

  it('should detect pitch input', () => {
    setup();

    press('KeyW');
    expect(controller.getInput().pitch).toBe(1);

    release('KeyW');
    press('KeyS');
    expect(controller.getInput().pitch).toBe(-1);
  });

  it('should detect roll and yaw input', () => {
    setup();

    press('KeyD');
    press('KeyE');

    expect(controller.getInput().roll).toBe(1);
    expect(controller.getInput().yaw).toBe(1);

    release('KeyE');
    press('KeyQ');
    expect(controller.getInput().yaw).toBe(-1);
  });

  it('should detect throttle input without using Control keys', () => {
    setup();

    press('ShiftLeft');
    expect(controller.getInput().throttle).toBe(1);

    release('ShiftLeft');
    press('ArrowUp');
    expect(controller.getInput().throttle).toBe(1);

    release('ArrowUp');
    press('KeyX');
    expect(controller.getInput().throttle).toBe(-1);

    release('KeyX');
    press('ArrowDown');
    expect(controller.getInput().throttle).toBe(-1);

    release('ArrowDown');
    press('ControlLeft');
    press('ControlRight');
    expect(controller.getInput().throttle).toBe(0);
    press('KeyB');
    expect(controller.getInput().afterburner).toBe(true);
    release('KeyB');
    expect(controller.getInput().afterburner).toBe(false);
  });

  it('should clear input on blur', () => {
    setup();

    press('KeyW');
    press('KeyD');

    target.dispatchEvent(new Event('blur'));

    expect(controller.getInput()).toEqual({
      pitch: 0,
      roll: 0,
      yaw: 0,
      throttle: 0,
      afterburner: false,
    });
  });
});
