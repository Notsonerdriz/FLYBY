import type {
  AircraftStatusSnapshot,
  AvionicsWarning,
} from '../../avionics/DisplayState';

export class AircraftStatusDisplay {
  readonly root: HTMLElement;
  private readonly phaseEl: HTMLElement;
  private readonly surfaceEl: HTMLElement;
  private readonly landingEl: HTMLElement;
  private readonly stealthEl: HTMLElement;
  private readonly sensorEl: HTMLElement;
  private readonly warningsEl: HTMLElement;

  constructor() {
    this.root = document.createElement('div');
    this.root.className = 'mfd-page mfd-status-page';
    this.root.innerHTML = `
      <div class="mfd-section-head"><span>AIRFRAME STATUS</span></div>
      <div class="mfd-kv"><span>PHASE</span><b data-stat="phase">--</b></div>
      <div class="mfd-kv"><span>SURFACE</span><b data-stat="surface">--</b></div>
      <div class="mfd-kv"><span>LANDING</span><b data-stat="landing">NONE</b></div>
      <div class="mfd-kv"><span>STEALTH</span><b data-stat="stealth">NORMAL</b></div>
      <div class="mfd-kv"><span>SENSORS</span><b data-stat="sensors">CLEAR</b></div>
      <div class="mfd-warnings" data-stat="warnings"></div>
    `;

    this.phaseEl = this.root.querySelector('[data-stat="phase"]')!;
    this.surfaceEl = this.root.querySelector('[data-stat="surface"]')!;
    this.landingEl = this.root.querySelector('[data-stat="landing"]')!;
    this.stealthEl = this.root.querySelector('[data-stat="stealth"]')!;
    this.sensorEl = this.root.querySelector('[data-stat="sensors"]')!;
    this.warningsEl = this.root.querySelector('[data-stat="warnings"]')!;
  }

  update(status: AircraftStatusSnapshot, warnings: readonly AvionicsWarning[]): void {
    this.phaseEl.textContent = status.flightPhase;
    this.surfaceEl.textContent = status.surfaceLabel;
    this.landingEl.textContent =
      status.landingQuality !== 'NONE'
        ? `${status.landingQuality} (${status.landingImpactSpeedMps.toFixed(1)} m/s)`
        : 'NONE';
    this.stealthEl.textContent = `${status.stealth.mode} · ${status.stealth.signaturePercent}%`;
    this.sensorEl.textContent =
      status.opposingSensors.confidencePercent > 0
        ? `${status.opposingSensors.status} ${status.opposingSensors.confidencePercent}%`
        : status.opposingSensors.status;

    const text =
      warnings.length > 0
        ? warnings.map((w) => `${w.severity}: ${w.label}`).join(' · ')
        : 'ALL SYSTEMS NOMINAL';
    if (this.warningsEl.textContent !== text) {
      this.warningsEl.textContent = text;
    }
    this.warningsEl.classList.toggle('has-warning', warnings.some((w) => w.severity === 'WARNING'));
  }
}
