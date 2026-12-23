const TUTORIAL_STEPS = [
  {
    title: 'Welcome to FLYBY',
    body: 'This short guide covers the controls and the main cockpit instruments. You can reopen it any time with F1. The simulator continues running while this guide is open.',
    tip: 'Start with small control inputs. The aircraft responds continuously while a key is held.',
  },
  {
    title: 'Pitch, roll & yaw',
    body: 'Pitch changes the nose attitude, roll banks the aircraft, and yaw changes its nose direction around the vertical axis. These controls work independently, so use small inputs while learning.',
    tip: 'W / S = pitch · A / D = roll · Q / E = yaw',
  },
  {
    title: 'Throttle & propulsion',
    body: 'Throttle changes engine demand gradually. The spool indicator shows the engine response rather than instantly matching the throttle lever. Fuel is a limited simulation resource.',
    tip: 'Shift or ↑ = increase throttle · X or ↓ = decrease throttle',
  },
  {
    title: 'Afterburner request',
    body: 'Afterburner is now a deliberate, hold-to-use control. It only engages when the throttle is in the upper range and the engine has fuel. Releasing the key cancels the request.',
    tip: 'Hold B while throttle is at or above 92%. Watch the AFTERBURNER row.',
  },
  {
    title: 'Camera & view',
    body: 'Switch between the chase camera and free camera to inspect the aircraft. In free camera, drag to orbit; use the right mouse button to pan and the wheel to zoom. Double-click returns to chase view.',
    tip: 'V = toggle chase / free camera · Double-click = return to chase view',
  },
  {
    title: 'Read the cockpit',
    body: 'The left tape shows indicated airspeed and Mach. The center display shows pitch and bank. The right tape shows altitude and vertical speed. The lower system cards show throttle, engine spool, afterburner and fuel.',
    tip: 'Use the instruments together; no single value describes the whole flight state.',
  },
  {
    title: 'Ready to fly',
    body: 'That is the basic control tour. Keep the controls smooth, monitor the instruments, and use the controls panel whenever you need a reminder.',
    tip: 'TAB = controls panel · F1 = reopen this tutorial · ESC = close a panel',
  },
] as const;

export class FlightHelp {
  private readonly root: HTMLDivElement;
  private readonly controlsPanel: HTMLDivElement;
  private readonly tutorialPanel: HTMLDivElement;
  private readonly stepTitle: HTMLElement;
  private readonly stepBody: HTMLElement;
  private readonly stepTip: HTMLElement;
  private readonly stepCount: HTMLElement;
  private readonly backButton: HTMLButtonElement;
  private readonly nextButton: HTMLButtonElement;
  private stepIndex = 0;

  constructor(container: HTMLElement, private readonly target: Window = window) {
    this.root = document.createElement('div');
    this.root.className = 'flight-help-root';
    this.root.innerHTML = `
      <div class="flight-help-hint" aria-label="Help shortcuts">
        <button type="button" data-action="controls"><kbd>TAB</kbd> CONTROLS</button>
        <button type="button" data-action="tutorial"><kbd>F1</kbd> FLIGHT SCHOOL</button>
      </div>
      <section class="flight-help-panel flight-controls-panel" aria-label="Keyboard controls" hidden>
        <div class="flight-help-heading">
          <div><span class="flight-help-eyebrow">FLYBY / QUICK REFERENCE</span><h2>Keyboard controls</h2></div>
          <button type="button" class="flight-help-close" data-action="close" aria-label="Close controls">×</button>
        </div>
        <div class="flight-key-groups">
          <div class="flight-key-group"><h3>FLIGHT CONTROLS</h3>
            <div><span>Pitch up / down</span><kbd>W</kbd><kbd>S</kbd></div>
            <div><span>Roll left / right</span><kbd>A</kbd><kbd>D</kbd></div>
            <div><span>Yaw left / right</span><kbd>Q</kbd><kbd>E</kbd></div>
            <div><span>Throttle up</span><kbd>SHIFT</kbd><kbd>↑</kbd></div>
            <div><span>Throttle down</span><kbd>X</kbd><kbd>↓</kbd></div>
            <div><span>Afterburner request</span><kbd>B</kbd><small>Hold at high throttle</small></div>
          </div>
          <div class="flight-key-group"><h3>VIEW & HELP</h3>
            <div><span>Toggle camera mode</span><kbd>V</kbd></div>
            <div><span>Toggle stealth mode</span><kbd>G</kbd></div>
            <div><span>Cycle radar range</span><kbd>R</kbd></div>
            <div><span>Radar HDG / North-Up</span><kbd>H</kbd></div>
            <div><span>MFD pages</span><kbd>1</kbd><kbd>5</kbd><kbd>M</kbd></div>
            <div><span>Next nav waypoint</span><kbd>N</kbd></div>
            <div><span>Controls panel</span><kbd>TAB</kbd></div>
            <div><span>Flight tutorial</span><kbd>F1</kbd></div>
            <div><span>Missions & debrief</span><kbd>F2</kbd></div>
            <div><span>Flight School 2.0</span><kbd>F3</kbd></div>
            <div><span>Close panel</span><kbd>ESC</kbd></div>
          </div>
        </div>
        <p class="flight-help-footnote">Free camera: drag to orbit · right-drag to pan · wheel to zoom · double-click to return to chase view.</p>
        <button type="button" class="flight-help-primary" data-action="tutorial">Start beginner tutorial</button>
      </section>
      <section class="flight-help-panel flight-tutorial-panel" aria-label="Beginner flight tutorial" hidden>
        <div class="flight-help-heading">
          <div><span class="flight-help-eyebrow">FLYBY / FLIGHT SCHOOL</span><h2>Beginner tutorial</h2></div>
          <button type="button" class="flight-help-close" data-action="close" aria-label="Close tutorial">×</button>
        </div>
        <div class="flight-tutorial-progress"><span data-step-count>STEP 1 / 7</span><div><i data-progress></i></div></div>
        <h3 data-step-title></h3>
        <p class="flight-tutorial-body" data-step-body></p>
        <div class="flight-tutorial-tip"><span>KEY TAKEAWAY</span><p data-step-tip></p></div>
        <div class="flight-tutorial-actions">
          <button type="button" class="flight-help-secondary" data-action="back">Back</button>
          <button type="button" class="flight-help-primary" data-action="next">Next</button>
        </div>
        <button type="button" class="flight-help-skip" data-action="skip">Skip tutorial</button>
      </section>
    `;
    container.appendChild(this.root);

    this.controlsPanel = this.root.querySelector('.flight-controls-panel')!;
    this.tutorialPanel = this.root.querySelector('.flight-tutorial-panel')!;
    this.stepTitle = this.root.querySelector('[data-step-title]')!;
    this.stepBody = this.root.querySelector('[data-step-body]')!;
    this.stepTip = this.root.querySelector('[data-step-tip]')!;
    this.stepCount = this.root.querySelector('[data-step-count]')!;
    this.backButton = this.root.querySelector('[data-action="back"]')!;
    this.nextButton = this.root.querySelector('[data-action="next"]')!;

    this.root.addEventListener('click', this.handleClick);
    this.target.addEventListener('keydown', this.handleKeyDown);
    this.renderStep();
  }

  private handleKeyDown = (event: KeyboardEvent): void => {
    if (this.root.hidden) return;
    if (event.code === 'Tab') {
      // Preserve normal keyboard focus navigation while a help panel is open.
      if (!this.isOpen(this.controlsPanel) && !this.isOpen(this.tutorialPanel)) {
        event.preventDefault();
        this.openControls();
      }
      return;
    }
    if (event.code === 'F1') {
      event.preventDefault();
      this.openTutorial();
      return;
    }
    if (event.code === 'Escape' && (this.isOpen(this.controlsPanel) || this.isOpen(this.tutorialPanel))) {
      event.preventDefault();
      this.close();
    }
  };

  private handleClick = (event: MouseEvent): void => {
    const target = event.target as HTMLElement;
    const action = target.closest<HTMLElement>('[data-action]')?.dataset.action;
    if (!action) return;
    if (action === 'close' || action === 'skip') this.close();
    if (action === 'tutorial') this.openTutorial();
    if (action === 'controls') this.openControls();
    if (action === 'back') this.moveStep(-1);
    if (action === 'next') {
      if (this.stepIndex === TUTORIAL_STEPS.length - 1) this.close();
      else this.moveStep(1);
    }
  };

  private openControls(): void {
    this.tutorialPanel.hidden = true;
    this.controlsPanel.hidden = false;
  }

  private openTutorial(): void {
    this.controlsPanel.hidden = true;
    this.tutorialPanel.hidden = false;
    this.stepIndex = 0;
    this.renderStep();
  }

  setVisible(visible: boolean): void {
    this.root.hidden = !visible;
    if (!visible) {
      this.close();
    }
  }

  hasOpenPanel(): boolean {
    return this.isOpen(this.controlsPanel) || this.isOpen(this.tutorialPanel);
  }

  close(): void {
    this.controlsPanel.hidden = true;
    this.tutorialPanel.hidden = true;
  }

  private isOpen(panel: HTMLElement): boolean {
    return !panel.hidden;
  }

  private moveStep(direction: number): void {
    this.stepIndex = Math.max(0, Math.min(TUTORIAL_STEPS.length - 1, this.stepIndex + direction));
    this.renderStep();
  }

  private renderStep(): void {
    const step = TUTORIAL_STEPS[this.stepIndex];
    this.stepTitle.textContent = step.title;
    this.stepBody.textContent = step.body;
    this.stepTip.textContent = step.tip;
    this.stepCount.textContent = `STEP ${this.stepIndex + 1} / ${TUTORIAL_STEPS.length}`;
    this.root.querySelector<HTMLElement>('[data-progress]')!.style.width = `${((this.stepIndex + 1) / TUTORIAL_STEPS.length) * 100}%`;
    this.backButton.disabled = this.stepIndex === 0;
    this.nextButton.textContent = this.stepIndex === TUTORIAL_STEPS.length - 1 ? 'Finish' : 'Next';
  }

  dispose(): void {
    this.target.removeEventListener('keydown', this.handleKeyDown);
    this.root.removeEventListener('click', this.handleClick);
    this.root.remove();
  }
}
